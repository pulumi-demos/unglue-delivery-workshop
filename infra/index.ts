import * as pulumi from "@pulumi/pulumi";
import { parseCloud, SiteHosting } from "./siteHosting";

const config = new pulumi.Config();

// aws, azure or gcp. Credentials come from the ESC environment the stack imports.
const cloud = parseCloud(config.require("cloud"));

const hosting = new SiteHosting("acme-site", { cloud, location: config.get("location") });

// The site stack of the same name reads these through a stack reference.
export const target = hosting.target;
export const url = hosting.url;
