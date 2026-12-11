import { DEFAULT_COVER, defaultLogoItem } from "@/lib/coverTemplates";
import { cryptoRandom } from "@/lib/cryptoRandom";

/** A new cover made from a template, exactly as the template has it (or
 * the plain default cover without one): at an album's creation, and when
 * a template is chosen again in the editor. */
export function coverFromTemplate(chosenTemplate) {
  const tplCover = chosenTemplate?.cover || {};
  return {
    bg_color: DEFAULT_COVER.bg_color,
    accent_color: DEFAULT_COVER.accent_color,
    text_color: DEFAULT_COVER.text_color,
    title_font: DEFAULT_COVER.title_font,
    title_font_weight: DEFAULT_COVER.title_font_weight,
    // Spread every field the template sets (colors, title size/position, spine
    // subtitle, or anything added later) — nothing gets silently dropped just
    // because this function wasn't updated to know about a new field name.
    ...tplCover,
    // template_item_id: lets "Reset position" find the element's place in
    // the template (see lib/coverDefaults.js).
    extra_items: tplCover.extra_items ? tplCover.extra_items.map((it) => ({ ...it, id: cryptoRandom(), template_item_id: it.id })) : [defaultLogoItem()],
    // No default back_extra_items — CoverBackPage already shows
    // album.country automatically (and gracefully renders nothing if it's
    // never been set) whenever there are no back_extra_items at all. A
    // pre-added-but-empty "country" text item here used to block that
    // automatic display without ever showing anything itself, and looked
    // like a mystery empty box to select and delete before this display
    // was even reachable.
    back_extra_items: tplCover.back_extra_items ? tplCover.back_extra_items.map((it) => ({ ...it, id: cryptoRandom(), template_item_id: it.id })) : [],
  };
}
