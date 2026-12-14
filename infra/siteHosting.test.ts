import * as pulumi from "@pulumi/pulumi";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";

type Created = { type: string; name: string; inputs: any };
const created: Created[] = [];

beforeAll(() => {
    pulumi.runtime.setMocks(
        {
            newResource: (args) => {
                created.push({ type: args.type, name: args.name, inputs: args.inputs });
                const state: any = { ...args.inputs, name: args.inputs.name ?? `${args.name}-abc123` };
                if (args.type === "aws:s3/bucket:Bucket") {
                    state.bucket = `${args.name}-abc123`;
                    state.bucketRegionalDomainName = `${args.name}-abc123.s3.eu-central-1.amazonaws.com`;
                }
                if (args.type === "azure-native:storage:StorageAccount") {
                    state.name = "acmesiteabc";
                    state.primaryEndpoints = { web: "https://acmesiteabc.z6.web.core.windows.net/" };
                }
                if (args.type === "azure-native:resources:ResourceGroup") {
                    state.name = "acme-site-rg123";
                }
                if (args.type === "azure-native:storage:StorageAccountStaticWebsite") {
                    state.containerName = "$web";
                }
                return { id: `${args.name}-id`, state };
            },
            call: (args) => args.inputs,
        },
        "acme-infra",
        "test",
        false,
    );
});

beforeEach(() => {
    created.length = 0;
});

const value = <T>(o: pulumi.Output<T>) => new Promise<T>((resolve) => o.apply(resolve));
const types = () => created.map((c) => c.type);
const byType = (t: string) => created.filter((c) => c.type === t);
const objectTypes = ["aws:s3/bucketObjectv2:BucketObjectv2", "azure-native:storage:Blob", "gcp:storage/bucketObject:BucketObject"];

async function build(cloud: "aws" | "azure" | "gcp") {
    const { SiteHosting } = await import("./siteHosting");
    const hosting = new SiteHosting("site", { cloud });
    const url = await value(hosting.url);
    const target = await value(hosting.target);
    await new Promise((r) => setTimeout(r, 50));
    return { url, target };
}

describe("parseCloud", () => {
    test("rejects unknown cloud", async () => {
        const { parseCloud } = await import("./siteHosting");
        expect(() => parseCloud("AWS")).toThrow("cloud must be one of aws, azure, gcp");
        expect(() => parseCloud("gcloud")).toThrow("cloud must be one of aws, azure, gcp");
        expect(parseCloud("azure")).toBe("azure");
    });
});

describe("SiteHosting", () => {
    test("aws creates a public bucket and no page", async () => {
        const { url, target } = await build("aws");
        expect(types()).toEqual(expect.arrayContaining([
            "aws:s3/bucket:Bucket",
            "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
            "aws:s3/bucketPolicy:BucketPolicy",
        ]));
        expect(types().some((t) => objectTypes.includes(t))).toBe(false);
        expect(types().some((t) => t.startsWith("azure-native") || t.startsWith("gcp"))).toBe(false);
        expect(url).toMatch(/^https:\/\/.+\.s3\..+\.amazonaws\.com\/index\.html$/);
        expect(target).toEqual({ cloud: "aws", bucket: "site-abc123" });
    });

    test("azure creates a static website and no page", async () => {
        const { url, target } = await build("azure");
        expect(byType("azure-native:storage:StorageAccount")[0].inputs.kind).toBe("StorageV2");
        expect(byType("azure-native:storage:StorageAccountStaticWebsite")[0].inputs.indexDocument).toBe("index.html");
        expect(types().some((t) => objectTypes.includes(t))).toBe(false);
        expect(types().some((t) => t.startsWith("aws:") || t.startsWith("gcp:"))).toBe(false);
        expect(url).toBe("https://acmesiteabc.z6.web.core.windows.net/index.html");
        expect(target).toEqual({ cloud: "azure", resourceGroupName: "acme-site-rg123", accountName: "acmesiteabc", container: "$web" });
    });

    test("gcp grants allUsers objectViewer and no page", async () => {
        const { url, target } = await build("gcp");
        const member = byType("gcp:storage/bucketIAMMember:BucketIAMMember")[0].inputs;
        expect(member.member).toBe("allUsers");
        expect(member.role).toBe("roles/storage.objectViewer");
        expect(byType("gcp:storage/bucket:Bucket")[0].inputs.uniformBucketLevelAccess).toBe(true);
        expect(types().some((t) => objectTypes.includes(t))).toBe(false);
        expect(url).toMatch(/^https:\/\/storage\.googleapis\.com\/.+\/index\.html$/);
        expect(target).toEqual({ cloud: "gcp", bucket: "site-abc123" });
    });
});
