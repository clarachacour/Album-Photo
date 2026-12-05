// Geometry of a photo inside its frame. Positions are fractions of the page
// (0-1), so a frame's real aspect ratio is (w / h) * PAGE_ASPECT_WH.
// Mirrors fit_box_to_photo in backend/app/services/layout.py.

import { MAX_CROP } from "@/lib/layoutPatterns";

// A4 / A5 share the ISO 216 ratio: only the orientation matters.
export const PAGE_ASPECT_WH = { portrait: 0.7071, landscape: 1.4142 };
// Up to 5×: a photo cropped to a small part of it (the "Crop" window) is
// shown that much enlarged (the print resolution warning says when it's
// too much).
export const MAX_ZOOM = 5;

export function pageAspect(orientation) {
  return PAGE_ASPECT_WH[orientation] || PAGE_ASPECT_WH.portrait;
}

export function photoAspectOf(photo) {
  return photo?.width && photo?.height ? photo.width / photo.height : null;
}

/** Whether `degrees` is a quarter turn (0, ±90, ±180…), within a hair. */
export function isQuarterTurn(degrees) {
  const m = (((degrees || 0) % 90) + 90) % 90;
  return m < 0.01 || m > 89.99;
}

/** A turn of `degrees` near a quarter turn (within 2°) lands on it. */
export function snapTurn(degrees) {
  const q = Math.round((degrees || 0) / 90) * 90;
  return Math.abs((degrees || 0) - q) <= 2 ? q : degrees;
}

/**
 * The proportions the photo shows in its frame: a photo given a quarter
 * turn (item.quarter_fit, set when it's turned by 90° or 270°) shows on its
 * side, its width and height swapped. Photos turned before this kept the
 * old way (zoomed in to fill): quarter_fit isn't set on them.
 */
export function shownAspect(item, aspect) {
  if (!aspect || !item?.quarter_fit) return aspect;
  const half = (((item.rotation || 0) % 180) + 180) % 180;
  return Math.abs(half - 90) < 0.01 ? 1 / aspect : aspect;
}

/** Largest box with the photo's proportions inside `slot`, centered in it. */
export function fitBoxToAspect(slot, photoAspect, orientation) {
  const box = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
  if (!photoAspect || photoAspect <= 0) return box;
  const pa = pageAspect(orientation);
  const slotAspect = (slot.w / slot.h) * pa;
  if (photoAspect >= slotAspect) {
    box.h = (slot.w * pa) / photoAspect;
  } else {
    box.w = (slot.h * photoAspect) / pa;
  }
  box.x = slot.x + (slot.w - box.w) / 2;
  box.y = slot.y + (slot.h - box.h) / 2;
  return box;
}

/**
 * Size of the photo relative to its frame when it just covers it (zoom 1),
 * e.g. { w: 1.33, h: 1 } for a landscape photo in a square frame.
 */
export function coverSize(frameAspect, photoAspect) {
  return photoAspect >= frameAspect
    ? { w: photoAspect / frameAspect, h: 1 }
    : { w: 1, h: frameAspect / photoAspect };
}

/** Zoom at which the whole photo is visible in the frame (≤ 1). */
export function minZoom(frameAspect, photoAspect) {
  if (!frameAspect || !photoAspect) return 1;
  const c = coverSize(frameAspect, photoAspect);
  return 1 / Math.max(c.w, c.h);
}

export function clampZoom(zoom, frameAspect, photoAspect) {
  const z = Number.isFinite(zoom) ? zoom : 1;
  return Math.min(MAX_ZOOM, Math.max(minZoom(frameAspect, photoAspect), z));
}

/**
 * Where the photo sits in its frame, as fractions of the frame: at zoom 1 it
 * covers the frame, below 1 it shrinks until fully visible. The focal point
 * decides which part stays in view (same rule as CSS object-position).
 */
export function photoRect(frameAspect, photoAspect, zoom, focalX = 0.5, focalY = 0.5) {
  const c = coverSize(frameAspect, photoAspect);
  const w = c.w * zoom;
  const h = c.h * zoom;
  return { w, h, left: (1 - w) * focalX, top: (1 - h) * focalY };
}

