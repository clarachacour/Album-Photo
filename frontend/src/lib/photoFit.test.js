import { describe, expect, it } from "vitest";
import { clampZoom, coverSize, cropRegionPatch, fitCroppedToSlot, placeInSlot, croppedResizePatch, adjustCroppedPatch, visibleRegion, fitBoxToAspect, fitItemToPhoto, isCropped, isQuarterTurn, minZoom, pageAspect, photoRect, quarterTurnPatch, shownAspect, snapTurn, turnPatch, wholePhotoFields } from "@/lib/photoFit";

const realAspect = (box, orientation) => (box.w / box.h) * pageAspect(orientation);

describe("fitBoxToAspect", () => {
  const slot = { x: 0.05, y: 0.05, w: 0.9, h: 0.43 };
  for (const orientation of ["portrait", "landscape"]) {
    for (const aspect of [0.5, 0.75, 1, 4 / 3, 16 / 9, 3]) {
      it(`${orientation}, photo ${aspect.toFixed(2)}: same proportions as the photo, inside the slot`, () => {
        const box = fitBoxToAspect(slot, aspect, orientation);
        expect(realAspect(box, orientation)).toBeCloseTo(aspect, 6);
        expect(box.x).toBeGreaterThanOrEqual(slot.x - 1e-9);
        expect(box.y).toBeGreaterThanOrEqual(slot.y - 1e-9);
        expect(box.x + box.w).toBeLessThanOrEqual(slot.x + slot.w + 1e-9);
        expect(box.y + box.h).toBeLessThanOrEqual(slot.y + slot.h + 1e-9);
      });
    }
  }

  it("keeps the slot when the photo size is unknown", () => {
    expect(fitBoxToAspect(slot, null, "portrait")).toEqual(slot);
  });
});

describe("zoom", () => {
  it("at zoom 1 the photo exactly covers the frame", () => {
    expect(coverSize(1, 1.5)).toEqual({ w: 1.5, h: 1 });
    expect(coverSize(1, 0.5)).toEqual({ w: 1, h: 2 });
  });

  it("the minimum zoom shows the whole photo, touching two edges", () => {
    const r = photoRect(1, 1.5, minZoom(1, 1.5));
    expect(r.w).toBeCloseTo(1);
    expect(r.h).toBeCloseTo(1 / 1.5);
    expect(r.top).toBeCloseTo((1 - 1 / 1.5) / 2); // centered
  });

  it("a frame with the photo's proportions can't be zoomed out (nothing is hidden)", () => {
    expect(minZoom(1.5, 1.5)).toBeCloseTo(1);
  });

  it("clamps between whole photo and the maximum zoom (5x)", () => {
    expect(clampZoom(0.1, 1, 2)).toBeCloseTo(0.5);
    expect(clampZoom(9, 1, 2)).toBe(5);
    expect(clampZoom(undefined, 1, 2)).toBe(1);
  });

  it("matches CSS object-position at zoom 1: focal point 0 aligns the left edges", () => {
    expect(photoRect(1, 2, 1, 0, 0.5).left).toBeCloseTo(0);
    expect(photoRect(1, 2, 1, 1, 0.5).left).toBeCloseTo(-1);
  });
});

describe("fitItemToPhoto", () => {
  const slot = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
  const landscape = { id: "l", width: 4000, height: 3000 };
  const portrait = { id: "p", width: 3000, height: 4000 };

  it("fits the frame to the photo inside its slot", () => {
    const fields = fitItemToPhoto({ ...slot }, landscape, "portrait");
    expect(realAspect(fields, "portrait")).toBeCloseTo(4 / 3, 6);
    expect(fields.slot).toEqual(slot);
    expect(fields.photo_aspect).toBeCloseTo(4 / 3);
  });

  it("repeated swaps don't shrink the frame", () => {
    let item = { ...slot };
    for (let i = 0; i < 10; i++) item = { ...item, ...fitItemToPhoto(item, i % 2 ? landscape : portrait, "portrait") };
    expect(item).toMatchObject(fitItemToPhoto({ ...slot }, landscape, "portrait"));
  });

  it("an empty frame takes its whole slot", () => {
    expect(fitItemToPhoto({ x: 0.2, y: 0.2, w: 0.1, h: 0.1, slot }, null, "portrait")).toMatchObject(slot);
  });

  it("a photo that loses at most 10 % fills its slot exactly", () => {
    // slot 0.707 on a portrait page, 3:4 photo: ~6 % cut on the sides
    const fields = fitItemToPhoto({ ...slot }, portrait, "portrait");
    expect(fields).toMatchObject(slot);
    expect(isCropped(fields, portrait, "portrait")).toBe(true);
  });

  it("never cuts into a face near the edge", () => {
    const face = { ...portrait, ai_has_face: true, ai_focal_x: 0.05, ai_focal_y: 0.5 };
    expect(realAspect(fitItemToPhoto({ ...slot }, face, "portrait"), "portrait")).toBeCloseTo(0.75, 6);
  });

  it("'show the whole photo' gives the frame the photo's shape again", () => {
    const filled = { ...slot, ...fitItemToPhoto({ ...slot }, portrait, "portrait"), scale: 1.4 };
    const whole = { ...filled, ...wholePhotoFields(filled, portrait, "portrait") };
    expect(realAspect(whole, "portrait")).toBeCloseTo(0.75, 6);
    expect(whole.scale).toBe(1);
    expect(isCropped(whole, portrait, "portrait")).toBe(false);
  });
});

