import { describe, expect, it } from "vitest";
import { placePhotosOnPage } from "@/lib/placeMany";

const land = (id) => ({ id, width: 4000, height: 3000 });
const tall = (id) => ({ id, width: 3000, height: 4000 });

describe("placePhotosOnPage", () => {
  it("puts the chosen photos on the page, after the one it had, on a template of that count", () => {
    const all = [land("a"), tall("b"), land("c")];
    const page = { id: "p", items: [{ id: "f1", type: "photo", photo_id: "a", x: 0, y: 0, w: 1, h: 1, scale: 1 }, { id: "t", type: "text", text: "Hi" }] };
    const { page: out, placed } = placePhotosOnPage(page, [all[1], all[2]], all, "portrait");
    expect(placed).toBe(2);
    const photos = out.items.filter((it) => it.type === "photo");
    expect(photos.map((it) => it.photo_id)).toEqual(["a", "b", "c"]);
    expect(out.items.some((it) => it.type === "text")).toBe(true);
    for (const it of photos) {
      expect(it.x).toBeGreaterThanOrEqual(-1e-9);
      expect(it.x + it.w).toBeLessThanOrEqual(1 + 1e-9);
      expect(it.slot).toBeTruthy();
    }
    expect(out.layout).toBeTruthy();
  });

  it("an empty frame is replaced; at most 4 photos, the rest left for another page", () => {
    const all = ["a", "b", "c", "d", "e", "f"].map(land);
    const page = { id: "p", items: [{ id: "f1", type: "photo", photo_id: "a", x: 0, y: 0, w: 0.5, h: 0.5 }, { id: "empty", type: "photo", photo_id: null, x: 0.5, y: 0.5, w: 0.5, h: 0.5 }] };
    const { page: out, placed } = placePhotosOnPage(page, all.slice(1), all, "portrait");
    expect(placed).toBe(3);
    expect(out.items.map((it) => it.photo_id)).toEqual(["a", "b", "c", "d"]);
  });

  it("a full page takes nothing", () => {
    const all = ["a", "b", "c", "d", "e"].map(land);
    const page = { id: "p", items: all.slice(0, 4).map((p, i) => ({ id: `f${i}`, type: "photo", photo_id: p.id, x: 0, y: 0, w: 0.5, h: 0.5 })) };
    const res = placePhotosOnPage(page, [all[4]], all, "portrait");
    expect(res.placed).toBe(0);
    expect(res.page).toBe(page);
  });
});