// A face's centre must stay at least this far (fraction of the photo) from
// an edge the frame cuts. Mirrors FACE_MARGIN in the backend's layout.py.
const FACE_MARGIN = 0.12;

/** Fraction of the photo a frame of frameAspect cuts off (0 = shown whole). */
export function cutFraction(frameAspect, photoAspect) {
  if (!frameAspect || !photoAspect) return 0;
  return 1 - Math.min(frameAspect / photoAspect, photoAspect / frameAspect);
}

function faceSafe(photo, photoAspect, frameAspect) {
  if (!photo?.ai_has_face) return true;
  const wider = photoAspect >= frameAspect; // cut left/right, else top/bottom
  const kept = wider ? frameAspect / photoAspect : photoAspect / frameAspect;
  const focal = (wider ? photo.ai_focal_x : photo.ai_focal_y) ?? 0.5;
  const start = focal * (1 - kept); // where the visible part starts (CSS object-position)
  return focal - start >= FACE_MARGIN && start + kept - focal >= FACE_MARGIN;
}

/**
 * The frame for `photo` in `slot` — same rule as frame_for in the backend:
 * the whole slot when filling it cuts at most MAX_CROP of the photo and
 * never into a detected face (frames then line up exactly with the
 * template), otherwise the photo's own shape inside the slot.
 */
export function frameForPhoto(slot, photo, orientation) {
  const box = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
  const aspect = photoAspectOf(photo);
  if (!aspect) return box;
  const slotAspect = (slot.w / slot.h) * pageAspect(orientation);
  if (cutFraction(slotAspect, aspect) <= MAX_CROP + 1e-9 && faceSafe(photo, aspect, slotAspect)) return box;
  return fitBoxToAspect(slot, aspect, orientation);
}

/**
 * New position fields for a frame receiving `photo` (swap, replace, layout
 * change…), placed in its slot — the area it was given by the layout — by
 * frameForPhoto. Keeping the slot means repeated swaps don't shrink the
 * frame step by step.
 */
export function fitItemToPhoto(item, photo, orientation) {
  const slot = item.slot || { x: item.x, y: item.y, w: item.w, h: item.h };
  const aspect = photoAspectOf(photo);
  if (!aspect) return { ...slot, slot, photo_aspect: null };
  return { ...frameForPhoto(slot, photo, orientation), slot, photo_aspect: aspect };
}

/** "Show the whole photo": the frame takes the photo's own shape in its slot, nothing cut. */
export function wholePhotoFields(item, photo, orientation) {
  const slot = item.slot || { x: item.x, y: item.y, w: item.w, h: item.h };
  const aspect = photoAspectOf(photo) || item.photo_aspect;
  if (!aspect) return {};
  // A photo on its side (quarter turn) shows with its sides swapped.
  return { ...fitBoxToAspect(slot, shownAspect(item, aspect), orientation), slot, photo_aspect: aspect, scale: 1, focal_x: 0.5, focal_y: 0.5, crop: false, crop_region: null };
}

/** Whether a frame currently hides part of its photo (beyond rounding). */
export function isCropped(item, photo, orientation) {
  const aspect = shownAspect(item, photoAspectOf(photo) || item.photo_aspect);
  if (!aspect || !item.w || !item.h) return false;
  return cutFraction((item.w / item.h) * pageAspect(orientation), aspect) > 0.005;
}

/**
 * The zoom a photo turned by `degrees` inside its frame needs so the frame
 * stays filled (no empty corners): the frame's box must fit inside the
 * turned photo, which at zoom 1 just covers the frame.
 */
export function zoomToFillTurned(frameAspect, degrees) {
  const a = (Math.abs(degrees || 0) % 180) * (Math.PI / 180);
  const cos = Math.abs(Math.cos(a));
  const sin = Math.abs(Math.sin(a));
  const fa = frameAspect || 1;
  return cos + Math.max(fa, 1 / fa) * sin;
}

/**
 * A photo frame resized from a side or corner crops its photo: the photo
 * stays where it is on the page (same size, same place) and only the frame's
 * edge moves over it. Adds the zoom and focal point that keep it there to
 * `patch` (new x/y/w/h). Pulled past the photo's edge, the photo grows to
 * keep the frame filled. A photo turned in its frame keeps the old way.
 */
