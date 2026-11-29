import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allowedHost, checkSubscription, MAX_SECTIONS } from "../src/subscriptions";

// A real subscription's keys: a P-256 public key (65 bytes) and a 16-byte secret, base64url (RFC 8291).
const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const keys = { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
const sub = (over: Record<string, unknown> = {}) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/c1KrmpTuRm:APA91b", keys, sections: ["2027-sp.31152"], ...over });
const refused = (body: unknown) => {
  const c = checkSubscription(body);
  return c.ok ? null : c.message;
};

describe("the alert server's subscription checks (#277)", () => {
  it("accepts a subscription from each browser's push service", () => {
    for (const endpoint of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAAAA",
      "https://web.push.apple.com/QGx3",
      "https://wns2-db5p.notify.windows.com/w/?token=BQYAAA",
    ])
      expect(refused(sub({ endpoint })), endpoint).toBeNull();
    const c = checkSubscription(sub({ sections: ["2027-sp.31152", "2027-sp.31152", "2027-wi.60001"] }));
    expect(c.ok && c.value.sections).toEqual(["2027-sp.31152", "2027-wi.60001"]); // duplicates once
  });

  it("refuses an endpoint that isn't https or isn't a push service", () => {
    expect(refused(sub({ endpoint: "http://fcm.googleapis.com/fcm/send/abc" }))).toMatch(/https/);
    expect(refused(sub({ endpoint: "https://example.com/fcm/send/abc" }))).toMatch(/push service/);
    expect(refused(sub({ endpoint: "https://169.254.169.254/latest/meta-data" }))).toMatch(/push service/);
    expect(refused(sub({ endpoint: "https://fcm.googleapis.com:8443/x" }))).toMatch(/port/);
    expect(refused(sub({ endpoint: "https://user:pw@fcm.googleapis.com/x" }))).toMatch(/credentials/);
    expect(refused(sub({ endpoint: "not a url" }))).toMatch(/endpoint/);
  });

  it("matches push service hosts exactly, or as real subdomains", () => {
    expect(allowedHost("web.push.apple.com")).toBe(true);
    expect(allowedHost("push.apple.com")).toBe(false); // "*." needs a subdomain
    expect(allowedHost("web.push.apple.com.example.com")).toBe(false);
    expect(allowedHost("evilpush.apple.com")).toBe(false);
    expect(allowedHost("xfcm.googleapis.com")).toBe(false);
  });

  it("refuses keys that aren't a subscription's", () => {
    expect(refused(sub({ keys: { ...keys, p256dh: "abc" } }))).toMatch(/p256dh/);
    expect(refused(sub({ keys: { ...keys, auth: randomBytes(32).toString("base64url") } }))).toMatch(/auth/);
    expect(refused(sub({ keys: undefined }))).toMatch(/p256dh/);
  });

  it(`refuses more than ${MAX_SECTIONS} sections, or a section that isn't term.CRN`, () => {
    const many = Array.from({ length: MAX_SECTIONS + 1 }, (_, i) => `2027-sp.${String(30000 + i)}`);
    expect(refused(sub({ sections: many }))).toMatch(/At most 40/);
    expect(refused(sub({ sections: many.slice(0, MAX_SECTIONS) }))).toBeNull();
    expect(refused(sub({ sections: ["CS 124"] }))).toMatch(/term\.CRN/);
    expect(refused(sub({ sections: "2027-sp.31152" }))).toMatch(/list/);
    expect(refused(sub({ sections: [] }))).toBeNull(); // an empty list means stop (docs/PUSH.md)
  });
});
