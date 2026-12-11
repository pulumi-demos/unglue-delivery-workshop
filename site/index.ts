import * as pulumi from "@pulumi/pulumi";
import { commitFromEnv, releaseFromEnv, renderPage } from "./page";
import { parseCloud, StaticSite } from "./staticSite";

const config = new pulumi.Config();

// aws, azure or gcp. Credentials come from the ESC environment the stack imports.
const cloud = parseCloud(config.require("cloud"));

// Change this line to ship a visible release.
const headline = "Welcome to Acme, release eight";

const html = renderPage({
    environment: pulumi.getStack(),
    release: releaseFromEnv(process.env),
    commit: commitFromEnv(process.env),
    headline,
});

const site = new StaticSite("acme-site", { cloud, html, location: config.get("location") });

export const url = site.url;