describe("quarter turns", () => {
  it("snaps near a quarter turn and knows one", () => {
    expect(snapTurn(88.5)).toBe(90);
    expect(snapTurn(-91)).toBe(-90);
    expect(snapTurn(45)).toBe(45);
    expect(isQuarterTurn(-90)).toBe(true);
    expect(isQuarterTurn(180)).toBe(true);
    expect(isQuarterTurn(30)).toBe(false);
  });

  it("a photo on its side shows with its sides swapped", () => {
    expect(shownAspect({ rotation: 90, quarter_fit: true }, 1.5)).toBeCloseTo(1 / 1.5);
    expect(shownAspect({ rotation: -90, quarter_fit: true }, 1.5)).toBeCloseTo(1 / 1.5);
    expect(shownAspect({ rotation: 180, quarter_fit: true }, 1.5)).toBe(1.5);
    // Turned before this: unchanged.
    expect(shownAspect({ rotation: 90 }, 1.5)).toBe(1.5);
  });

  it("turning by a quarter turn doesn't zoom in, and the whole photo can be shown", () => {
    const item = { x: 0.1, y: 0.1, w: 0.3, h: 0.5, scale: 1 };
    const turned = { ...item, ...turnPatch(item, 90, 0.6) };
    expect(turned).toMatchObject({ rotation: 90, quarter_fit: true, scale: 1 });
    // A landscape photo (3:2) on its side in a portrait frame: shown whole
    // in a frame with its turned (portrait) shape.
    const whole = wholePhotoFields(turned, { width: 1500, height: 1000 }, "portrait");
    expect(((whole.w / whole.h) * pageAspect("portrait"))).toBeCloseTo(1000 / 1500, 3);
    expect(isCropped({ ...turned, ...whole }, { width: 1500, height: 1000 }, "portrait")).toBe(false);
    expect(minZoom(0.6, shownAspect(turned, 1.5))).toBeLessThan(1);
  });

  it("another angle still zooms in to keep the frame filled", () => {
    const p = turnPatch({ scale: 1 }, 30, 0.6);
    expect(p.quarter_fit).toBe(false);
    expect(p.scale).toBeGreaterThan(1);
  });
});

