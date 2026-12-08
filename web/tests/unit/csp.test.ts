import { describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs build script, without types
import { CONNECT, hashOf, inlineScripts, problems, withPolicy } from "../../scripts/csp.mjs";

// The post-build step that gives each page its Content-Security-Policy (#466, D150).
const PAGE = `<!DOCTYPE html><html><head><meta charSet="utf-8"/><script src="/a.js"></script><script>self.x=1</script></head><body><script type="application/ld+json">{"a":1}</script><script>self.y=2</script></body></html>`;

describe("csp.mjs", () => {
  it("hashes the inline scripts a browser runs, not src= scripts or data blocks", () => {
    expect(inlineScripts(PAGE)).toEqual(["self.x=1", "self.y=2"]);
    expect(inlineScripts("<script>a=1</script ><SCRIPT>b=2</SCRIPT	
 bar>")).toEqual(["a=1", "b=2"]);
    expect(hashOf("self.x=1")).toMatch(/^'sha256-[A-Za-z0-9+/]+=*'$/);
  });

  it("puts the policy right after <meta charSet>, with each inline script's hash and no 'unsafe-inline' script", () => {
    const html = withPolicy(PAGE);
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<script"));
    expect(html.indexOf('<meta charSet="utf-8"/>')).toBeLessThan(html.indexOf("Content-Security-Policy"));
    expect(html).toContain(hashOf("self.x=1"));
    expect(html).toContain(hashOf("self.y=2"));
    const policy = html.match(/content="([^"]*)"/)![1];
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
    for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", `connect-src 'self' ${CONNECT.join(" ")}`]) expect(policy).toContain(d);
    expect(problems(html)).toEqual([]);
    expect(withPolicy(html)).toBe(html); // running it again changes nothing
  });

  it("fails a page whose inline script isn't in its policy, or that has none", () => {
    expect(problems(PAGE)).toEqual(["no Content-Security-Policy meta tag"]);
    const changed = withPolicy(PAGE).replace("self.y=2", "self.y=3");
    expect(problems(changed)).toEqual([`inline script ${hashOf("self.y=3")} isn't in the policy`]);
  });

  it("lets the site call its API's origin, read from web/lib/backend.ts", () => {
    expect(CONNECT[0]).toMatch(/^https:\/\/[a-z]+\.supabase\.co$/);
  });
});