export function cropPatch(item, patch, orientation, rawAspect) {
  // A photo on its side (quarter turn) is cropped like any other, with its
  // sides swapped; one turned by another angle keeps the old way.
  const photoAspect = shownAspect(item, rawAspect);
  if (!photoAspect || (item.rotation && !item.quarter_fit) || (patch.w === undefined && patch.h === undefined)) return patch;
  const pa = pageAspect(orientation);
  const n = { x: item.x, y: item.y, w: item.w, h: item.h, ...patch };
  // Frame sizes in one unit (page height = 1).
  const fw = item.w * pa, fh = item.h;
  const nw = n.w * pa, nh = n.h;
  if (!(fw > 0 && fh > 0 && nw > 0 && nh > 0)) return patch;
  // How far the frame's own top-left corner moved, along its own sides.
  const a = (-(item.frame_rotation || 0) * Math.PI) / 180;
  const dcx = (n.x + n.w / 2 - (item.x + item.w / 2)) * pa;
  const dcy = n.y + n.h / 2 - (item.y + item.h / 2);
  const ox = dcx * Math.cos(a) - dcy * Math.sin(a) - (nw - fw) / 2;
  const oy = dcx * Math.sin(a) + dcy * Math.cos(a) - (nh - fh) / 2;
  // The photo now, in the frame.
  const zoom = item.scale ?? 1;
  const c = coverSize(fw / fh, photoAspect);
  const iw = c.w * zoom * fw, ih = c.h * zoom * fh;
  const left = (fw - iw) * (item.focal_x ?? 0.5) - ox;
  const top = (fh - ih) * (item.focal_y ?? 0.5) - oy;
  // Same size in the new frame (never smaller than filling it, unless it
  // was already shown smaller).
  const nc = coverSize(nw / nh, photoAspect);
  const nz = Math.min(MAX_ZOOM, Math.max(Math.min(1, zoom), iw / (nc.w * nw)));
  const niw = nc.w * nz * nw, nih = nc.h * nz * nh;
  const focal = (offset, frame, img) => (Math.abs(frame - img) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, offset / (frame - img))));
  return { ...patch, scale: nz, focal_x: focal(left, nw, niw), focal_y: focal(top, nh, nih) };
}

/**
 * The fields for turning a photo in its frame by `degrees`. A quarter turn
 * (snapped to within 2°) shows the photo on its side, whole when zoomed
 * out; any other angle zooms in just enough to keep the frame filled.
 */
export function turnPatch(item, degrees, frameAspect) {
  const r = snapTurn(degrees);
  const scale = item.scale ?? 1;
  // The photo turned in its frame shows another part: a hand crop is let go.
  const forget = item.crop ? { crop: false, crop_region: null } : {};
  if (isQuarterTurn(r)) return { rotation: r, quarter_fit: true, scale: Math.min(scale, 1), ...forget };
  return { rotation: r, quarter_fit: false, scale: Math.max(item.quarter_fit ? 1 : scale, zoomToFillTurned(frameAspect, r)), ...forget };
}

/**
 * "Turn" button: the photo and its frame turn together by a quarter turn
 * (clockwise), around the frame's centre. Nothing is zoomed or cut: the
 * frame takes the turned shape and shows exactly what it showed, on its
 * side. Kept inside the page (made smaller only if it no longer fits).
 */
