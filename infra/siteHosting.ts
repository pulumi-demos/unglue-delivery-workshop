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

/** Where the app puts its page. The site stack reads this through a stack reference. */
export type HostingTarget =
    | { cloud: "aws"; bucket: string }
    | { cloud: "azure"; resourceGroupName: string; accountName: string; container: string }
    | { cloud: "gcp"; bucket: string };

export interface SiteHostingArgs {
    /** Which cloud hosts the site. */
    cloud: Cloud;
    /** GCP bucket location. AWS and Azure use the region or location of their provider. */
    location?: string;
}

/**
 * The shared infrastructure of a one-page public website: a bucket on S3,
 * a static website on Azure Storage, or a bucket on Google Cloud Storage.
 * It holds no page. `url` is the https address the page will have.
 */
export class SiteHosting extends pulumi.ComponentResource {
    public readonly url: pulumi.Output<string>;
    public readonly target: pulumi.Output<HostingTarget>;

    constructor(name: string, args: SiteHostingArgs, opts?: pulumi.ComponentResourceOptions) {
        super("acme:index:SiteHosting", name, {}, opts);
        const parent = { parent: this };

        let hosting: { url: pulumi.Output<string>; target: pulumi.Output<HostingTarget> };
        switch (args.cloud) {
            case "aws":
                hosting = awsHosting(name, parent);
                break;
            case "azure":
                hosting = azureHosting(name, parent);
                break;
            case "gcp":
                hosting = gcpHosting(name, args, parent);
                break;
        }
        this.url = hosting.url;
        this.target = hosting.target;

        this.registerOutputs({ url: this.url, target: this.target });
    }
}

function awsHosting(name: string, opts: pulumi.CustomResourceOptions) {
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

    return {
        // The S3 website endpoint is http only. The REST endpoint serves https.
        url: pulumi.interpolate`https://${bucket.bucketRegionalDomainName}/index.html`,
        target: pulumi.output({ cloud: "aws" as const, bucket: bucket.bucket }),
    };
}

function azureHosting(name: string, opts: pulumi.CustomResourceOptions) {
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

    return {
        url: pulumi.interpolate`${account.primaryEndpoints.web}index.html`,
        target: pulumi.output({
            cloud: "azure" as const,
            resourceGroupName: group.name,
            accountName: account.name,
            container: website.containerName, // always "$web"
        }),
    };
}

function gcpHosting(name: string, args: SiteHostingArgs, opts: pulumi.CustomResourceOptions) {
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

    return {
        url: pulumi.interpolate`https://storage.googleapis.com/${bucket.name}/index.html`,
        target: pulumi.output({ cloud: "gcp" as const, bucket: bucket.name }),
    };
}
