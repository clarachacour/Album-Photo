// Curated theme templates shown on the landing page and in the "choose a
// template" step of album creation. Each one seeds a fully editable cover —
// same system as the default template (drag/resize/recolor/retype anything)
// — starting from colors, fonts and decorative elements sampled from the
// reference designs, not a locked-in flat image.
import {
  TRAVEL_SICILY_ICON,
  TRAVEL_MAGIC_ICON,
  TRAVEL_HAWAII_ICON,
  TRAVEL_THAILAND_ICON,
  TRAVEL_PAROS_ICON,
  TRAVEL_MOROCCO_ICON,
  TRAVEL_AUSTRALIA_ICON,
  TRAVEL_BARCELONA_ICON,
  TRAVEL_BEIRUT_ICON,
  TRAVEL_DUBAI_ICON,
  TRAVEL_CAIRO_ICON,
  TRAVEL_CYPRUS_ICON,
  WEDDING_RINGS_ICON,
  BAPTISM_DOVE_ICON,
} from "@/lib/themeAssets";

// Spine logos, files in public/cover-art (see coverAssets.js).
const RINGS_LOGO_URL = "/cover-art/rings-logo-v2.svg";
const HEART_LOGO_URL = "/cover-art/heart-logo-v2.svg";
const MOM_HEART_LOGO_URL = "/cover-art/mom-heart-logo-v2.svg";
const DAD_COMPASS_LOGO_URL = "/cover-art/dad-compass-logo-v2.svg";
const OURYEAR_RINGS_LOGO_URL = "/cover-art/ouryear-rings-logo-v2.svg";

// Spine logos were first shipped as small PNGs (58–103 px), then as the same
// images upscaled (v1 .webp, about 300 px): both blurry once enlarged or
// printed. The ones above are redrawn as vector drawings. Albums keep a copy
// of their template's logo in their cover, so the old copies are swapped
// for the new ones when shown.
const LEGACY_SPINE_LOGOS = [
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGcAAABMCAYAAABwKqkMAABYGUlEQVR42k39e5RdZ3kmiD/ffe999rnU/aqqkqpkCSQQicDqxg", HEART_LOGO_URL],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADoAAAA4CAYAAACsc+sjAAAf+UlEQVR42j276Y4cWZqe+ZzVNt9iZwS3JJNLbrV0t9SNqdbM/B", MOM_HEART_LOGO_URL],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEwAAABLCAYAAADakmGTAAA3jklEQVR42lW8Z49lV5qd+Wxz/PXh00dGpCOTSSZdsYqsYjk5SE", DAD_COMPASS_LOGO_URL],
  ["data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEkAAAA6CAYAAAD8xXSzAAAg5UlEQVR42m2caZMjuXaenwMgFyb3YlX1NiNbEQ7JEf7/f0SydM", OURYEAR_RINGS_LOGO_URL],
  // Redrawn vector heart briefly used for Mom.
  ["data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20100%20100%22%3E%3Cpath%20transform%3D%22rotate(84", MOM_HEART_LOGO_URL],
];

// The upscaled pictures (v1) → their vector drawing.
const REDRAWN_LOGOS = {
  "/cover-art/rings-logo-v1.webp": RINGS_LOGO_URL,
  "/cover-art/heart-logo-v1.webp": HEART_LOGO_URL,
  "/cover-art/mom-heart-logo-v1.webp": MOM_HEART_LOGO_URL,
  "/cover-art/dad-compass-logo-v1.webp": DAD_COMPASS_LOGO_URL,
  "/cover-art/ouryear-rings-logo-v1.webp": OURYEAR_RINGS_LOGO_URL,
};

export function spineLogoSource(src) {
  if (typeof src !== "string") return src;
  if (REDRAWN_LOGOS[src]) return REDRAWN_LOGOS[src];
  const legacy = LEGACY_SPINE_LOGOS.find(([prefix]) => src.startsWith(prefix));
  return legacy ? legacy[1] : src;
}

const BALOO = "'Baloo 2', sans-serif";
const MANROPE = "'Manrope', sans-serif";
const CORMORANT = "'Cormorant Garamond', serif";
const SCRIPT = "'Alex Brush', cursive";
// Baloo's Arabic cut (same look), for subtitles written in Arabic.
const ARABIC = "'Baloo Bhaijaan 2', sans-serif";

function iconItem(imageUrl, assetKey, box = { x: 0.28, y: 0.42, w: 0.44, h: 0.36 }) {
  return { id: "template-icon", type: "image", image_url: imageUrl, asset: assetKey, ...box };
}

let photoGridCounter = 0;
function photoGridItem(index, box) {
  photoGridCounter += 1;
  return { id: `photo-grid-${photoGridCounter}`, type: "image", is_photo: true, image_url: null, ...box };
}

