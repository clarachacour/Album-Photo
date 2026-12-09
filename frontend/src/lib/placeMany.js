// Several photos chosen in "All your photos", put on one page at once: the
// page is laid out again with the photos it already has followed by the
// new ones, on the template (for its orientation) whose frames suit their
// shapes best — up to the 4 photos of the largest templates. Photos that
// don't fit stay chosen, for another page.
import { layoutTemplates } from "@/lib/layoutPatterns";
import { fitItemToPhoto, pageAspect, photoAspectOf, placeInSlot } from "@/lib/photoFit";
import { cryptoRandom } from "@/lib/cryptoRandom";

export const MAX_PHOTOS_PER_PAGE = 4;

// Each photo, in order, to the free slot whose shape suits it best.
function assign(slots, aspects, orientation) {
  const pa = pageAspect(orientation);
  const free = slots.map((s, i) => i);
  const order = [];
  let cost = 0;
  for (const a of aspects) {
    let best = null;
    for (const i of free) {
      const c = Math.abs(Math.log(((slots[i].w / slots[i].h) * pa) / (a || 1)));
      if (best === null || c < best.c - 1e-9) best = { i, c };
    }
    free.splice(free.indexOf(best.i), 1);
    order.push(best.i);
    cost += best.c;
  }
  return { order, cost };
}

/**
 * page: the album page; photos: the photo records chosen, in order; all:
 * the album's photos (to read each one's shape). Returns { page, placed }:
 * the new page and how many of `photos` went on it (0: the page is full).
 */
export function placePhotosOnPage(page, photos, all, orientation) {
  const items = page.items || [];
  const kept = items.filter((it) => it.type === "photo" && it.photo_id);
  const others = items.filter((it) => it.type !== "photo");
  const room = MAX_PHOTOS_PER_PAGE - kept.length;
  const adding = photos.slice(0, Math.max(0, room));
  if (!adding.length) return { page, placed: 0 };
  const photoOf = (id) => (all || []).find((p) => p.id === id);
  const fresh = adding.map((p) => ({
    id: cryptoRandom(),
    type: "photo",
    photo_id: p.id,
    focal_x: p.ai_focal_x ?? 0.5,
    focal_y: p.ai_focal_y ?? 0.5,
    scale: 1,
    rotation: 0,
  }));
  const frames = [...kept, ...fresh];
  const aspects = frames.map((it) => photoAspectOf(photoOf(it.photo_id)) || it.photo_aspect || 1);
  let best = null;
  for (const [name, template] of Object.entries(layoutTemplates(orientation))) {
    if (template.slots.length !== frames.length) continue;
    const a = assign(template.slots, aspects, orientation);
    if (!best || a.cost < best.cost - 1e-9) best = { name, slots: template.slots, ...a };
  }
  if (!best) return { page, placed: 0 };
  const placedItems = frames.map((it, k) => {
    const slot = best.slots[best.order[k]];
    const photo = photoOf(it.photo_id);
    return kept.includes(it) ? { ...it, ...placeInSlot(it, slot, photo, orientation) } : { ...it, ...fitItemToPhoto({ ...slot, slot }, photo, orientation) };
  });
  return { page: { ...page, layout: best.name, items: [...placedItems, ...others] }, placed: adding.length };
}
