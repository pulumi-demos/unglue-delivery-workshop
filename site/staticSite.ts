import * as pulumi from "@pulumi/pulumi";
import * as aws from "@pulumi/aws";
import * as azure from "@pulumi/azure-native";
import * as gcp from "@pulumi/gcp";

export type Cloud = "aws" | "azure" | "gcp";

const clouds: Cloud[] = ["aws", "azure", "gcp"];

/** Checks the `cloud` stack config value before any resource is created. */
export function parseCloud(value: string): Cloud {
    if (!clouds.includes(value as Cloud)) {
        throw new Error(`cloud must be one of aws, azure, gcp (got "${value}")`);
    }
    return value as Cloud;
}

export interface StaticSiteArgs {
    /** Which cloud hosts the site. */
    cloud: Cloud;
    /** The HTML of the one page, served as index.html. */
    html: pulumi.Input<string>;
    /** GCP bucket location. AWS and Azure use the region or location of their provider. */
    location?: string;
}

/**
 * A one-page public website on S3, Azure Storage or Google Cloud Storage.
 * Only the resources of the chosen cloud are created. `url` is always https.
 */
export class StaticSite extends pulumi.ComponentResource {
    public readonly url: pulumi.Output<string>;

    constructor(name: string, args: StaticSiteArgs, opts?: pulumi.ComponentResourceOptions) {
        super("acme:index:StaticSite", name, {}, opts);
        const parent = { parent: this };

        switch (args.cloud) {
            case "aws":
                this.url = awsSite(name, args, parent);
                break;
            case "azure":
                this.url = azureSite(name, args, parent);
                break;
            case "gcp":
                this.url = gcpSite(name, args, parent);
                break;
        }

        this.registerOutputs({ url: this.url });
    }
}

function awsSite(name: string, args: StaticSiteArgs, opts: pulumi.CustomResourceOptions): pulumi.Output<string> {
    const bucket = new aws.s3.Bucket(name, { forceDestroy: true }, opts);

    // New buckets block public access. Lift the block for this bucket only.
    const publicAccess = new aws.s3.BucketPublicAccessBlock(name, {
        bucket: bucket.id,
        blockPublicAcls: false,
        blockPublicPolicy: false,
        ignorePublicAcls: false,
        restrictPublicBuckets: false,
    }, opts);

    new aws.s3.BucketPolicy(name, {
        bucket: bucket.id,
        policy: pulumi.jsonStringify({
            Version: "2012-10-17",
            Statement: [{
                Effect: "Allow",
                Principal: "*",
                Action: "s3:GetObject",
                Resource: pulumi.interpolate`${bucket.arn}/*`,
            }],
        }),
    }, { ...opts, dependsOn: [publicAccess] });

    new aws.s3.BucketObjectv2(`${name}-index`, {
        bucket: bucket.id,
        key: "index.html",
        content: args.html,
        contentType: "text/html",
        cacheControl: "no-cache",
    }, opts);

    // The S3 website endpoint is http only. The REST endpoint serves https.
    return pulumi.interpolate`https://${bucket.bucketRegionalDomainName}/index.html`;
}

function azureSite(name: string, args: StaticSiteArgs, opts: pulumi.CustomResourceOptions): pulumi.Output<string> {
    const group = new azure.resources.ResourceGroup(name, {}, opts);

    // Storage account names: 3 to 24 lowercase letters and digits. Autonaming adds a suffix.
    const account = new azure.storage.StorageAccount("acmesite", {
        resourceGroupName: group.name,
        kind: azure.storage.Kind.StorageV2,
        sku: { name: azure.storage.SkuName.Standard_LRS },
    }, opts);

    const website = new azure.storage.StorageAccountStaticWebsite(name, {
        resourceGroupName: group.name,
        accountName: account.name,
        indexDocument: "index.html",
    }, opts);

    new azure.storage.Blob(`${name}-index`, {
        resourceGroupName: group.name,
        accountName: account.name,
        containerName: website.containerName, // always "$web"
        blobName: "index.html",
        source: pulumi.output(args.html).apply((html) => new pulumi.asset.StringAsset(html)),
        contentType: "text/html",
    }, opts);

    return pulumi.interpolate`${account.primaryEndpoints.web}index.html`;
}

function gcpSite(name: string, args: StaticSiteArgs, opts: pulumi.CustomResourceOptions): pulumi.Output<string> {
    const bucket = new gcp.storage.Bucket(name, {
        location: args.location ?? "EU",
        uniformBucketLevelAccess: true,
        forceDestroy: true,
    }, opts);

    new gcp.storage.BucketIAMMember(name, {
        bucket: bucket.name,
        member: "allUsers",
        role: "roles/storage.objectViewer",
    }, opts);

    new gcp.storage.BucketObject(`${name}-index`, {
        bucket: bucket.name,
        name: "index.html",
        content: args.html,
        contentType: "text/html",
        cacheControl: "no-store",
    }, opts);

    return pulumi.interpolate`https://storage.googleapis.com/${bucket.name}/index.html`;
}
