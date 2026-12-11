import * as pulumi from "@pulumi/pulumi";
import * as delivery from "@pulumi/delivery";

const config = new pulumi.Config();
const repository = config.require("repository"); // owner/name on GitHub
const branch = config.get("branch") ?? "main";
const devStack = config.require("devStack"); // acme-site/dev
const prodStack = config.require("prodStack"); // acme-site/prod
const approvers = config.getObject<string[]>("approvers") ?? [];

// Every push to the branch that touches the site or the pipeline starts a run.
const repo = new delivery.GitHubSource("repo", {
    repository,
    branch,
    trigger: { paths: ["site/**", "pipeline/**"] },
});

const pipeline = new delivery.Pipeline("acme");

// dev: deploy the site, then check that the new release is live.
const dev = new delivery.Stage("dev", { pipeline });

const devSite = new delivery.Stacks("dev", {
    stage: dev,
    stacks: { site: { stack: devStack, source: repo, directory: "site" } },
});

new delivery.Job("smoke", {
    stage: dev,
    source: repo,
    directory: "pipeline",
    command: "sh smoke.sh",
    environment: {
        SITE_URL: devSite.outputs.apply((outputs) => String(outputs["site"]["url"])),
    },
});

// prod: waits for dev to pass and for a person to say yes.
// approval() needs Pro or higher. Without approvers, manual() works on every plan.
const prod = new delivery.Stage("prod", {
    pipeline,
    from: [dev],
    when: approvers.length > 0
        ? delivery.approval({ approvers })
        : delivery.manual({ description: "Check the dev site, then continue to deploy to prod." }),
});

new delivery.Stacks("prod", {
    stage: prod,
    stacks: { site: { stack: prodStack, source: repo, directory: "site" } },
});
