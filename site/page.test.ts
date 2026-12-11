import { describe, expect, test } from "vitest";
import { commitFromEnv, releaseFromEnv, renderPage } from "./page";

const base = { environment: "dev", release: "7", commit: "abc1234def", headline: "Hi" };

describe("renderPage", () => {
    test("marker carries the release", () => {
        expect(renderPage(base)).toContain('data-release="7"');
    });

    test("shows environment, short commit, headline", () => {
        const html = renderPage(base);
        expect(html).toContain("dev");
        expect(html).toContain("abc1234");
        expect(html).not.toContain("abc1234def");
        expect(html).toContain("Hi");
    });

    test("escapes headline html", () => {
        const html = renderPage({ ...base, headline: "<b>Sale</b> & more" });
        expect(html).toContain("&lt;b&gt;Sale&lt;/b&gt; &amp; more");
        expect(html).not.toContain("<b>Sale</b>");
    });
});

describe("release and commit outside Delivery", () => {
    test("renders manual when no release", () => {
        expect(releaseFromEnv({})).toBe("manual");
        expect(commitFromEnv({})).toBe("local");
        expect(renderPage({ ...base, release: releaseFromEnv({}), commit: commitFromEnv({}) })).toContain('data-release="manual"');
    });

    test("reads the Delivery variables when set", () => {
        expect(releaseFromEnv({ DELIVERY_RELEASE: "12" })).toBe("12");
        expect(commitFromEnv({ DELIVERY_COMMIT: "f00ba12" })).toBe("f00ba12");
    });
});