export function quarterTurnPatch(item, orientation) {
  const pa = pageAspect(orientation);
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  // Width and height swap on the page (positions are shares of the page's
  // width and height, which differ).
  let w = item.h / pa;
  let h = item.w * pa;
  const k = Math.min(1, 1 / w, 1 / h);
  w *= k;
  h *= k;
  const x = Math.min(Math.max(cx - w / 2, 0), 1 - w);
  const y = Math.min(Math.max(cy - h / 2, 0), 1 - h);
  let rotation = Math.round((item.rotation || 0) / 90) * 90 + 90;
  if (rotation > 180) rotation -= 360;
  // A photo turned the old way (zoomed in to fill) starts fresh; otherwise
  // the same part stays in view, turned with it.
  const fresh = !!item.rotation && !item.quarter_fit;
  const fx = item.focal_x ?? 0.5;
  const fy = item.focal_y ?? 0.5;
  return {
    x, y, w, h,
    slot: { x, y, w, h },
    rotation,
    quarter_fit: true,
    ...(fresh ? { scale: 1, focal_x: 0.5, focal_y: 0.5 } : { focal_x: 1 - fy, focal_y: fx }),
    // A part cropped by hand turns with it.
    ...(item.crop_region && !fresh
      ? { crop_region: { x0: 1 - item.crop_region.y1, y0: item.crop_region.x0, x1: 1 - item.crop_region.y0, y1: item.crop_region.x1 } }
      : {}),
  };
}

/** Whether the "Crop" window can be used on this frame (a photo turned by
 * another angle than a quarter turn the old way can't). */
export function canCrop(item) {
  return !item.rotation || !!item.quarter_fit;
}

/**
 * The part of the photo a frame shows, as shares of the photo (as seen,
 * turned when it's on its side): { x0, y0, x1, y1 } between 0 and 1.
 */
export function visibleRegion(item, orientation, rawAspect) {
  const aspect = shownAspect(item, rawAspect);
  const frameAspect = (item.w / item.h) * pageAspect(orientation);
  if (!aspect || !frameAspect) return { x0: 0, y0: 0, x1: 1, y1: 1 };
  const r = photoRect(frameAspect, aspect, clampZoom(item.scale ?? 1, frameAspect, aspect), item.focal_x ?? 0.5, item.focal_y ?? 0.5);
  const clip = (v) => Math.min(1, Math.max(0, v));
  return { x0: clip(-r.left / r.w), y0: clip(-r.top / r.h), x1: clip((1 - r.left) / r.w), y1: clip((1 - r.top) / r.h) };
}

/** The smallest part of a photo the "Crop" window keeps, per side (its
 * longer side at least 1/MAX_ZOOM of the photo's). */
export const MIN_CROP = 0.05;

/**
 * "Crop": the frame shows exactly `region` of its photo (shares of the
 * photo, see visibleRegion) and takes its shape — about the same size on
 * the page, around the same centre, kept inside the page.
 */
export function cropRegionPatch(item, region, orientation, rawAspect) {
  const aspect = shownAspect(item, rawAspect);
  const pa = pageAspect(orientation);
  const du = Math.max(MIN_CROP, region.x1 - region.x0);
  const dv = Math.max(MIN_CROP, region.y1 - region.y0);
  const frameAspect = (aspect * du) / dv;
  // Same area on the page as the frame had, around its centre.
  const area = item.w * pa * item.h;
  let h = Math.sqrt(area / frameAspect);
  let w = (frameAspect * h) / pa;
  const k = Math.min(1, 1 / w, 1 / h);
  w *= k;
  h *= k;
  const cx = item.x + item.w / 2;
  const cy = item.y + item.h / 2;
  const x = Math.min(Math.max(cx - w / 2, 0), 1 - w);
  const y = Math.min(Math.max(cy - h / 2, 0), 1 - h);
  return {
    x, y, w, h,
    slot: { x, y, w, h },
    ...regionFields(region.x0, region.y0, du, dv, frameAspect, aspect),
    // Cropped by hand: a new layout or a resized frame keeps this part (see
    // fitCroppedToSlot, croppedResizePatch).
    crop: true,
    crop_region: { x0: region.x0, y0: region.y0, x1: region.x0 + du, y1: region.y0 + dv },
  };
}

// The zoom and focal point that make the part of the photo starting at
// (x0, y0), du × dv (shares of the photo), fill a frame of frameAspect.
function regionFields(x0, y0, du, dv, frameAspect, aspect) {
  const zoom = Math.min(MAX_ZOOM, 1 / Math.max(du, dv));
  const c = coverSize(frameAspect, aspect);
  const W = c.w * zoom;
  const H = c.h * zoom;
  const focal = (start, size) => (Math.abs(1 - size) < 1e-9 ? 0.5 : Math.min(1, Math.max(0, (-start * size) / (1 - size))));
  return { scale: zoom, focal_x: focal(x0, W), focal_y: focal(y0, H) };
}

