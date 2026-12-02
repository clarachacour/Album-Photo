import { api, coverAssetUrl } from "@/lib/api";
import { isSvgFile, svgToPng } from "@/lib/svgToPng";
import { toast } from "sonner";
import { DEFAULT_TITLE_BOX, NEW_ITEM_BOX } from "@/lib/coverDefaults";
import i18n from "@/lib/i18n";
import { drawingBox } from "@/lib/coverDrawings";
import { fitBoxToAspect, pageAspect } from "@/lib/photoFit";

export function cryptoRandom() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2, 10)}`;
}

const SNAP_THRESHOLD = 0.02; // 2% of the page — how close counts as "aligned"

// Finds the best-matching guide line for one axis: checks the item's start,
// center and end against the page center plus every sibling's start, center
// and end. Returns the (possibly snapped) position and the guide's location
// (for drawing the line), or leaves the position untouched if nothing lines up.
function findSnap(pos, size, siblings, axis) {
  const sizeKey = axis === "x" ? "w" : "h";
  const candidates = [0.5];
  for (const s of siblings) {
    if (s[axis] == null || s[sizeKey] == null) continue;
    candidates.push(s[axis], s[axis] + s[sizeKey] / 2, s[axis] + s[sizeKey]);
  }
  const points = [
    { edge: "start", value: pos },
    { edge: "center", value: pos + size / 2 },
    { edge: "end", value: pos + size },
  ];
  let best = null;
  for (const c of candidates) {
    for (const p of points) {
      const diff = Math.abs(p.value - c);
      if (diff < SNAP_THRESHOLD && (!best || diff < best.diff)) {
        const newPos = p.edge === "start" ? c : p.edge === "center" ? c - size / 2 : c - size;
        best = { diff, guide: c, newPos };
      }
    }
  }
  if (best) return { value: best.newPos, guide: best.guide };
  return { value: pos, guide: null };
}

export function computeAlignSnap(pos, size, siblings, axis) {
  return findSnap(pos, size, siblings || [], axis);
}

// Same idea as findSnap, but for resizing (dragging the corner handle)
// instead of moving. The item's top-left corner (pos) stays fixed during a
// corner-handle resize — only the opposite edge (pos + size) actually
// moves — so that's the only point worth snapping here, unlike a move
// (which checks the item's start, center, AND end, since the whole item
// shifts together).
function findResizeSnap(pos, size, siblings, axis) {
  const sizeKey = axis === "x" ? "w" : "h";
  const candidates = [0.5];
  for (const s of siblings) {
    if (s[axis] == null || s[sizeKey] == null) continue;
    candidates.push(s[axis], s[axis] + s[sizeKey] / 2, s[axis] + s[sizeKey]);
  }
  const end = pos + size;
  let best = null;
  for (const c of candidates) {
    const diff = Math.abs(end - c);
    if (diff < SNAP_THRESHOLD && (!best || diff < best.diff)) {
      best = { diff, guide: c, newSize: Math.max(0.02, c - pos) };
    }
  }
  if (best) return { value: best.newSize, guide: best.guide };
  return { value: size, guide: null };
}

export function computeResizeAlignSnap(pos, size, siblings, axis) {
  return findResizeSnap(pos, size, siblings || [], axis);
}

/**
 * One edge being pulled (a side or corner handle): where it lands when it's
 * close to the page centre or to another item's start, centre or end.
 * { value, guide } — guide null when nothing is close.
 */
export function snapEdge(edge, siblings, axis) {
  const sizeKey = axis === "x" ? "w" : "h";
  const candidates = [0.5];
  for (const s of siblings || []) {
    if (s[axis] == null || s[sizeKey] == null) continue;
    candidates.push(s[axis], s[axis] + s[sizeKey] / 2, s[axis] + s[sizeKey]);
  }
  let best = null;
  for (const c of candidates) {
    const diff = Math.abs(edge - c);
    if (diff < SNAP_THRESHOLD && (!best || diff < best.diff)) best = { diff, c };
  }
  return best ? { value: best.c, guide: best.c } : { value: edge, guide: null };
}

// What "Delete" changes on the cover for a selected built-in piece (extra
// items are removed from their list instead): texts of their own are
// emptied, the title / spine title / logo / divider are hidden — they can
// be put back from the panel's "Add" section (see RESTORABLE), or undone.
export function deletePatch(mode) {
  switch (mode) {
    case "title": return { title_hidden: true };
    case "spine-title": return { spine_title_hidden: true };
    case "spine-subtitle": return { spine_subtitle: "" };
    case "spine-caption": return { spine_caption: "" };
    case "spine-logo": return { spine_logo_hidden: true };
    case "spine-divider": return { spine_divider_hidden: true };
    default: return null;
  }
}

export function makeCoverEditingActions({ setAlbum, albumId, coverSel, setCoverSel }) {
  const updateCover = (patch) => {
    setAlbum((prev) => ({ ...prev, cover: { ...(prev.cover || {}), ...patch } }));
  };

  // The front-cover title is dragged/resized like any other item (raw {x,y}
  // or {w,h} patches from DraggableItem), but it's stored under dedicated
  // title_x/title_y/title_w/title_h fields on `cover` — this maps between
  // the two and applies the same center-snapping as other elements.
  const updateCoverTitle = (patch) => {
    setAlbum((prev) => {
      const cover = prev.cover || {};
      const w = patch.w ?? cover.title_w ?? 0.84;
      const h = patch.h ?? cover.title_h ?? 0.28;
      const siblings = cover.extra_items || [];
      const mapped = {};
      if (patch.w !== undefined && patch.x !== undefined) {
        // Resizing a turned title also moves it (see rotatedResize): no
        // snapping then, it would make the frame jump.
        mapped.title_x = patch.x;
        mapped.title_y = patch.y;
        mapped.align_guide_x = null;
        mapped.align_guide_y = null;
      } else if (patch.x !== undefined) {
        const s = computeAlignSnap(patch.x, w, siblings, "x");
        mapped.title_x = s.value;
        mapped.align_guide_x = s.guide;
      }
      if (patch.y !== undefined && patch.w === undefined) {
        const s = computeAlignSnap(patch.y, h, siblings, "y");
        mapped.title_y = s.value;
        mapped.align_guide_y = s.guide;
      }
      if (patch.w !== undefined) mapped.title_w = patch.w;
      if (patch.h !== undefined) mapped.title_h = patch.h;
      if (patch.rotation !== undefined) mapped.title_rotation = patch.rotation;
      return { ...prev, cover: { ...cover, ...mapped } };
    });
  };

  const updateAlbumTitle = (newTitle) => {
    setAlbum((prev) => ({ ...prev, title: newTitle }));
  };

  const updateCoverItem = (itemId, patch, side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";

    setAlbum((prev) => {
      const cover = prev.cover || {};
      const siblings = (cover[key] || []).filter((it) => it.id !== itemId);
      if (side === "front") {
        siblings.push({ x: cover.title_x ?? DEFAULT_TITLE_BOX.x, y: cover.title_y ?? DEFAULT_TITLE_BOX.y, w: cover.title_w ?? DEFAULT_TITLE_BOX.w, h: cover.title_h ?? DEFAULT_TITLE_BOX.h });
      }
      let guideX = null, guideY = null;
      const items = (cover[key] || []).map((it) => {
        if (it.id !== itemId) return it;

        const updatedPatch = { ...patch };
        const currentW = updatedPatch.w ?? it.w ?? 0;
        const currentH = updatedPatch.h ?? it.h ?? 0;

        if (updatedPatch.x !== undefined) {
          const s = computeAlignSnap(updatedPatch.x, currentW, siblings, "x");
          updatedPatch.x = s.value;
          guideX = s.guide;
        }
        if (updatedPatch.y !== undefined) {
          const s = computeAlignSnap(updatedPatch.y, currentH, siblings, "y");
          updatedPatch.y = s.value;
          guideY = s.guide;
        }

        return { ...it, ...updatedPatch };
      });

      const next = { ...prev, cover: { ...cover, [key]: items, align_guide_x: guideX, align_guide_y: guideY } };

      if (patch.content !== undefined) {
        const updated = items.find((it) => it.id === itemId);
        if (updated?.role === "country") {
          next.country = patch.content;
        } else if (updated?.role === "year") {
          const y = parseInt(patch.content, 10);
          if (!Number.isNaN(y)) next.year = y;
        }
      }
      return next;
    });

    setCoverSel((prev) => (prev && prev.mode === "item" && prev.itemId === itemId ? { ...prev } : prev));
  };

  // at: where it was clicked on the cover (shares of its width and height,
  // from "Add text"), the box then starts there as on a page; the default
  // place otherwise.
  const addCoverText = (content = i18n.t("coverPanel.newText"), side = coverSel?.side || "front", at = null) => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    const newItem = {
      id: cryptoRandom(),
      type: "text",
      content,
      ...NEW_ITEM_BOX.text,
      ...(at && {
        x: Math.min(Math.max(at.x - NEW_ITEM_BOX.text.w / 2, 0), 1 - NEW_ITEM_BOX.text.w),
        y: Math.min(Math.max(at.y - NEW_ITEM_BOX.text.h / 2, 0), 1 - NEW_ITEM_BOX.text.h),
      }),
      font: "'Manrope', sans-serif",
      font_size: 22,
      font_weight: "normal",
    };
    setAlbum((prev) => {
      const cover = prev.cover || {};
      newItem.color = cover.text_color || "#F9F8F6";
      return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), newItem] } };
    });
    setCoverSel({ mode: "item", side, itemId: newItem.id });
    toast.success(i18n.t("coverPanel.toast.textAdded"));
  };

  // The spine holds two free texts besides the title: the caption, then the
  // subtitle (shown right after the title). Fills the first empty one and
  // selects it so it can be typed in right away; null when both are used.
  const addSpineText = (cover = {}) => {
    const zone = !cover.spine_caption ? "spine-caption" : !cover.spine_subtitle ? "spine-subtitle" : null;
    if (!zone) return null;
    const field = zone === "spine-caption" ? "spine_caption" : "spine_subtitle";
    updateCover({ [field]: i18n.t("coverPanel.yourText") });
    setCoverSel({ mode: zone });
    return zone;
  };

  const addCoverShape = (shape_type = "rect", side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    const newItem = {
      id: cryptoRandom(),
      type: "shape",
      shape_type,
      ...NEW_ITEM_BOX.shape,
    };
    setAlbum((prev) => {
      const cover = prev.cover || {};
      newItem.fill_color = cover.accent_color || "#E56B55";
      return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), newItem] } };
    });
    setCoverSel({ mode: "item", side, itemId: newItem.id });
    toast.success(i18n.t("coverPanel.toast.shapeAdded"));
  };

  // `source`: a file chosen on this device, or an image already stored for
  // the cover (sent from the phone, Google Photos, an album photo — see
  // CoverImagePicker), as the server returned it.
  const addCoverImage = async (source, replaceItemId = null, side = coverSel?.side || "front") => {
    if (!source || !albumId) return null;
    const key = side === "back" ? "back_extra_items" : "extra_items";
    try {
      let data = source;
      if (typeof Blob !== "undefined" && source instanceof Blob) {
        const form = new FormData();
        // An SVG goes as a large PNG (see svgToPng).
        form.append("file", isSvgFile(source) ? await svgToPng(source) : source);
        ({ data } = await api.post(`/albums/${albumId}/cover-assets`, form, {
          headers: { "Content-Type": "multipart/form-data" },
        }));
      }
      // Stored permanently on the cover item and reused later by the PDF
      // export — must stay full resolution, unlike normal on-screen photo
      // display which defaults to the thumbnail.
      const imageUrl = coverAssetUrl(data.storage_path, "original");
      // Its pixel size and lightness, for the print warnings (printQuality).
      const quality = { photo_width: data.photo_width ?? null, photo_height: data.photo_height ?? null, brightness: data.brightness ?? null };
      if (replaceItemId) {
        // Becomes a photo (even in place of a template's logo): edited like
        // the photos inside the album, starting fresh in its frame.
        const fields = { image_url: imageUrl, storage_path: data.storage_path, asset: null, is_photo: true, photo_aspect: null, scale: 1, rotation: 0, focal_x: 0.5, focal_y: 0.5, ...quality };
        updateCoverItem(replaceItemId, fields, side);
        toast.success(i18n.t("coverPanel.toast.imageReplaced"));
        return { id: replaceItemId, type: "image", ...fields };
      } else {
        const newItem = {
          id: cryptoRandom(),
          type: "image",
          is_photo: true,
          ...NEW_ITEM_BOX.image,
          image_url: imageUrl,
          storage_path: data.storage_path,
          ...quality,
        };
        setAlbum((prev) => {
          const cover = prev.cover || {};
          return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), newItem] } };
        });
        setCoverSel({ mode: "item", side, itemId: newItem.id });
        toast.success(i18n.t("coverPanel.toast.imageAdded"));
        // The item placed (e.g. to make it a silhouette right away).
        return newItem;
      }
    } catch (err) {
      toast.error(err?.response?.data?.detail || i18n.t("coverPanel.imageUploadFailed"));
    }
    return null;
  };

  // "Silhouette": a cover photo made into its people's shape in one colour
  // (see cover_silhouette on the server). The photo's own fields are kept in
  // item.silhouette.source, to change the colour or go back to the photo.
  const SOURCE_FIELDS = ["image_url", "storage_path", "asset", "is_photo", "photo_aspect", "photo_width", "photo_height", "brightness", "scale", "rotation", "quarter_fit", "focal_x", "focal_y", "frame_rotation", "x", "y", "w", "h"];
  const makeCoverSilhouette = async (item, color, side = coverSel?.side || "front") => {
    if (!item || !albumId) return false;
    const source = item.silhouette?.source || Object.fromEntries(SOURCE_FIELDS.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]));
    if (!source.storage_path) return false;
    try {
      const { data } = await api.post(`/albums/${albumId}/cover-silhouette`, { storage_path: source.storage_path, color });
      const key = side === "back" ? "back_extra_items" : "extra_items";
      setAlbum((prev) => {
        const cover = prev.cover || {};
        const items = (cover[key] || []).map((it) => {
          if (it.id !== item.id) return it;
          const aspect = data.photo_width / data.photo_height;
          // First time: the frame takes the silhouette's shape, inside where
          // the photo was. A new colour keeps the frame as it is now.
          const box = it.silhouette ? {} : fitBoxToAspect({ x: it.x, y: it.y, w: it.w, h: it.h }, aspect, prev.orientation);
          return {
            ...it,
            ...box,
            image_url: coverAssetUrl(data.storage_path, "original"),
            storage_path: data.storage_path,
            asset: "silhouette",
            is_photo: false,
            photo_width: data.photo_width,
            photo_height: data.photo_height,
            photo_aspect: aspect,
            brightness: null,
            scale: 1,
            rotation: 0,
            quarter_fit: false,
            focal_x: 0.5,
            focal_y: 0.5,
            silhouette: { color: data.color, source },
          };
        });
        return { ...prev, cover: { ...cover, [key]: items } };
      });
      return true;
    } catch (err) {
      toast.error(err?.response?.data?.detail || i18n.t("coverPanel.silhouette.failed"));
      return false;
    }
  };

  // Back to the photo as it was before the silhouette.
  const undoCoverSilhouette = (item, side = coverSel?.side || "front") => {
    if (!item?.silhouette?.source) return;
    updateCoverItem(item.id, { ...item.silhouette.source, silhouette: null }, side);
  };

  // A drawing from the bank (COVER_DRAWINGS), centred on the cover.
  const addCoverDrawing = (drawing, side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    const id = cryptoRandom();
    setAlbum((prev) => {
      const cover = prev.cover || {};
      const newItem = { id, type: "image", image_url: drawing.url, asset: `drawing-${drawing.key}`, ...drawingBox(drawing.aspect, pageAspect(prev.orientation)) };
      return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), newItem] } };
    });
    setCoverSel({ mode: "item", side, itemId: id });
    toast.success(i18n.t("coverPanel.toast.drawingAdded"));
  };

  const removeCoverItem = (itemId, side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    setAlbum((prev) => {
      const cover = prev.cover || {};
      return {
        ...prev,
        cover: { ...cover, [key]: (cover[key] || []).filter((it) => it.id !== itemId) },
      };
    });
    setCoverSel(null);
  };

  // A copy of a cover piece, slightly offset, selected.
  const duplicateCoverItem = (itemId, side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    const copyId = cryptoRandom();
    setAlbum((prev) => {
      const cover = prev.cover || {};
      const item = (cover[key] || []).find((it) => it.id === itemId);
      if (!item) return prev;
      const copy = {
        ...JSON.parse(JSON.stringify(item)),
        id: copyId,
        x: Math.min((item.x || 0) + 0.03, Math.max(0, 1 - item.w)),
        y: Math.min((item.y || 0) + 0.03, Math.max(0, 1 - item.h)),
        slot: undefined,
      };
      return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), copy] } };
    });
    setCoverSel({ mode: "item", side, itemId: copyId });
  };

  // One step in front of (or behind) the other cover pieces.
  const reorderCoverItem = (itemId, direction, side = coverSel?.side || "front") => {
    const key = side === "back" ? "back_extra_items" : "extra_items";
    setAlbum((prev) => {
      const cover = prev.cover || {};
      const items = [...(cover[key] || [])];
      const idx = items.findIndex((it) => it.id === itemId);
      if (idx < 0) return prev;
      const newIdx = direction === "forward" ? Math.min(idx + 1, items.length - 1) : Math.max(idx - 1, 0);
      if (newIdx === idx) return prev;
      const [moved] = items.splice(idx, 1);
      items.splice(newIdx, 0, moved);
      return { ...prev, cover: { ...cover, [key]: items } };
    });
  };

  // Deletes the selected cover piece (panel's "Delete" button and the
  // Delete/Backspace key), see deletePatch.
  const clearSpineZone = (mode) => {
    const patch = deletePatch(mode);
    if (!patch) return;
    updateCover(patch);
    setCoverSel(null);
  };

  return { updateCover, updateCoverTitle, updateAlbumTitle, updateCoverItem, duplicateCoverItem, reorderCoverItem, addCoverText, addSpineText, addCoverShape, addCoverImage, addCoverDrawing, makeCoverSilhouette, undoCoverSilhouette, removeCoverItem, clearSpineZone };
}
