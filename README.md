# Unglue your release pipeline: Getting started with Pulumi Delivery

The lab guide of the workshop. You build a release pipeline as a Pulumi program and ship a one-page website through it:

```
push to main ──► dev: infra + site ──► smoke check ──► prod gate ──► prod: infra + site
```

Then you break a release on purpose, see the check stop it, and roll back a release that got through.

Plan about 45 minutes. Pulumi Delivery is in public preview.

## What it costs

Pulumi Delivery costs $20 per active pipeline per month, the first pipeline is free on every edition, plus $0.01 per workflow minute. This lab uses one pipeline. A run takes a few workflow minutes.

The website runs in your own cloud account: one bucket or storage account per environment, a few cents at most. Clean up at the end.

## What you need

- A Pulumi Cloud organization. Any edition works. Approval gates are available in the Pro and Enterprise editions; in the Free and Essentials editions the lab uses a manual gate.
- The Pulumi CLI, v3.277.0 or later (`pulumi version`), and Node.js 22 or later.
- A GitHub account, and the [Pulumi GitHub app](https://www.pulumi.com/docs/integrations/version-control/github-app/) installed for your Pulumi organization, with access to the repository you create in step 1.
- An AWS account, an Azure subscription or a GCP project **where public buckets are allowed**. Company accounts often block them by policy (see [Troubleshooting](#troubleshooting)). A personal or sandbox account is easiest.

## The repository

| Path | What it is |
|---|---|
| `infra/` | Pulumi project `acme-infra`: the shared infrastructure. `siteHosting.ts` is a component that creates a public bucket on S3, a static website on Azure Storage, or a bucket on Google Cloud Storage. The cloud is stack config. |
| `site/` | Pulumi project `acme-site`: the app, one page. It reads the infra stack of the same name with a stack reference. `sitePage.ts` puts `index.html` into the bucket; `index.ts` renders it with the release number. |
| `pipeline/` | Pulumi project `acme-release`: the Delivery pipeline (`index.ts`) and the smoke check (`smoke.sh`). |
| `esc/` | Example Pulumi ESC environments for the cloud credentials. |

## 1. Copy the repository

Create an empty repository on GitHub, for example `my-release-pipeline`, then:

```sh
npx degit pulumi-demos/unglue-delivery-workshop my-release-pipeline
cd my-release-pipeline
rm infra/Pulumi.*-test.yaml infra/Pulumi.live-*.yaml site/Pulumi.*-test.yaml site/Pulumi.live-*.yaml pipeline/Pulumi.live.yaml
git init -b main
git remote add origin https://github.com/<you>/my-release-pipeline.git
```

Give the Pulumi GitHub app access to the new repository.

## 2. Cloud credentials in Pulumi ESC

Pick your cloud and create an environment from the matching example:

```sh
esc env init <org>/acme-site/aws          # or azure, gcp
esc env edit <org>/acme-site/aws --file esc/aws.yaml
```

Fill in the placeholders. The example uses OIDC, so no long-lived keys. Set up the trust in your cloud first; the links are at the top of each file. The trust subject is the name of this environment: `pulumi:environments:org:<org>:env:acme-site/aws`.

Check it: `esc open <org>/acme-site/aws` prints short-lived credentials.

## 3. The stacks

Delivery updates stacks, it does not create them. Each environment has two: the shared infrastructure and the site.

```sh
cd infra
npm install
pulumi stack init <org>/acme-infra/dev
pulumi stack init <org>/acme-infra/prod
cd ../site
npm install
pulumi stack init <org>/acme-site/dev
pulumi stack init <org>/acme-site/prod
```

In `infra/Pulumi.dev.yaml` and `infra/Pulumi.prod.yaml`, set `acme-infra:cloud` to `aws`, `azure` or `gcp`. For GCP, `acme-infra:location` sets the bucket location (default `EU`). In all four `Pulumi.dev.yaml` and `Pulumi.prod.yaml` files, set the `environment` import to `acme-site/<cloud>`.

The site stack `acme-site/dev` reads `acme-infra/dev`, so it needs no cloud setting:

```ts
const infra = new pulumi.StackReference("infra", {
    name: `${pulumi.getOrganization()}/acme-infra/${pulumi.getStack()}`,
});
```

Deploy the infra once by hand, so that the http gate in step 4 has a URL to check:

```sh
cd ../infra
pulumi up -s <org>/acme-infra/dev
pulumi stack output url -s <org>/acme-infra/dev
```

## 4. The pipeline

Open `pipeline/index.ts`. Read it top to bottom; it is the whole pipeline:

- `GitHubSource`: your repository. A push to `main` that changes `infra/`, `site/` or `pipeline/` starts a run.
- Stage `dev`: a `Stacks` member deploys `acme-infra/dev` and `acme-site/dev` as one group, then the `smoke` job checks that the page shows the new release. You don't write the order: the site reads the infra stack with a stack reference, so its update waits for the infra update.
- Stage `prod`: waits for `dev` and for a gate, then deploys `acme-infra/prod` and `acme-site/prod`. The gate combines two rules with `allOf`: a person says yes, and an `http` check on the dev site answers 200.

Edit `pipeline/Pulumi.main.yaml`:

```yaml
config:
  acme-release:repository: <you>/my-release-pipeline
  acme-release:devStack: acme-site/dev
  acme-release:prodStack: acme-site/prod
  acme-release:devInfraStack: acme-infra/dev
  acme-release:prodInfraStack: acme-infra/prod
  acme-release:healthUrl: <the url output of acme-infra/dev>   # optional: remove it to skip the http check
  acme-release:approvers:          # Pro and Enterprise editions. Remove these two lines to use a manual gate.
    - <your Pulumi user name>
  delivery:source:
    url: https://github.com/<you>/my-release-pipeline
    branch: main
    directory: pipeline
```

Commit, push and register:

```sh
cd ../pipeline
npm install
pulumi stack init <org>/acme-release/main
cd ..
git add -A && git commit -m "My release pipeline" && git push -u origin main
cd pipeline
pulumi delivery register -s <org>/acme-release/main
```

You see `Registered the pipeline of <org>/acme-release/main` and a link to the pipeline. Registration also gives the pipeline write access to the stacks it deploys. When you add a stack later, run `pulumi delivery register` again.

**Grant the pipeline access to ESC.** The pipeline runs as a service principal named `Delivery acme-release main`. Give it access to your cloud environment: open the environment in Pulumi Cloud, then Settings, Access, add the service principal with **Open**. Without it, the first run fails in `dev` with `The stack update failed.`

## 5. Ship a release

Change the headline in `site/index.ts`:

```ts
const headline = "Hello from my first pipeline";
```

Commit and push. In Pulumi Cloud, open Delivery and the run. You see:

1. `dev` deploys the infra and the site. Open the dev URL (stack output `url`): the page shows the release number of the run.
2. `smoke` passes.
3. `prod` waits at its gate. The http check passes on its own. The approval shows a preview of the prod update. Approve (or continue a manual gate).
4. `prod` deploys the infra and the site. The prod page shows the same release.

## 6. Break a release

Push a change that breaks the site. In `site/sitePage.ts`, change the S3, Azure or GCP object name from `index.html` to `index.htm`.

The run deploys dev, and `smoke` fails with `Smoke check failed: HTTP 404` (S3 answers 403). `prod` never starts. The prod page still shows the last good release.

Revert the change and push. The next run goes through.

## 7. Roll back

Sometimes a bad release passes every check. Change the headline to something wrong, push, and let it reach prod.

In Pulumi Cloud, open the pipeline, the `prod` stage, and choose **Rollback**. Pick the release before. Delivery deploys that release to both prod stacks again and pauses the stage. Refresh the prod page: it shows the earlier release. Fix the headline, push, and **Resume** the stage.

## 8. Clean up

```sh
cd site
pulumi destroy -s <org>/acme-site/dev
pulumi destroy -s <org>/acme-site/prod
cd ../infra
pulumi destroy -s <org>/acme-infra/dev
pulumi destroy -s <org>/acme-infra/prod
cd ../pipeline
pulumi stack rm <org>/acme-release/main --force   # unregisters the pipeline
```

`pulumi destroy` on the pipeline stack does not unregister it; `pulumi stack rm` does.

## Troubleshooting

| You see | Why | What to do |
|---|---|---|
| `AccessDenied` on `BucketPolicy`, mentioning `BlockPublicPolicy` | Your AWS account blocks public buckets for the whole account | Use a sandbox account, or turn off account-level Block Public Access there |
| `PublicAccessNotPermitted` or `AllowBlobPublicAccess` error on Azure | A policy blocks public blobs or static websites | Use a sandbox subscription |
| `publicAccessPrevention` error on GCP | Organization policy `storage.publicAccessPrevention` is on | Use a project outside that policy |
| The first run fails in `dev` with only `The stack update failed.` | The pipeline's service principal can't open the ESC environment | Step 4, "Grant the pipeline access to ESC", then retry the run |
| `Delivery acme-release main has no access to <org>/acme-infra/dev` | The stack was created after the pipeline was registered | Run `pulumi delivery register` again, then retry the run |
| `the infra stack ... has no target output: deploy acme-infra first` | The site stack ran before its infra stack existed | Deploy `acme-infra` first, or let the pipeline deploy both |
| `cloud must be one of aws, azure, gcp` | Typo in `acme-infra:cloud` | Fix the stack config |
| The GitHub integration cannot read the repository | The Pulumi GitHub app has no access to your repository | Add the repository to the app's repository access |

This lab covers GitHub. Delivery also supports GitLab, Bitbucket and Azure DevOps.

## Learn more

- Pulumi Delivery docs: https://www.pulumi.com/registry/packages/delivery/