function lineItem(box, color, id = `line-${box.x}-${box.y}`) {
  return { id, type: "shape", shape_type: "rect", fill_color: color, ...box };
}

// A double-line frame, one element (see CoverShape.jsx).
function frameItem(box, color) {
  return { id: "frame", type: "shape", shape_type: "frame", fill_color: color, ...box };
}

function textItem(id, content, opts = {}) {
  return {
    id,
    type: "text",
    content,
    x: opts.x ?? 0.1,
    y: opts.y ?? 0.3,
    w: opts.w ?? 0.8,
    h: opts.h ?? 0.08,
    font: opts.font ?? MANROPE,
    font_weight: opts.font_weight ?? "700",
    font_size: opts.font_size ?? 20,
    color: opts.color,
    font_style: opts.font_style,
    text_align: opts.text_align,
    role: opts.role,
    // A subtitle's size follows the title's (see CoverFrontPage): this
    // shrinks it (0.4–1).
    ...(opts.font_scale != null ? { font_scale: opts.font_scale } : {}),
    // Space between letters, in em (spaced capitals).
    ...(opts.letter_spacing != null ? { letter_spacing: opts.letter_spacing } : {}),
    // Full-height figures (see CoverFrontPage).
    ...(opts.lining_numerals ? { lining_numerals: true } : {}),
  };
}

