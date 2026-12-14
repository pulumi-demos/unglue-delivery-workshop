import * as pulumi from "@pulumi/pulumi";
import * as aws from "@pulumi/aws";
import * as azure from "@pulumi/azure-native";
import * as gcp from "@pulumi/gcp";

/** Where the page goes. The infra stack exports this as `target`. */
export type HostingTarget =
    | { cloud: "aws"; bucket: string }
    | { cloud: "azure"; resourceGroupName: string; accountName: string; container: string }
    | { cloud: "gcp"; bucket: string };

export interface SitePageArgs {
    /** The `target` output of the infra stack. */
    target: HostingTarget;
    /** The page itself. */
    html: pulumi.Input<string>;
}

/**
 * The app: one index.html in the bucket or static website that the infra
 * stack created. Browsers must not cache it, or a rollback stays invisible.
 */
export class SitePage extends pulumi.ComponentResource {
    constructor(name: string, args: SitePageArgs, opts?: pulumi.ComponentResourceOptions) {
        super("acme:index:SitePage", name, {}, opts);
        const parent = { parent: this };
        const t = args.target;

        switch (t.cloud) {
            case "aws":
                new aws.s3.BucketObjectv2(name, {
                    bucket: t.bucket,
                    key: "index.html",
                    content: args.html,
                    contentType: "text/html",
                    cacheControl: "no-cache",
                }, parent);
                break;
            case "azure":
                // Azure static websites send no Cache-Control header for blobs without one.
                new azure.storage.Blob(name, {
                    resourceGroupName: t.resourceGroupName,
                    accountName: t.accountName,
                    containerName: t.container,
                    blobName: "index.html",
                    source: pulumi.output(args.html).apply((html) => new pulumi.asset.StringAsset(html)),
                    contentType: "text/html",
                }, parent);
                break;
            case "gcp":
                new gcp.storage.BucketObject(name, {
                    bucket: t.bucket,
                    name: "index.html",
                    content: args.html,
                    contentType: "text/html",
                    cacheControl: "no-store",
                }, parent);
                break;
            default:
                throw new Error(`the infra stack has no known cloud (got ${JSON.stringify(t)})`);
        }

        this.registerOutputs({});
    }
}
