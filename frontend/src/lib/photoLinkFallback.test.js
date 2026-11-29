import { beforeEach, describe, expect, it, vi } from "vitest";

// No browser here: a stand-in page, storage and Image.
let onError = null;
let pageImages = [];
const probes = [];
globalThis.document = {
  addEventListener: (type, fn) => type === "error" && (onError = fn),
  querySelectorAll: () => pageImages,
};
globalThis.localStorage = { getItem: () => "tok", removeItem: () => {}, setItem: () => {} };
globalThis.Image = class {
  constructor() {
    probes.push(this);
  }
};
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

const img = (src) => ({ tagName: "IMG", src, getAttribute: () => src });
const expires_at = new Date(Date.now() + 3 * 86400 * 1000).toISOString();

async function freshApi() {
  vi.resetModules();
  probes.length = 0;
  pageImages = [];
  const api = await import("@/lib/api");
  api.rememberPhotoLinks([
    { id: "a", urls: { thumb: "https://acc.r2.cloudflarestorage.com/a_thumb.jpg?sig", expires_at } },
    { id: "b", urls: { thumb: "https://acc.r2.cloudflarestorage.com/b_thumb.jpg?sig", expires_at } },
  ]);
  api.installPhotoLinkFallback();
  return api;
}

describe("direct photo links that don't work", () => {
  beforeEach(() => vi.useFakeTimers());

  it("a photo that fails to load is loaded through our server, and every one after", async () => {
    const api = await freshApi();
    const direct = api.photoImageUrl("a");
    expect(direct).toContain("r2.cloudflarestorage.com");
    // Not one of our links: left alone.
    const other = img("https://example.com/x.png");
    onError({ target: other });
    expect(other.src).toBe("https://example.com/x.png");
    const shown = img(direct);
    onError({ target: shown });
    expect(shown.src).toMatch(/\/api\/photos\/a\/image\?auth=tok&variant=thumb$/);
    expect(api.photoImageUrl("b")).toMatch(/\/api\/photos\/b\/image\?/);
  });

  it("links that never answer: after the check's delay, photos on the page switch to our server", async () => {
    const api = await freshApi();
    const shown = [img(api.photoImageUrl("a")), img(api.photoImageUrl("b"))];
    pageImages = shown;
    expect(probes).toHaveLength(1); // one check per visit
    vi.advanceTimersByTime(7000);
    expect(api.directPhotoLinksFailed()).toBe(false);
    vi.advanceTimersByTime(1500); // nothing arrived in 8 s
    expect(api.directPhotoLinksFailed()).toBe(true);
    expect(shown[0].src).toMatch(/\/api\/photos\/a\/image\?/);
    expect(shown[1].src).toMatch(/\/api\/photos\/b\/image\?/);
  });

  it("links that work stay direct", async () => {
    const api = await freshApi();
    api.photoImageUrl("a");
    probes[0].onload();
    vi.advanceTimersByTime(20000);
    expect(api.directPhotoLinksFailed()).toBe(false);
    expect(api.photoImageUrl("b")).toContain("r2.cloudflarestorage.com");
  });
});
