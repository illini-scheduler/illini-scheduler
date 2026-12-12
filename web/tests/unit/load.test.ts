import { afterEach, describe, expect, it, vi } from "vitest";
import { loadData } from "@/lib/load";

afterEach(() => vi.unstubAllGlobals());

describe("loadData", () => {
  it("fetches a file once for two calls", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ a: 1 })));
    vi.stubGlobal("fetch", fetch);
    const [x, y] = await Promise.all([loadData("once.json"), loadData("once.json")]);
    expect(x).toEqual({ a: 1 });
    expect(y).toBe(x);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("names the file and status, and tries again after a failure", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([1])));
    vi.stubGlobal("fetch", fetch);
    await expect(loadData("retry.json")).rejects.toThrow("retry.json: HTTP 503");
    await Promise.resolve(); // let the failed request leave the cache
    expect(await loadData("retry.json")).toEqual([1]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
