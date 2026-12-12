import { useState, useLayoutEffect } from "react";
import { measureDomTextWidth } from "@/components/book/textMeasure";

/**
 * How to cut the title's words into lines so it's written as big as its
 * box allows: every way of keeping the words in order (all on one line,
 * one word per line, two then one…) is tried, and the one giving the
 * biggest size wins — on one line in a wide box, stacked in a tall one.
 *
 * widthAt(line): the line's width at fontPx = ref. Returns { lines, size }
 * (size at scale 1). heightCap(lineCount): the biggest size that many
 * lines can have in the box's height (Infinity when not capped).
 */
export function bestTitleLines(words, widthAt, ref, boxWidthPx, heightCap) {
  const n = words.length;
  // Past 8 words (rare on a cover), one word per line as before.
  if (n > 8) {
    const widest = Math.max(1, ...words.map(widthAt));
    return { lines: words, size: Math.min((ref * boxWidthPx) / widest * 0.96, heightCap(n)) };
  }
  let best = null;
  for (let mask = 0; mask < 1 << Math.max(0, n - 1); mask++) {
    const lines = [];
    let cur = [words[0]];
    for (let i = 1; i < n; i++) {
      if (mask & (1 << (i - 1))) {
        lines.push(cur.join(" "));
        cur = [words[i]];
      } else cur.push(words[i]);
    }
    lines.push(cur.join(" "));
    const widest = Math.max(1, ...lines.map(widthAt));
    const size = Math.min((ref * boxWidthPx) / widest * 0.96, heightCap(lines.length));
    // On a tie, fewer lines.
    if (!best || size > best.size + 0.01 || (Math.abs(size - best.size) <= 0.01 && lines.length < best.lines.length)) best = { lines, size };
  }
  return best;
}

/**
 * The title's size once the size slider (scale) is applied: after the
 * box's limits, so a title capped by its box's height can still be made
 * bigger — but never wider than its box (widthCap): the print page cuts
 * the title at its box's sides, so a title the slider had made wider was
 * printed cut ("Dannouse" printed "Danno") while the editor showed it all.
 */
export function scaledTitleSize(size, scale, widthCap) {
  return Math.max(10, Math.min(size * (scale ?? 1), Math.max(size, widthCap)));
}

/**
 * Fits the cover title to its box: measures the widest word with a canvas
 * and scales the font size so it fills the full width of the title box —
 * for every template, regardless of word length. This both shrinks long
 * words (e.g. "AUSTRALIA") so they never bleed past the cover edge, and
 * grows short words (e.g. "SICILY") so they aren't left looking small in
 * an oversized box. The stored title_font_size is only used as the
 * starting point for measurement, not as a ceiling.
 */
export function useFitTitleFontSize({ containerWidth, boxWidthFraction, boxHeightFraction, lineCount, text, storedFontSize, fontFamily, fontWeight, uppercase, writingMode, pageAspect, singleLine, scale, fitHeight }) {
  const [fit, setFit] = useState({ size: storedFontSize || 32, lines: null });
  const setFontSize = (size, lines = null) => setFit({ size, lines });

  useLayoutEffect(() => {
    if (!containerWidth || !text) return;

    if (writingMode) {
      // Vertical title (e.g. "Notre Rencontre"): fit it to the box's real
      // footprint instead of trusting the stored size blindly — the text's
      // rendered *width* becomes its vertical extent once rotated, and the
      // box's own width caps how "thick" it can safely get.
      const compute = () => {
        const REF_PX = 100;
        const lengthPx = boxHeightFraction * containerWidth * pageAspect; // box height -> px (the reading-direction length)
        const thicknessPx = boxWidthFraction * containerWidth; // box width -> px (the cap on stroke thickness)
        const measured = Math.max(
          1,
          measureDomTextWidth(String(text), {
            fontPx: REF_PX,
            fontWeight,
            fontFamily,
            letterSpacing: "-0.025em",
            uppercase,
          })
        );
        const fitted = Math.min(REF_PX * (lengthPx / measured) * 0.92, thicknessPx * 0.92);
        setFontSize(Math.max(8, fitted));
      };
      compute();
      let cancelled = false;
      if (typeof document !== "undefined" && document.fonts && document.fonts.load) {
        const spec = `${fontWeight || 400} 16px ${fontFamily}`;
        Promise.all([document.fonts.load(spec), document.fonts.ready])
          .then(() => {
            if (!cancelled) compute();
          })
          .catch(() => {});
      }
      return () => {
        cancelled = true;
      };
    }

    const compute = () => {
      const boxWidthPx = boxWidthFraction * containerWidth;
      const REF_PX = 100; // fixed reference size for measurement; only the ratio matters

      const measure = (w) =>
        measureDomTextWidth(w, {
          fontPx: REF_PX,
          fontWeight,
          fontFamily,
          letterSpacing: "-0.025em", // matches the title's `tracking-tight` class
          uppercase,
        });
      // The box's height caps the size once there are several lines (or a
      // single word when the template has text right under the title,
      // fitHeight): a single word otherwise fills the width only — the
      // stored title_h was sized for the old, smaller static font and is
      // often too short for a true full-width fit.
      const words = String(text).split(" ").filter(Boolean);
      const heightCap = (lines) => {
        if (!boxHeightFraction || !(lines > 1 || fitHeight || words.length > 1)) return Infinity;
        const boxHeightPx = boxHeightFraction * containerWidth * pageAspect; // height = width * (page height / page width)
        // A one-line title in capitals has no letters going down below the
        // line, and its capitals are only ~3/4 of the font size: in
        // landscape (where this cap applies to the travel covers) it can be
        // set larger and still fill, not overflow, its box.
        const capitalsOnly = lines === 1 && uppercase && pageAspect < 1;
        return (boxHeightPx / lines) * (capitalsOnly ? 1.18 : 0.92);
      };
      // Titles set on one line by their template stay on one line;
      // otherwise the words are cut into the lines that write the title
      // the biggest (see bestTitleLines).
      const best = singleLine
        ? { lines: [String(text)], size: Math.min((REF_PX * boxWidthPx) / Math.max(1, measure(String(text))) * 0.96, fitHeight ? heightCap(1) : Infinity) }
        : bestTitleLines(words.length ? words : [String(text)], measure, REF_PX, boxWidthPx, heightCap);
      // The widest the title can be set in its box's width (its lines as
      // chosen): the size slider can't go past it.
      const widthCap = (REF_PX * boxWidthPx) / Math.max(1, ...best.lines.map(measure)) * 0.96;
      setFontSize(scaledTitleSize(best.size, scale, widthCap), best.lines);
    };

    // Measure immediately for a fast first paint...
    compute();

    // ...then re-measure once the real @font-face is confirmed loaded. Since
    // this now measures a real DOM element with the same font-family, this
    // re-run is what corrects an initial fallback-font measurement — no
    // manual per-property math needed for whichever font is actually active.
    let cancelled = false;
    if (typeof document !== "undefined" && document.fonts && document.fonts.load) {
      const spec = `${fontWeight || 400} 16px ${fontFamily}`;
      Promise.all([document.fonts.load(spec), document.fonts.ready])
        .then(() => {
          if (!cancelled) compute();
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [containerWidth, boxWidthFraction, boxHeightFraction, lineCount, text, storedFontSize, fontFamily, fontWeight, uppercase, writingMode, pageAspect, singleLine, scale, fitHeight]);

  // size in px; lines: the title cut into lines (null for a vertical title).
  return fit;
}
