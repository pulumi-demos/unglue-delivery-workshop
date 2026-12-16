import * as pulumi from "@pulumi/pulumi";
import { commitFromEnv, releaseFromEnv, renderPage } from "./page";
import { HostingTarget, SitePage } from "./sitePage";

const config = new pulumi.Config();

// The shared infrastructure: the stack of the same name in acme-infra.
const infra = new pulumi.StackReference("infra", {
    name: config.get("infraStack") ?? `${pulumi.getOrganization()}/acme-infra/${pulumi.getStack()}`,
});

// Change this line to ship a visible release.
const headline = "Welcome to Acme, release fourteen";

const html = renderPage({
    environment: pulumi.getStack(),
    release: releaseFromEnv(process.env),
    commit: commitFromEnv(process.env),
    headline,
});

export = async () => {
    // The cloud decides which resource holds the page, so read the target as a plain value.
    const target = (await infra.getOutputDetails("target")).value as HostingTarget | undefined;
    if (!target) {
        throw new Error(`the infra stack ${infra.name} has no target output: deploy acme-infra first`);
    }
    new SitePage("acme-site", { target, html });
    return { url: infra.getOutput("url") };
};
