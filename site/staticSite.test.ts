import * as pulumi from "@pulumi/pulumi";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";

type Created = { type: string; name: string; inputs: any };
const created: Created[] = [];

beforeAll(() => {
    pulumi.runtime.setMocks(
        {
            newResource: (args) => {
                created.push({ type: args.type, name: args.name, inputs: args.inputs });
                const state: any = { ...args.inputs, name: args.inputs.name ?? args.name };
                if (args.type === "aws:s3/bucket:Bucket") {
                    state.bucket = `${args.name}-abc123`;
                    state.bucketRegionalDomainName = `${args.name}-abc123.s3.eu-central-1.amazonaws.com`;
                }
                if (args.type === "azure-native:storage:StorageAccount") {
                    state.primaryEndpoints = { web: "https://acmesiteabc.z6.web.core.windows.net/" };
                }
                if (args.type === "azure-native:storage:StorageAccountStaticWebsite") {
                    state.containerName = "$web";
                }
                return { id: `${args.name}-id`, state };
            },
            call: (args) => args.inputs,
        },
        "acme-site",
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

async function build(cloud: "aws" | "azure" | "gcp") {
    const { StaticSite } = await import("./staticSite");
    const site = new StaticSite("site", { cloud, html: "<p>x</p>" });
    const url = await value(site.url);
    // let the remaining registrations settle
    await new Promise((r) => setTimeout(r, 50));
    return url;
}

describe("parseCloud", () => {
    test("rejects unknown cloud", async () => {
        const { parseCloud } = await import("./staticSite");
        expect(() => parseCloud("AWS")).toThrow("cloud must be one of aws, azure, gcp");
        expect(() => parseCloud("gcloud")).toThrow("cloud must be one of aws, azure, gcp");
        expect(parseCloud("azure")).toBe("azure");
    });
});

describe("StaticSite", () => {
    test("aws creates only S3 resources and an https url", async () => {
        const url = await build("aws");
        expect(types()).toEqual(
            expect.arrayContaining([
                "aws:s3/bucket:Bucket",
                "aws:s3/bucketPublicAccessBlock:BucketPublicAccessBlock",
                "aws:s3/bucketPolicy:BucketPolicy",
                "aws:s3/bucketObjectv2:BucketObjectv2",
            ]),
        );
        expect(types().some((t) => t.startsWith("azure-native") || t.startsWith("gcp"))).toBe(false);
        expect(url).toMatch(/^https:\/\/.+\.s3\..+\.amazonaws\.com\/index\.html$/);
    });

    test("azure uses static website and $web blob", async () => {
        const url = await build("azure");
        expect(byType("azure-native:storage:StorageAccount")[0].inputs.kind).toBe("StorageV2");
        expect(byType("azure-native:storage:StorageAccountStaticWebsite")[0].inputs.indexDocument).toBe("index.html");
        expect(byType("azure-native:storage:Blob")[0].inputs.containerName).toBe("$web");
        expect(types().some((t) => t.startsWith("aws:") || t.startsWith("gcp:"))).toBe(false);
        expect(url).toBe("https://acmesiteabc.z6.web.core.windows.net/index.html");
    });

    test("gcp grants allUsers objectViewer", async () => {
        const url = await build("gcp");
        const member = byType("gcp:storage/bucketIAMMember:BucketIAMMember")[0].inputs;
        expect(member.member).toBe("allUsers");
        expect(member.role).toBe("roles/storage.objectViewer");
        expect(byType("gcp:storage/bucket:Bucket")[0].inputs.uniformBucketLevelAccess).toBe(true);
        expect(types().some((t) => t.startsWith("aws:") || t.startsWith("azure-native"))).toBe(false);
        expect(url).toMatch(/^https:\/\/storage\.googleapis\.com\/.+\/index\.html$/);
    });

    test("index object is not cached", async () => {
        await build("aws");
        const s3obj = byType("aws:s3/bucketObjectv2:BucketObjectv2")[0].inputs;
        expect(s3obj.cacheControl).toBe("no-cache");
        expect(s3obj.contentType).toBe("text/html");
        created.length = 0;
        await build("gcp");
        const gcsobj = byType("gcp:storage/bucketObject:BucketObject")[0].inputs;
        expect(gcsobj.cacheControl).toBe("no-store");
        expect(gcsobj.contentType).toBe("text/html");
        created.length = 0;
        await build("azure");
        expect(byType("azure-native:storage:Blob")[0].inputs.contentType).toBe("text/html");
    });
});