describe("Turn button (quarterTurnPatch)", () => {
  it("turns frame and photo together: sides swapped on the page, same place, nothing zoomed", () => {
    const item = { x: 0.2, y: 0.1, w: 0.3, h: 0.4, scale: 1.2, focal_x: 0.2, focal_y: 0.7, photo_aspect: 1.5 };
    const p = quarterTurnPatch(item, "portrait");
    const pa = pageAspect("portrait");
    expect(p.w * pa).toBeCloseTo(item.h, 6); // real width = old real height
    expect(p.h).toBeCloseTo(item.w * pa, 6);
    expect(p.x + p.w / 2).toBeCloseTo(item.x + item.w / 2, 6); // same centre
    expect(p.y + p.h / 2).toBeCloseTo(item.y + item.h / 2, 6);
    expect(p).toMatchObject({ rotation: 90, quarter_fit: true });
    expect(p.scale).toBeUndefined(); // zoom kept
    expect(p.focal_x).toBeCloseTo(0.3); // the same part in view, turned
    expect(p.focal_y).toBeCloseTo(0.2);
    // Four turns: back where it started.
    let it2 = { ...item };
    for (let i = 0; i < 4; i++) it2 = { ...it2, ...quarterTurnPatch(it2, "portrait") };
    expect(it2.rotation % 360).toBe(0);
    expect(it2.w).toBeCloseTo(item.w, 6);
    expect(it2.focal_x).toBeCloseTo(item.focal_x, 6);
    expect(it2.focal_y).toBeCloseTo(item.focal_y, 6);
  });

  it("stays inside the page", () => {
    const p = quarterTurnPatch({ x: 0, y: 0.05, w: 1, h: 0.9 }, "portrait");
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x + p.w).toBeLessThanOrEqual(1 + 1e-9);
    expect(p.y + p.h).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe("Crop window (cropRegionPatch, visibleRegion)", () => {
  const photo = { width: 1500, height: 1000 };
  it("the frame then shows exactly the part chosen, in its shape", () => {
    const item = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, scale: 1, focal_x: 0.5, focal_y: 0.5, photo_aspect: 1.5 };
    const region = { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.7 };
    const p = cropRegionPatch(item, region, "portrait", 1.5);
    const cropped = { ...item, ...p };
    // The frame's shape is the part's shape.
    expect((p.w / p.h) * pageAspect("portrait")).toBeCloseTo((1.5 * 0.4) / 0.6, 6);
    const seen = visibleRegion(cropped, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(seen[k]).toBeCloseTo(region[k], 6);
    // About the same size on the page, around the same centre.
    expect(p.x + p.w / 2).toBeCloseTo(item.x + item.w / 2, 6);
    expect(p.w * p.h).toBeCloseTo(item.w * item.h, 6);
    expect(isCropped(cropped, photo, "portrait")).toBe(true);
  });

  it("the whole photo: nothing cut, the photo's own shape", () => {
    const item = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, scale: 1.4, focal_x: 0.2, focal_y: 0.8, photo_aspect: 1.5 };
    const p = cropRegionPatch(item, { x0: 0, y0: 0, x1: 1, y1: 1 }, "portrait", 1.5);
    expect(p.scale).toBeCloseTo(1, 6);
    expect(isCropped({ ...item, ...p }, photo, "portrait")).toBe(false);
  });

  it("a photo on its side is cropped as it's seen", () => {
    const item = { x: 0.1, y: 0.1, w: 0.3, h: 0.4, rotation: 90, quarter_fit: true, scale: 1, photo_aspect: 1.5 };
    const region = { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.6 };
    const p = cropRegionPatch(item, region, "portrait", 1.5);
    const seen = visibleRegion({ ...item, ...p }, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(seen[k]).toBeCloseTo(region[k], 6);
  });
});

describe("a layout keeps a hand crop (fitCroppedToSlot)", () => {
  it("the part chosen is still what the frame shows in its new slot", () => {
    const item = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, scale: 1, focal_x: 0.5, focal_y: 0.5, photo_aspect: 1.5 };
    const region = { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.7 };
    const cropped = { ...item, ...cropRegionPatch(item, region, "portrait", 1.5) };
    expect(cropped.crop).toBe(true);
    // A wide slot: the frame takes the part's own shape, the same part shows.
    const slot = { x: 0.05, y: 0.05, w: 0.9, h: 0.3 };
    const moved = { ...cropped, ...fitCroppedToSlot(cropped, slot, "portrait", 1.5) };
    const seen = visibleRegion(moved, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(seen[k]).toBeCloseTo(region[k], 4);
    expect(moved.x).toBeGreaterThanOrEqual(slot.x - 1e-9);
    expect(moved.x + moved.w).toBeLessThanOrEqual(slot.x + slot.w + 1e-9);
    expect(moved.crop).toBe(true);
  });

  it("a slot of nearly the part's shape is filled, the part trimmed a little around its centre", () => {
    const item = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, scale: 1, focal_x: 0.5, focal_y: 0.5, photo_aspect: 1.5 };
    const region = { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.7 };
    const cropped = { ...item, ...cropRegionPatch(item, region, "portrait", 1.5) };
    const slot = { x: 0.05, y: 0.05, w: 0.9, h: 0.6 };
    const moved = { ...cropped, ...fitCroppedToSlot(cropped, slot, "portrait", 1.5) };
    const seen = visibleRegion(moved, "portrait", 1.5);
    // Never more than the part chosen, and centred on it.
    expect(seen.x0).toBeGreaterThanOrEqual(region.x0 - 1e-6);
    expect(seen.y0).toBeGreaterThanOrEqual(region.y0 - 1e-6);
    expect(seen.x1).toBeLessThanOrEqual(region.x1 + 1e-6);
    expect(seen.y1).toBeLessThanOrEqual(region.y1 + 1e-6);
    expect((seen.x0 + seen.x1) / 2).toBeCloseTo(0.4, 4);
    expect((seen.y0 + seen.y1) / 2).toBeCloseTo(0.4, 4);
    // Most of it stays.
    expect((seen.x1 - seen.x0) * (seen.y1 - seen.y0)).toBeGreaterThan(0.24 * 0.8);
  });

  it("Whole photo forgets the crop", () => {
    const whole = wholePhotoFields({ x: 0, y: 0, w: 0.5, h: 0.5, crop: true, photo_aspect: 1.5 }, null, "portrait");
    expect(whole.crop).toBe(false);
  });
});

describe("resizing a frame cropped by hand (croppedResizePatch)", () => {
  const item = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, scale: 1, focal_x: 0.5, focal_y: 0.5, photo_aspect: 1.5 };
  const region = { x0: 0.2, y0: 0.1, x1: 0.6, y1: 0.7 };
  const cropped = { ...item, ...cropRegionPatch(item, region, "portrait", 1.5) };

  it("bigger, same shape: the same part shows, nothing more", () => {
    const patch = { w: cropped.w * 1.5, h: cropped.h * 1.5 };
    const next = { ...cropped, ...croppedResizePatch(cropped, patch, "portrait", 1.5) };
    const seen = visibleRegion(next, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(seen[k]).toBeCloseTo(region[k], 4);
  });

  it("a side pulled trims the part around its centre; pushed back, the whole part returns", () => {
    const wide = { ...cropped, ...croppedResizePatch(cropped, { w: cropped.w * 1.6 }, "portrait", 1.5) };
    const seen = visibleRegion(wide, "portrait", 1.5);
    expect(seen.x0).toBeCloseTo(region.x0, 4);
    expect(seen.x1).toBeCloseTo(region.x1, 4);
    expect(seen.y0).toBeGreaterThan(region.y0 + 0.01);
    expect(seen.y1).toBeLessThan(region.y1 - 0.01);
    expect((seen.y0 + seen.y1) / 2).toBeCloseTo(0.4, 4);
    const back = { ...wide, ...croppedResizePatch(wide, { w: cropped.w }, "portrait", 1.5) };
    const again = visibleRegion(back, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(again[k]).toBeCloseTo(region[k], 4);
  });

  it("moving the photo in its frame (Modifier) makes the part shown the one kept", () => {
    const patch = adjustCroppedPatch(cropped, { focal_x: 0 }, "portrait", 1.5);
    const seen = visibleRegion({ ...cropped, ...patch }, "portrait", 1.5);
    expect(patch.crop_region).toEqual(seen);
    expect(adjustCroppedPatch(item, { focal_x: 0 }, "portrait", 1.5).crop_region).toBeUndefined();
  });

  it("the Turn button turns the part kept with the photo", () => {
    const turned = { ...cropped, ...quarterTurnPatch(cropped, "portrait") };
    const seen = visibleRegion(turned, "portrait", 1.5);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(turned.crop_region[k]).toBeCloseTo(seen[k], 4);
  });
});

describe("a photo moved into another slot (placeInSlot)", () => {
  const photo = { width: 3000, height: 4000 };
  const page = { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };

  it("a narrow frame zoomed in shows the same part in its new place, not a close-up", () => {
    // A side pulled in: a thin strip of the photo, zoomed in.
    const strip = { x: 0.4, y: 0.1, w: 0.12, h: 0.5, scale: 3, focal_x: 0.3, focal_y: 0.5, photo_aspect: 0.75 };
    const before = visibleRegion(strip, "portrait", 0.75);
    const moved = { ...strip, ...placeInSlot(strip, page, photo, "portrait") };
    const after = visibleRegion(moved, "portrait", 0.75);
    for (const k of ["x0", "y0", "x1", "y1"]) expect(after[k]).toBeCloseTo(before[k], 3);
    expect(moved.crop).toBe(false);
  });

  it("a photo not zoomed is placed afresh in the slot", () => {
    const item = { x: 0.1, y: 0.1, w: 0.3, h: 0.3, scale: 1, focal_x: 0.5, focal_y: 0.4, photo_aspect: 0.75 };
    expect(placeInSlot(item, page, photo, "portrait")).toEqual(fitItemToPhoto({ ...item, slot: page }, photo, "portrait"));
  });
});
