import { describe, expect, it, vi } from "vitest";

// No browser here: a stand-in document and storage.
let onError = null;
globalThis.document = { addEventListener: (type, fn) => type === "error" && (onError = fn) };
globalThis.localStorage = { getItem: () => "tok", removeItem: () => {}, setItem: () => {} };
vi.mock("@/lib/monitoring", () => ({ reportError: vi.fn() }));

const { photoImageUrl, rememberPhotoLinks, installPhotoLinkFallback, directPhotoLinksFailed } = await import("@/lib/api");

describe("direct photo links that fail", () => {
  it("load through our server instead, that photo and every one after", () => {
    const expires_at = new Date(Date.now() + 3 * 86400 * 1000).toISOString();
    rememberPhotoLinks([
      { id: "a", urls: { thumb: "https://acc.r2.cloudflarestorage.com/a_thumb.jpg?sig", expires_at } },
      { id: "b", urls: { thumb: "https://acc.r2.cloudflarestorage.com/b_thumb.jpg?sig", expires_at } },
    ]);
    installPhotoLinkFallback();
    const direct = photoImageUrl("a");
    expect(direct).toContain("r2.cloudflarestorage.com");

    // An image that isn't one of our direct links: left alone.
    const other = { tagName: "IMG", src: "https://example.com/x.png", getAttribute: () => "https://example.com/x.png" };
    onError({ target: other });
    expect(other.src).toBe("https://example.com/x.png");
    expect(directPhotoLinksFailed()).toBe(false);

    const img = { tagName: "IMG", src: direct, getAttribute: () => direct };
    onError({ target: img });
    expect(img.src).toMatch(/\/api\/photos\/a\/image\?auth=tok&variant=thumb$/);
    expect(directPhotoLinksFailed()).toBe(true);
    // The next photos skip the direct links.
    expect(photoImageUrl("b")).toMatch(/\/api\/photos\/b\/image\?/);
  });
});
