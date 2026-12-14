import * as pulumi from "@pulumi/pulumi";
import * as delivery from "@pulumi/delivery";

const config = new pulumi.Config();
const repository = config.require("repository"); // owner/name on GitHub
const branch = config.get("branch") ?? "main";
const devStack = config.require("devStack"); // acme-site/dev
const prodStack = config.require("prodStack"); // acme-site/prod
const devInfraStack = config.require("devInfraStack"); // acme-infra/dev
const prodInfraStack = config.require("prodInfraStack"); // acme-infra/prod
// An https address that must answer 200 before prod deploys, for example the dev site.
const healthUrl = config.get("healthUrl");
const approvers = config.getObject<string[]>("approvers") ?? [];

// Every push to the branch that touches the site or the pipeline starts a run.
const repo = new delivery.GitHubSource("repo", {
    repository,
    branch,
    trigger: { paths: ["infra/**", "site/**", "pipeline/**"] },
});

const pipeline = new delivery.Pipeline("acme");

// dev: deploy the shared infra and the site, then check that the new release is live.
// The site reads the infra stack with a stack reference, so it waits for the infra update.
const dev = new delivery.Stage("dev", { pipeline });

const devSite = new delivery.Stacks("dev", {
    stage: dev,
    stacks: {
        infra: { stack: devInfraStack, source: repo, directory: "infra" },
        site: { stack: devStack, source: repo, directory: "site" },
    },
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
const person = approvers.length > 0
    ? delivery.approvalOutput({ approvers })
    : delivery.manualOutput({ description: "Check the dev site, then continue to deploy to prod." });

// With healthUrl set, prod also waits until that address answers 200.
const rules = healthUrl
    ? [person, delivery.httpOutput({
        name: "health",
        url: healthUrl,
        successExpression: "status == 200",
        interval: "10s",
        timeout: "15m",
    })]
    : [person];

const prod = new delivery.Stage("prod", {
    pipeline,
    from: [dev],
    when: delivery.allOfOutput({ rules }),
});

new delivery.Stacks("prod", {
    stage: prod,
    stacks: {
        infra: { stack: prodInfraStack, source: repo, directory: "infra" },
        site: { stack: prodStack, source: repo, directory: "site" },
    },
});