/**
 * A photo cropped by hand, put in a new slot (a layout chosen for its
 * page): it keeps the part chosen, placed like a photo of that part's
 * shape (see frameForPhoto); when the frame's shape differs, the part is
 * trimmed around its centre to fill it.
 */
export function fitCroppedToSlot(item, slot, orientation, rawAspect) {
  const aspect = shownAspect(item, rawAspect);
  const r = cropRegionOf(item, orientation, rawAspect);
  const partAspect = (aspect * (r.x1 - r.x0)) / (r.y1 - r.y0);
  const box = frameForPhoto(slot, { width: partAspect * 1000, height: 1000 }, orientation);
  const frameAspect = (box.w / box.h) * pageAspect(orientation);
  return { ...box, slot, photo_aspect: rawAspect, ...partFields(r, frameAspect, aspect), crop: !!item.crop };
}

/**
 * A photo frame moved into a new slot (a layout chosen, a swap): a photo
 * cropped by hand, or zoomed in (a side pulled in, "Modifier"), keeps the
 * part it showed (see fitCroppedToSlot) — its old zoom alone would enlarge
 * it again in a frame of another size. Any other is placed afresh in the
 * slot (fitItemToPhoto), keeping its zoom (≤ 1) and focal point.
 */
export function placeInSlot(item, slot, photo, orientation) {
  const aspect = photoAspectOf(photo) || item.photo_aspect;
  if (aspect && canCrop(item) && (item.crop || (item.scale ?? 1) > 1.01)) return fitCroppedToSlot(item, slot, orientation, aspect);
  return fitItemToPhoto({ ...item, slot }, photo, orientation);
}

// The part a hand crop chose (kept with it), else the part now shown.
function cropRegionOf(item, orientation, rawAspect) {
  const r = item.crop_region || visibleRegion(item, orientation, rawAspect);
  return { x0: r.x0, y0: r.y0, x1: Math.max(r.x1, r.x0 + MIN_CROP), y1: Math.max(r.y1, r.y0 + MIN_CROP) };
}

// The zoom and focal point showing `r` in a frame of frameAspect: when the
// shapes differ, the part is trimmed around its centre to fill the frame.
function partFields(r, frameAspect, aspect) {
  let x0 = r.x0;
  let y0 = r.y0;
  let du = r.x1 - r.x0;
  let dv = r.y1 - r.y0;
  const partAspect = (aspect * du) / dv;
  if (partAspect > frameAspect + 1e-9) {
    const nu = (frameAspect * dv) / aspect;
    x0 += (du - nu) / 2;
    du = nu;
  } else if (partAspect < frameAspect - 1e-9) {
    const nv = (aspect * du) / frameAspect;
    y0 += (dv - nv) / 2;
    dv = nv;
  }
  return regionFields(x0, y0, du, dv, frameAspect, aspect);
}

/**
 * A frame cropped by hand, resized: the part chosen grows or shrinks with
 * it (nothing more of the photo shows). A side pulled changes the frame's
 * shape: the part is then trimmed around its centre to fill it, and comes
 * back whole when the frame gets its shape back.
 */
export function croppedResizePatch(item, patch, orientation, rawAspect) {
  const aspect = shownAspect(item, rawAspect);
  const w = patch.w ?? item.w;
  const h = patch.h ?? item.h;
  if (!aspect || !(w > 0 && h > 0) || (patch.w === undefined && patch.h === undefined)) return patch;
  const r = cropRegionOf(item, orientation, rawAspect);
  return { ...patch, ...partFields(r, (w / h) * pageAspect(orientation), aspect), crop_region: r };
}

/** Moving or zooming the photo inside a frame cropped by hand ("Modifier"):
 * what it then shows becomes the part kept. */
export function adjustCroppedPatch(item, patch, orientation, rawAspect) {
  if (!item.crop || !rawAspect) return patch;
  return { ...patch, crop_region: visibleRegion({ ...item, ...patch }, orientation, rawAspect) };
}
