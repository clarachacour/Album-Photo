import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { MIN_CROP } from "@/lib/photoFit";

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const HANDLE_POS = {
  nw: { left: 0, top: 0 },
  n: { left: "50%", top: 0 },
  ne: { left: "100%", top: 0 },
  e: { left: "100%", top: "50%" },
  se: { left: "100%", top: "100%" },
  s: { left: "50%", top: "100%" },
  sw: { left: 0, top: "100%" },
  w: { left: 0, top: "50%" },
};
const CURSOR = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize" };

/** The region after dragging `mode` (a handle, or "move") by dx, dy (shares
 * of the photo), kept inside the photo and at least MIN_CROP a side. */
export function dragRegion(start, mode, dx, dy) {
  let { x0, y0, x1, y1 } = start;
  if (mode === "move") {
    const w = x1 - x0;
    const h = y1 - y0;
    x0 = Math.min(Math.max(x0 + dx, 0), 1 - w);
    y0 = Math.min(Math.max(y0 + dy, 0), 1 - h);
    return { x0, y0, x1: x0 + w, y1: y0 + h };
  }
  if (mode.includes("w")) x0 = Math.min(Math.max(0, x0 + dx), x1 - MIN_CROP);
  if (mode.includes("e")) x1 = Math.max(Math.min(1, x1 + dx), x0 + MIN_CROP);
  if (mode.includes("n")) y0 = Math.min(Math.max(0, y0 + dy), y1 - MIN_CROP);
  if (mode.includes("s")) y1 = Math.max(Math.min(1, y1 + dy), y0 + MIN_CROP);
  return { x0, y0, x1, y1 };
}

/**
 * "Crop": the whole photo, with the part kept in a frame that's moved or
 * resized from its edges and corners (the rest darkened). OK makes the
 * photo's frame show just that part; nothing of the photo is lost.
 *
 * aspect: the photo's width ÷ height; rotation/quarterFit: as on the page
 * (a photo on its side is shown, and cropped, as it's seen).
 */
export default function CropPhotoModal({ src, aspect, rotation = 0, quarterFit = false, initial, onApply, onClose }) {
  const { t } = useTranslation();
  const side = quarterFit && Math.abs(((((rotation || 0) % 180) + 180) % 180) - 90) < 0.01;
  const shown = side ? 1 / aspect : aspect;
  const [region, setRegion] = useState(initial || { x0: 0, y0: 0, x1: 1, y1: 1 });
  const [size, setSize] = useState(() => fit(shown));
  const drag = useRef(null);

  function fit(a) {
    if (typeof window === "undefined") return { w: 600, h: 400 };
    const maxW = Math.min(window.innerWidth - 32, 900);
    const maxH = window.innerHeight * 0.66;
    return maxW / maxH > a ? { w: maxH * a, h: maxH } : { w: maxW, h: maxW / a };
  }

  useEffect(() => {
    const onResize = () => setSize(fit(shown));
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, [shown, onClose]);

  const start = (mode) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = { mode, sx: e.clientX, sy: e.clientY, region };
    const move = (ev) => {
      const d = drag.current;
      if (!d) return;
      setRegion(dragRegion(d.region, d.mode, (ev.clientX - d.sx) / size.w, (ev.clientY - d.sy) / size.h));
    };
    const up = () => {
      drag.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  // The picture before its turn, placed so that turned it fills the box.
  const imgW = side ? size.h : size.w;
  const imgH = side ? size.w : size.h;

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/85 flex flex-col items-center justify-center p-4 select-none" data-testid="crop-modal" onPointerDown={(e) => e.stopPropagation()}>
      <p className="text-white/80 text-sm mb-3 text-center">{t("cropModal.hint")}</p>
      <div className="relative overflow-hidden" style={{ width: size.w, height: size.h, touchAction: "none" }}>
        <img
          src={src}
          alt=""
          draggable={false}
          className="absolute pointer-events-none"
          style={{
            width: imgW,
            height: imgH,
            maxWidth: "none",
            left: (size.w - imgW) / 2,
            top: (size.h - imgH) / 2,
            transform: rotation && quarterFit ? `rotate(${rotation}deg)` : undefined,
          }}
        />
        <div
          className="absolute border-2 border-white cursor-move"
          style={{
            left: region.x0 * size.w,
            top: region.y0 * size.h,
            width: (region.x1 - region.x0) * size.w,
            height: (region.y1 - region.y0) * size.h,
            boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
          }}
          onPointerDown={start("move")}
          data-testid="crop-rect"
        >
          {/* Thirds, to help place it. */}
          <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: "linear-gradient(to right, transparent 33.2%, rgba(255,255,255,.45) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,.45) 66.6%, transparent 66.8%), linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,.45) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,.45) 66.6%, transparent 66.8%)" }} />
          {HANDLES.map((h) => (
            <div
              key={h}
              onPointerDown={start(h)}
              data-testid={`crop-handle-${h}`}
              className="absolute w-5 h-5 -ml-2.5 -mt-2.5 bg-white border border-black/40 rounded-sm"
              style={{ ...HANDLE_POS[h], cursor: CURSOR[h] }}
            />
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2 justify-center">
        <button type="button" onClick={onClose} className="px-4 py-2 border border-white/50 text-white text-xs font-semibold tracking-widest uppercase hover:border-white" data-testid="crop-cancel">
          {t("cropModal.cancel")}
        </button>
        <button type="button" onClick={() => setRegion({ x0: 0, y0: 0, x1: 1, y1: 1 })} className="px-4 py-2 border border-white/50 text-white text-xs font-semibold tracking-widest uppercase hover:border-white" data-testid="crop-whole">
          {t("cropModal.whole")}
        </button>
        <button type="button" onClick={() => onApply(region)} className="px-5 py-2 bg-white text-black text-xs font-semibold tracking-widest uppercase hover:bg-white/90" data-testid="crop-ok">
          {t("cropModal.ok")}
        </button>
      </div>
    </div>,
    document.body
  );
}