export const COVER_THEMES = [
  {
    id: "travel",
    label: "Travel",
    // Spine title at the top, as designed, rather than centred (see CoverSpine).
    spineCentred: false,
    templates: [
      {
        // After Clara's mock-up: a cream cover, the title in burgundy
        // capitals with serifs, centred, "Lebanon" under it, and Beirut's
        // triple arched window with its stained glass (drawn as vectors,
        // sharp at any print size).
        id: "travel-beirut",
        name: "Beirut, Lebanon",
        landingImage: "/theme-covers/travel-beirut.webp",
        title: "Beirut",
        cover: {
          bg_color: "#F3EED9",
          accent_color: "#6B1E2A",
          text_color: "#6B1E2A",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_font_size: 66,
          title_text_align: "center",
          title_x: 0.12, title_y: 0.06, title_w: 0.76, title_h: 0.13,
          spine_subtitle: "Lebanon",
          spine_subtitle_color: "#6B1E2A",
          spine_subtitle_font: CORMORANT,
          spine_subtitle_weight: "700",
          spine_title_size: 32,
          spine_title_font: CORMORANT,
          spine_title_weight: "700",
          extra_items: [
            iconItem(TRAVEL_BEIRUT_ICON, "travel_beirut", { x: 0.1, y: 0.36, w: 0.8, h: 0.32 }),
            textItem("subtitle", "LEBANON", { role: "subtitle", x: 0.25, y: 0.195, w: 0.5, h: 0.06, font: CORMORANT, font_weight: "600", font_size: 24, font_scale: 0.7, color: "#6B1E2A", text_align: "center" }),
          ],
        },
      },
      {
        // Dubai's skyline (Museum of the Future, Dubai Frame, Burj
        // Khalifa…), traced as vectors from Clara's mock-up (sharp at any
        // print size); "Dubai" in Arabic under the title.
        id: "travel-dubai",
        name: "Dubai, UAE",
        landingImage: "/theme-covers/travel-dubai.webp",
        title: "Dubai",
        cover: {
          bg_color: "#027C80",
          accent_color: "#0E2A4F",
          text_color: "#FFFFFF",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "دبي",
          spine_subtitle_color: "#0E2A4F",
          spine_subtitle_font: ARABIC,
          spine_subtitle_weight: "700",
          spine_title_size: 32,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_DUBAI_ICON, "travel_dubai", { x: 0.05, y: 0.37, w: 0.9, h: 0.559 }),
            textItem("subtitle", "دبي", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: ARABIC, font_weight: "700", font_size: 34, color: "#0E2A4F", text_align: "right" }),
          ],
        },
      },
      {
        // A Roman colonnade with its arch and mosaic floor (Kourion, near
        // Limassol), traced as vectors from Clara's mock-up (sharp at any
        // print size); "Limassol" in serif capitals under the title.
        id: "travel-cyprus",
        name: "Cyprus, Limassol",
        landingImage: "/theme-covers/travel-cyprus.webp",
        title: "Cyprus",
        cover: {
          bg_color: "#EADFC6",
          accent_color: "#344860",
          text_color: "#344860",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Limassol",
          spine_subtitle_color: "#344860",
          spine_subtitle_font: CORMORANT,
          spine_subtitle_weight: "700",
          spine_title_size: 32,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_CYPRUS_ICON, "travel_cyprus", { x: 0.07, y: 0.35, w: 0.86, h: 0.59 }),
            textItem("subtitle", "LIMASSOL", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: CORMORANT, font_weight: "600", font_size: 28, font_scale: 0.7, color: "#344860", text_align: "right" }),
          ],
        },
      },
      {
        // The Sphinx and the pyramids of Giza, traced as vectors from
        // Clara's picture (sharp at any print size).
        id: "travel-cairo",
        name: "Cairo, Egypt",
        landingImage: "/theme-covers/travel-cairo.webp",
        title: "Cairo",
        cover: {
          bg_color: "#B78242",
          accent_color: "#6E2E12",
          text_color: "#F4E9D3",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Egypt",
          spine_subtitle_color: "#6E2E12",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 32,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_CAIRO_ICON, "travel_cairo", { x: 0.08, y: 0.4, w: 0.84, h: 0.417 }),
            textItem("subtitle", "Egypt", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: BALOO, font_weight: "700", font_size: 28, color: "#6E2E12", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-sicily",
        name: "Sicily, Italy",
        landingImage: "/theme-covers/travel-sicily.webp",
        title: "Sicily",
        cover: {
          bg_color: "#1B8F73",
          accent_color: "#E0C132",
          text_color: "#EAE7CE",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "DOLCE",
          spine_subtitle_color: "#E0C132",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "800",
          spine_title_size: 34,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_SICILY_ICON, "travel_sicily", { x: 0.306, y: 0.435, w: 0.388, h: 0.5 }),
            textItem("subtitle", "Dolce", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.09, font: BALOO, font_weight: "800", font_size: 34, color: "#E0C132", text_align: "right" }),
          ],
        },
      },
      {
        // Was "Honolulu, Hawaii": same cover (the surfer), now Bali — a
        // trip far more of our customers have made. The id stays, for the
        // albums already made from it.
        id: "travel-hawaii",
        name: "Bali, Indonesia",
        landingImage: "/theme-covers/travel-hawaii.webp",
        title: "Bali",
        cover: {
          bg_color: "#D9ACA8",
          accent_color: "#D96A54",
          text_color: "#F3EFEC",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          // Laid out like the other travel covers: the title on the left (a
          // narrower box for the short word Bali: the title fills its box's
          // width), the subtitle under it, against the right edge.
          title_x: 0.05, title_y: 0.04, title_w: 0.62, title_h: 0.18,
          spine_subtitle: "Indonesia",
          spine_subtitle_color: "#D96A54",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 34,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_HAWAII_ICON, "travel_hawaii", { x: 0.16, y: 0.405, w: 0.72, h: 0.5 }),
            textItem("subtitle", "Indonesia", { role: "subtitle", x: 0.39, y: 0.22, w: 0.55, h: 0.09, font: BALOO, font_weight: "700", font_size: 40, color: "#D96A54", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-thailand",
        name: "Thailand, Southeast Asia",
        landingImage: "/theme-covers/travel-thailand.webp",
        title: "Thailand",
        cover: {
          bg_color: "#1B7A50",
          accent_color: "#C2A45E",
          text_color: "#F7F5EF",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Southeast Asia",
          spine_subtitle_color: "#C2A45E",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 30,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_THAILAND_ICON, "travel_thailand", { x: 0.113, y: 0.415, w: 0.774, h: 0.5 }),
            textItem("subtitle", "Southeast Asia", { role: "subtitle", x: 0.34, y: 0.22, w: 0.6, h: 0.07, font: BALOO, font_weight: "700", font_size: 22, color: "#C2A45E", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-paros",
        name: "Paros, Greece",
        landingImage: "/theme-covers/travel-paros.webp",
        title: "Paros",
        cover: {
          bg_color: "#154A8C",
          accent_color: "#7EB6DB",
          text_color: "#F5F8FB",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Greece",
          spine_subtitle_color: "#7EB6DB",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 34,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_PAROS_ICON, "travel_paros", { x: 0.151, y: 0.42, w: 0.698, h: 0.5 }),
            textItem("subtitle", "Greece", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: BALOO, font_weight: "700", font_size: 28, color: "#7EB6DB", text_align: "right" }),
          ],
        },
      },
      {
        // A theme-park trip: a fairytale castle under fireworks, on night
        // blue. No brand name or logo — the customer writes their own title.
        id: "travel-magic",
        name: "Magic, Paris",
        landingImage: "/theme-covers/travel-magic.webp",
        title: "Magic",
        cover: {
          bg_color: "#142347",
          accent_color: "#E9C46A",
          text_color: "#F6DDE4",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Paris",
          spine_subtitle_color: "#E9C46A",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 34,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_MAGIC_ICON, "travel_magic", { x: 0.131, y: 0.37, w: 0.738, h: 0.63 }),
            textItem("subtitle", "Paris", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: BALOO, font_weight: "700", font_size: 28, color: "#E9C46A", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-morocco",
        name: "Morocco, Africa",
        landingImage: "/theme-covers/travel-morocco.webp",
        title: "Morocco",
        cover: {
          bg_color: "#DCB987",
          accent_color: "#BE6B4D",
          text_color: "#FBF7F1",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Africa",
          spine_subtitle_color: "#BE6B4D",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 32,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_MOROCCO_ICON, "travel_morocco", { x: 0.11, y: 0.403, w: 0.78, h: 0.444 }),
            textItem("subtitle", "Africa", { role: "subtitle", x: 0.44, y: 0.22, w: 0.5, h: 0.08, font: BALOO, font_weight: "700", font_size: 26, color: "#BE6B4D", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-australia",
        name: "Australia, Oceania",
        landingImage: "/theme-covers/travel-australia.webp",
        title: "Australia",
        cover: {
          bg_color: "#166F8C",
          accent_color: "#F8625C",
          text_color: "#F3EBDD",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Adventure",
          spine_subtitle_color: "#F3EBDD",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_color: "#F8625C",
          spine_title_size: 30,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_AUSTRALIA_ICON, "travel_australia", { x: 0.11, y: 0.505, w: 0.78, h: 0.369 }),
            textItem("subtitle", "Adventure", { role: "subtitle", x: 0.29, y: 0.22, w: 0.65, h: 0.08, font: BALOO, font_weight: "700", font_size: 24, color: "#F3EBDD", text_align: "right" }),
          ],
        },
      },
      {
        id: "travel-barcelona",
        name: "Barcelona, Catalonia",
        landingImage: "/theme-covers/travel-barcelona.webp",
        title: "Barcelona",
        cover: {
          bg_color: "#B0C385",
          accent_color: "#D9764A",
          text_color: "#F5F3EA",
          title_font: BALOO,
          title_font_weight: "800",
          title_font_size: 66,
          title_x: 0.05, title_y: 0.04, title_w: 0.89, title_h: 0.18,
          spine_subtitle: "Catalonia",
          spine_subtitle_color: "#D9764A",
          spine_subtitle_font: BALOO,
          spine_subtitle_weight: "700",
          spine_title_size: 30,
          spine_title_font: BALOO,
          extra_items: [
            iconItem(TRAVEL_BARCELONA_ICON, "travel_barcelona", { x: 0.201, y: 0.44, w: 0.599, h: 0.5 }),
            textItem("subtitle", "Catalonia", { role: "subtitle", x: 0.34, y: 0.22, w: 0.6, h: 0.07, font: BALOO, font_weight: "700", font_size: 26, color: "#D9764A", text_align: "right" }),
          ],
        },
      },
    ],
  },
  {
    id: "couple",
    label: "Couple",
    templates: [
      {
        // Ivory and gold: a double gold frame, intertwined rings, the
        // couple's names in script, the date and the place in spaced
        // capitals.
        id: "couple-wedding-ivory",
        name: "Our Wedding",
        landingImage: "/theme-covers/couple-wedding-ivory.webp",
        title: "Maya & Karim",
        cover: {
          bg_color: "#F6F1E7",
          accent_color: "#B08D57",
          text_color: "#5A4A33",
          title_font: SCRIPT,
          title_font_weight: "400",
          title_single_line: true,
          title_uppercase: false,
          title_text_align: "center",
          title_font_size: 40,
          title_fit_height: true,
          title_x: 0.1, title_y: 0.48, title_w: 0.8, title_h: 0.115,
          spine_title_font: CORMORANT,
          spine_title_size: 24,
          spine_title_weight: "600",
          spine_logo_image: WEDDING_RINGS_ICON,
          spine_logo_x: 0.1, spine_logo_y: 0.86, spine_logo_w: 0.8, spine_logo_h: 0.08,
          extra_items: [
            frameItem({ x: 0.053, y: 0.038, w: 0.894, h: 0.924 }, "#B08D57"),
            textItem("occasion", "OUR WEDDING", { x: 0.1, y: 0.14, w: 0.8, h: 0.05, font: CORMORANT, font_weight: "600", font_size: 21, letter_spacing: 0.42, color: "#B08D57", text_align: "center" }),
            iconItem(WEDDING_RINGS_ICON, "wedding_rings", { x: 0.31, y: 0.25, w: 0.38, h: 0.175 }),
            textItem("date", "12 · 09 · 2026", { x: 0.1, y: 0.655, w: 0.8, h: 0.045, font: CORMORANT, font_weight: "500", font_size: 18.5, letter_spacing: 0.35, color: "#8A7350", text_align: "center" }),
            textItem("place", "BEIRUT", { x: 0.1, y: 0.79, w: 0.8, h: 0.045, font: CORMORANT, font_weight: "500", font_size: 17, letter_spacing: 0.3, color: "#B08D57", text_align: "center" }),
          ],
        },
      },
      {
        id: "couple-notre-rencontre",
        name: "Notre Rencontre",
        landingImage: "/theme-covers/couple-notre-rencontre.webp",
        title: "Notre Rencontre",
        cover: {
          bg_color: "#D3C0BA",
          accent_color: "#AD8973",
          text_color: "#AD8973",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_writing_mode: "vertical-rl",
          title_uppercase: true,
          title_font_size: 30,
          title_x: 0.08, title_y: 0.06, title_w: 0.24, title_h: 0.88,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "600",
          extra_items: [
            photoGridItem(0, { x: 0.4, y: 0.08, w: 0.54, h: 0.32 }),
            photoGridItem(1, { x: 0.4, y: 0.42, w: 0.26, h: 0.22 }),
            photoGridItem(2, { x: 0.68, y: 0.42, w: 0.26, h: 0.22 }),
            photoGridItem(3, { x: 0.4, y: 0.66, w: 0.54, h: 0.24 }),
          ],
        },
      },
      {
        id: "couple-notre-histoire",
        name: "Notre Histoire",
        landingImage: "/theme-covers/couple-notre-histoire.webp",
        title: "Notre histoire",
        cover: {
          bg_color: "#F8F6F2",
          accent_color: "#1A1A17",
          text_color: "#1A1A17",
          title_font: CORMORANT,
          title_font_weight: "600",
          title_single_line: true,
          title_text_align: "center",
          title_font_size: 34,
          title_x: 0.15, title_y: 0.06, title_w: 0.7, title_h: 0.14,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "500",
          spine_logo_image: RINGS_LOGO_URL,
          spine_logo_x: 0.05, spine_logo_y: 0.84, spine_logo_w: 0.9, spine_logo_h: 0.12,
          extra_items: [
            photoGridItem(0, { x: 0.14, y: 0.36, w: 0.22, h: 0.42 }),
            photoGridItem(1, { x: 0.38, y: 0.3, w: 0.24, h: 0.5 }),
            photoGridItem(2, { x: 0.64, y: 0.36, w: 0.22, h: 0.42 }),
          ],
        },
      },
      {
        id: "couple-forever-journey",
        name: "Our Forever Journey",
        landingImage: "/theme-covers/couple-forever-journey.webp",
        title: "Our Forever Journey",
        cover: {
          bg_color: "#F5F5F3",
          accent_color: "#1A1A17",
          text_color: "#1A1A17",
          title_font: SCRIPT,
          title_font_weight: "400",
          title_single_line: true,
          title_uppercase: false,
          title_font_size: 40,
          title_x: 0.2, title_y: 0.08, title_w: 0.6, title_h: 0.1,
          spine_title_font: CORMORANT,
          spine_title_size: 24,
          spine_title_weight: "500",
          spine_title_y: 0.26,
          spine_caption: "CAMILLE & THOMAS\n15 MAY 2025",
          spine_caption_font: CORMORANT,
          spine_caption_size: 9,
          spine_caption_weight: "500",
          spine_caption_y: 0.75,
          extra_items: [
            // Asymmetric bracket around the photo, matching the reference:
            // the left line runs from the photo's top down to near the
            // page bottom; the right line runs from near the page top down
            // to the photo's bottom.
            lineItem({ x: 0.13, y: 0.28, w: 0.004, h: 0.64 }, "#1A1A17"),
            lineItem({ x: 0.85, y: 0.06, w: 0.004, h: 0.56 }, "#1A1A17"),
            photoGridItem(0, { x: 0.32, y: 0.28, w: 0.36, h: 0.34 }),
            textItem("date", "15 MAY 2025 - CAMILLE & THOMAS", { x: 0.13, y: 0.66, w: 0.74, h: 0.06, font: MANROPE, font_weight: "500", font_size: 13, color: "#1A1A17", text_align: "center" }),
          ],
        },
      },
    ],
  },
  {
    id: "family",
    label: "Family",
    // Format already chosen on the Format step for these templates (still changeable there).
    format: { size: "A5", orientation: "portrait" },
    templates: [
      {
        // Pale blue, a dove with an olive branch drawn in a fine line, the
        // child's first name large in script.
        id: "family-baptism-dove",
        name: "Baptism · The dove",
        landingImage: "/theme-covers/family-baptism-dove.webp",
        title: "Elie",
        cover: {
          bg_color: "#DCE6EF",
          accent_color: "#3E5C7A",
          text_color: "#2E4A66",
          title_font: SCRIPT,
          title_font_weight: "400",
          title_single_line: true,
          title_uppercase: false,
          title_text_align: "center",
          title_font_size: 60,
          title_fit_height: true,
          title_x: 0.15, title_y: 0.515, title_w: 0.7, title_h: 0.2,
          spine_title_font: CORMORANT,
          spine_title_size: 24,
          spine_title_weight: "600",
          spine_logo_image: BAPTISM_DOVE_ICON,
          spine_logo_x: 0.1, spine_logo_y: 0.86, spine_logo_w: 0.8, spine_logo_h: 0.08,
          extra_items: [
            iconItem(BAPTISM_DOVE_ICON, "baptism_dove", { x: 0.283, y: 0.13, w: 0.433, h: 0.26 }),
            textItem("occasion", "MY BAPTISM", { x: 0.1, y: 0.465, w: 0.8, h: 0.05, font: CORMORANT, font_weight: "600", font_size: 20, letter_spacing: 0.42, color: "#3E5C7A", text_align: "center" }),
            textItem("date", "14 JUNE 2026", { x: 0.1, y: 0.76, w: 0.8, h: 0.045, font: CORMORANT, font_weight: "500", font_size: 17, letter_spacing: 0.32, color: "#3E5C7A", text_align: "center" }),
          ],
        },
      },
      {
        id: "family-plain",
        name: "family.",
        landingImage: "/theme-covers/family-plain.webp",
        title: "family.",
        cover: {
          bg_color: "#CEBAB4",
          accent_color: "#8A4A2B",
          text_color: "#8A4A2B",
          title_font: CORMORANT,
          title_font_weight: "800",
          title_uppercase: false,
          title_writing_mode: "vertical-rl",
          title_font_size: 90,
          title_x: 0.68, title_y: 0.46, title_w: 0.25, title_h: 0.5,
          spine_title_font: CORMORANT,
          spine_title_size: 24,
          spine_title_weight: "700",
          spine_title_y: 0.28,
          spine_title_text: "FAMILY",
          spine_title_color: "#846B59",
          spine_logo_image: HEART_LOGO_URL,
          spine_logo_lines: true,
          spine_logo_x: 0.06, spine_logo_y: 0.46, spine_logo_w: 0.88, spine_logo_h: 0.16,
          spine_caption: "MEMORIES",
          spine_caption_font: CORMORANT,
          spine_caption_size: 22,
          spine_caption_weight: "600",
          spine_caption_color: "#846B59",
          spine_caption_y: 0.64,
          extra_items: [],
        },
      },
      {
        id: "family-mom",
        name: "Mom",
        landingImage: "/theme-covers/family-mom.webp",
        title: "Mom",
        cover: {
          bg_color: "#B24862",
          accent_color: "#EFE6DD",
          text_color: "#EFE6DD",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_uppercase: false,
          title_font_size: 40,
          title_x: 0.1, title_y: 0.33, title_w: 0.3, title_h: 0.14,
          title_fit_height: true,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "600",
          spine_title_y: 0.18,
          spine_logo_image: MOM_HEART_LOGO_URL,
          spine_logo_lines: true,
          spine_logo_x: 0.06, spine_logo_y: 0.36, spine_logo_w: 0.88, spine_logo_h: 0.16,
          spine_caption: "MEMORIES",
          spine_caption_font: CORMORANT,
          spine_caption_size: 22,
          spine_caption_weight: "600",
          spine_caption_y: 0.52,
          extra_items: [
            textItem("definition", "Mom | noun", { x: 0.1, y: 0.5, w: 0.7, h: 0.06, font: CORMORANT, font_style: "italic", font_weight: "500", font_size: 16, color: "#EFE6DD" }),
            lineItem({ x: 0.1, y: 0.565, w: 0.55, h: 0.003 }, "#EFE6DD"),
            textItem("description", "The person who holds your hand, guides your heart, and fills your life with an unconditional love that shapes who you are.", { x: 0.1, y: 0.58, w: 0.75, h: 0.16, font: MANROPE, font_weight: "400", font_size: 12, color: "#EFE6DD" }),
            textItem("brand", "MEMORIES", { x: 0.35, y: 0.88, w: 0.3, h: 0.05, font: MANROPE, font_weight: "700", font_size: 11, color: "#EFE6DD", text_align: "center" }),
          ],
        },
      },
      {
        id: "family-dad",
        name: "Dad",
        landingImage: "/theme-covers/family-dad.webp",
        title: "Dad",
        cover: {
          bg_color: "#26354B",
          accent_color: "#D9C6A3",
          text_color: "#D9C6A3",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_uppercase: false,
          title_font_size: 40,
          title_x: 0.1, title_y: 0.33, title_w: 0.3, title_h: 0.14,
          title_fit_height: true,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "600",
          spine_title_y: 0.18,
          spine_logo_image: DAD_COMPASS_LOGO_URL,
          spine_logo_lines: true,
          spine_logo_x: 0.06, spine_logo_y: 0.36, spine_logo_w: 0.88, spine_logo_h: 0.16,
          spine_caption: "MEMORIES",
          spine_caption_font: CORMORANT,
          spine_caption_size: 22,
          spine_caption_weight: "600",
          spine_caption_y: 0.52,
          extra_items: [
            textItem("definition", "Dad | noun", { x: 0.1, y: 0.5, w: 0.7, h: 0.06, font: CORMORANT, font_style: "italic", font_weight: "500", font_size: 16, color: "#D9C6A3" }),
            lineItem({ x: 0.1, y: 0.565, w: 0.55, h: 0.003 }, "#D9C6A3"),
            textItem("description", "The person who holds your hand, guides your heart, and fills your life with strength, wisdom, and an unwavering presence.", { x: 0.1, y: 0.58, w: 0.75, h: 0.16, font: MANROPE, font_weight: "400", font_size: 12, color: "#D9C6A3" }),
            textItem("brand", "MEMORIES", { x: 0.35, y: 0.88, w: 0.3, h: 0.05, font: MANROPE, font_weight: "700", font_size: 11, color: "#D9C6A3", text_align: "center" }),
          ],
        },
      },
    ],
  },
  {
    id: "celebrations",
    label: "Celebrations",
    templates: [
      {
        // The year's album, sober: a photo, the year very large, "CHAPTER"
        // in spaced capitals under it.
        id: "year-2026-chapter",
        name: "2026 Chapter",
        landingImage: "/theme-covers/year-2026-chapter.webp",
        title: "2026",
        cover: {
          bg_color: "#F3ECE1",
          accent_color: "#B9472F",
          text_color: "#2B2A26",
          title_font: CORMORANT,
          title_font_weight: "300",
          title_single_line: true,
          title_uppercase: false,
          title_text_align: "center",
          title_font_size: 96,
          title_fit_height: true,
          title_x: 0.08, title_y: 0.61, title_w: 0.84, title_h: 0.2,
          spine_title_font: CORMORANT,
          spine_title_size: 26,
          spine_title_weight: "500",
          spine_title_y: 0.3,
          spine_caption: "CHAPTER",
          spine_caption_font: CORMORANT,
          spine_caption_size: 12,
          spine_caption_weight: "600",
          spine_caption_y: 0.62,
          extra_items: [
            textItem("eyebrow", "OUR YEAR IN PICTURES", { x: 0.1, y: 0.12, w: 0.8, h: 0.035, font: MANROPE, font_weight: "500", font_size: 11, letter_spacing: 0.42, color: "#2B2A26", text_align: "center" }),
            photoGridItem(0, { x: 0.161, y: 0.198, w: 0.678, h: 0.4 }),
            textItem("chapter", "CHAPTER", { x: 0.1, y: 0.815, w: 0.8, h: 0.045, font: CORMORANT, font_weight: "600", font_size: 17, letter_spacing: 0.5, color: "#2B2A26", text_align: "center" }),
          ],
        },
      },
      {
        // The year's album, warm: the photo in a Lebanese arch (the
        // windows of Beirut), the year under it, a short line, the names.
        id: "year-2026-arch",
        name: "2026 Arch",
        landingImage: "/theme-covers/year-2026-arch.webp",
        title: "2026",
        cover: {
          bg_color: "#C8644C",
          accent_color: "#F6ECE0",
          text_color: "#F6ECE0",
          title_font: CORMORANT,
          title_font_weight: "500",
          title_single_line: true,
          title_uppercase: false,
          title_text_align: "center",
          title_font_size: 80,
          title_fit_height: true,
          title_x: 0.12, title_y: 0.655, title_w: 0.76, title_h: 0.19,
          spine_title_font: CORMORANT,
          spine_title_size: 26,
          spine_title_weight: "500",
          spine_title_y: 0.3,
          spine_caption: "OUR YEAR",
          spine_caption_font: CORMORANT,
          spine_caption_size: 12,
          spine_caption_weight: "600",
          spine_caption_y: 0.62,
          extra_items: [
            { ...photoGridItem(0, { x: 0.203, y: 0.096, w: 0.593, h: 0.54 }), photo_shape: "arch" },
            lineItem({ x: 0.424, y: 0.873, w: 0.153, h: 0.0025 }, "#F0D9C8", "line"),
            textItem("names", "OUR YEAR", { x: 0.1, y: 0.895, w: 0.8, h: 0.035, font: MANROPE, font_weight: "500", font_size: 11, letter_spacing: 0.4, color: "#F6ECE0", text_align: "center" }),
          ],
        },
      },
      {
        // The year's album, graphic: "20" and "26" very large, offset on
        // two lines, "in a book" in italics. No photo.
        id: "year-2026-numbers",
        name: "2026 Big Numbers",
        landingImage: "/theme-covers/year-2026-numbers.webp",
        // "20" over "26": drawn for a portrait cover (in landscape the
        // numbers are small and pushed left) — no landscape offered.
        portrait_only: true,
        title: "in a book",
        cover: {
          bg_color: "#263A4F",
          accent_color: "#EFE6D6",
          text_color: "#EFE6D6",
          title_font: CORMORANT,
          title_font_weight: "400",
          title_font_style: "italic",
          title_single_line: true,
          title_uppercase: false,
          title_text_align: "left",
          title_font_size: 30,
          title_fit_height: true,
          title_x: 0.09, title_y: 0.84, title_w: 0.5, title_h: 0.075,
          spine_title_text: "2026",
          spine_title_font: CORMORANT,
          spine_title_size: 26,
          spine_title_weight: "500",
          spine_title_y: 0.3,
          spine_caption: "IN A BOOK",
          spine_caption_font: CORMORANT,
          spine_caption_size: 12,
          spine_caption_weight: "600",
          spine_caption_y: 0.62,
          extra_items: [
            textItem("year-start", "20", { x: 0.06, y: 0.0, w: 0.8, h: 0.5, font: CORMORANT, font_weight: "400", font_size: 262, color: "#EFE6D6" }),
            textItem("year-end", "26", { x: 0.28, y: 0.3, w: 0.7, h: 0.5, font: CORMORANT, font_weight: "400", font_size: 262, color: "#EFE6D6" }),
          ],
        },
      },
      {
        id: "celebrations-best-friends",
        name: "Best Friends",
        landingImage: "/theme-covers/celebrations-best-friends.webp",
        title: "Best friends",
        cover: {
          bg_color: "#3C5065",
          accent_color: "#E8E3D8",
          text_color: "#E8E3D8",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_uppercase: false,
          title_single_line: true,
          title_font_size: 40,
          title_x: 0.1, title_y: 0.33, title_w: 0.55, title_h: 0.14,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "600",
          spine_title_text: "BEST FRIENDS",
          spine_title_y: 0.25,
          spine_title_caption_divider: true,
          spine_caption: "MEMORIES",
          spine_caption_font: CORMORANT,
          spine_caption_size: 22,
          spine_caption_weight: "600",
          spine_caption_y: 0.47,
          extra_items: [
            textItem("definition", "Best friends | noun", { x: 0.1, y: 0.5, w: 0.75, h: 0.06, font: CORMORANT, font_style: "italic", font_weight: "500", font_size: 16, color: "#E8E3D8" }),
            lineItem({ x: 0.1, y: 0.565, w: 0.55, h: 0.003 }, "#E8E3D8"),
            textItem("description", "The person who turns everyday moments into memories, the one who fills the pages of your life with laughter, tears, and stories you'll always treasure.", { x: 0.1, y: 0.58, w: 0.78, h: 0.18, font: CORMORANT, font_weight: "400", font_size: 14, color: "#E8E3D8" }),
            textItem("brand", "MEMORIES", { x: 0.35, y: 0.9, w: 0.3, h: 0.05, font: MANROPE, font_weight: "700", font_size: 11, color: "#E8E3D8", text_align: "center" }),
          ],
        },
        placeholder: true, // more Celebrations templates coming later
      },
      {
        id: "celebrations-our-year",
        name: "Our Year",
        landingImage: "/theme-covers/celebrations-our-year.webp",
        title: "Our Year",
        cover: {
          bg_color: "#E6DBD7",
          accent_color: "#8A5C2F",
          text_color: "#8A5C2F",
          title_font: CORMORANT,
          title_font_weight: "700",
          title_writing_mode: "vertical-rl",
          title_uppercase: true,
          title_font_size: 34,
          title_x: 0.08, title_y: 0.1, title_w: 0.24, title_h: 0.8,
          spine_title_font: CORMORANT,
          spine_title_size: 28,
          spine_title_weight: "600",
          spine_title_y: 0.32,
          spine_logo_image: OURYEAR_RINGS_LOGO_URL,
          spine_logo_x: 0.12, spine_logo_y: 0.86, spine_logo_w: 0.76, spine_logo_h: 0.1,
          extra_items: [
            photoGridItem(0, { x: 0.4, y: 0.08, w: 0.28, h: 0.24 }),
            photoGridItem(1, { x: 0.7, y: 0.08, w: 0.24, h: 0.24 }),
            photoGridItem(2, { x: 0.4, y: 0.34, w: 0.24, h: 0.24 }),
            photoGridItem(3, { x: 0.66, y: 0.34, w: 0.28, h: 0.24 }),
            photoGridItem(4, { x: 0.4, y: 0.6, w: 0.54, h: 0.26 }),
          ],
        },
      },
    ],
  },
];

/** The format ({size, orientation}) a template's theme starts albums in, or null. */
export function templateFormat(templateId) {
  const theme = COVER_THEMES.find((th) => th.templates.some((t) => t.id === templateId));
  return theme?.format || null;
}

/** Whether a template's spine elements are shown centred in its height. */
export function spineCentred(templateId) {
  const theme = COVER_THEMES.find((th) => th.templates.some((t) => t.id === templateId));
  return theme?.spineCentred ?? true;
}

export function findTemplate(templateId) {
  for (const theme of COVER_THEMES) {
    const found = theme.templates.find((t) => t.id === templateId);
    if (found) return found;
  }
  return null;
}
