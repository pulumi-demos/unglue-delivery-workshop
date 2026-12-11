export interface PageInfo {
    /** The stack name, for example dev or prod. */
    environment: string;
    /** The Delivery release number, or "manual" outside Delivery. */
    release: string;
    /** The commit of the release. Shown short. */
    commit: string;
    /** The text you change to make a visible release. */
    headline: string;
}

type Env = Record<string, string | undefined>;

/** The release number Delivery sets in a run. A manual `pulumi up` has none. */
export function releaseFromEnv(env: Env): string {
    return env.DELIVERY_RELEASE ?? "manual";
}

/** The commit Delivery sets in a run. A manual `pulumi up` has none. */
export function commitFromEnv(env: Env): string {
    return env.DELIVERY_COMMIT ?? "local";
}

function escape(text: string): string {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/** The whole site: one self-contained HTML page. The smoke check looks for data-release. */
export function renderPage(p: PageInfo): string {
    const environment = escape(p.environment);
    const release = escape(p.release);
    const commit = escape(p.commit.slice(0, 7));
    const headline = escape(p.headline);
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Acme ${environment}: release ${release}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         font-family: system-ui, sans-serif; background: #f4f1ea; color: #1f2a2e; }
  main { text-align: center; padding: 2rem; }
  .env { display: inline-block; padding: .3rem .9rem; border-radius: 999px;
         background: #1f2a2e; color: #f4f1ea; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; }
  .release { font-size: clamp(4rem, 18vw, 10rem); font-weight: 800; line-height: 1; margin: 1.5rem 0 .5rem; }
  h1 { font-size: clamp(1.5rem, 4vw, 2.5rem); font-weight: 600; margin: 1rem 0; }
  .meta { font-family: ui-monospace, monospace; opacity: .7; }
</style>
</head>
<body>
<main data-release="${release}">
  <span class="env">${environment}</span>
  <div class="release">#${release}</div>
  <h1>${headline}</h1>
  <p class="meta">release ${release} · commit ${commit}</p>
</main>
</body>
</html>
`;
}
