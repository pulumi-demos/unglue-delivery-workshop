import * as pulumi from "@pulumi/pulumi";
import { beforeAll, beforeEach, describe, expect, test } from "vitest";

type Created = { type: string; inputs: any };
const created: Created[] = [];

beforeAll(() => {
    pulumi.runtime.setMocks(
        {
            newResource: (args) => {
                created.push({ type: args.type, inputs: args.inputs });
                return { id: `${args.name}-id`, state: args.inputs };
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

async function build(target: any) {
    const { SitePage } = await import("./sitePage");
    new SitePage("page", { target, html: "<p>x</p>" });
    await new Promise((r) => setTimeout(r, 50));
    return created.filter((c) => !c.type.startsWith("acme:"));
}

describe("SitePage", () => {
    test("aws writes index.html into the infra bucket, not cached", async () => {
        const [obj, ...rest] = await build({ cloud: "aws", bucket: "acme-bucket" });
        expect(rest).toHaveLength(0);
        expect(obj.type).toBe("aws:s3/bucketObjectv2:BucketObjectv2");
        expect(obj.inputs).toMatchObject({ bucket: "acme-bucket", key: "index.html", contentType: "text/html", cacheControl: "no-cache", content: "<p>x</p>" });
    });

    test("azure writes index.html into $web of the infra account", async () => {
        const [blob, ...rest] = await build({ cloud: "azure", resourceGroupName: "rg", accountName: "acct", container: "$web" });
        expect(rest).toHaveLength(0);
        expect(blob.type).toBe("azure-native:storage:Blob");
        expect(blob.inputs).toMatchObject({ resourceGroupName: "rg", accountName: "acct", containerName: "$web", blobName: "index.html", contentType: "text/html" });
    });

    test("gcp writes index.html into the infra bucket, not cached", async () => {
        const [obj, ...rest] = await build({ cloud: "gcp", bucket: "acme-gcs" });
        expect(rest).toHaveLength(0);
        expect(obj.type).toBe("gcp:storage/bucketObject:BucketObject");
        expect(obj.inputs).toMatchObject({ bucket: "acme-gcs", name: "index.html", contentType: "text/html", cacheControl: "no-store" });
    });

    test("rejects a target without a known cloud", async () => {
        const { SitePage } = await import("./sitePage");
        expect(() => new SitePage("page", { target: { cloud: "oci" } as any, html: "x" })).toThrow("the infra stack has no known cloud");
    });
});
