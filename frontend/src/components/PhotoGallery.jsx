import React from "react";
import { useTranslation } from "react-i18next";
import { photoImageUrl } from "@/lib/api";
import { Check, TriangleAlert } from "lucide-react";
import { isTooDark } from "@/lib/printQuality";
import { usePhotoHoverPreview } from "@/components/PhotoHoverPreview";

/**
 * Shows every photo uploaded to the album — including the ones the AI didn't
 * pick for the layout — so the user can place a missing one onto a page.
 * Two ways to do that: drag it (works fine when the book is close by), or
 * click it to "arm" it, then click any frame or empty spot on any page in
 * the book to drop it there — no dragging needed, so it's never blocked by
 * the book being out of reach while scrolling.
 */
// picked: photos chosen one by one for new pages (in that order), or null
// when not choosing; onTogglePick(photoId) adds or removes one.
export default function PhotoGallery({ photos, placedPhotoIds, selectedPhotoId, onSelectPhoto, picked = null, onTogglePick }) {
  const { t } = useTranslation();
  const preview = usePhotoHoverPreview();
  const visible = (photos || []).filter((p) => !p.is_deleted);
  if (visible.length === 0) return null;

  return (
    <div>
      {!picked && selectedPhotoId && (
        <p className="text-xs text-[color:var(--coral)] text-center mb-2 uppercase tracking-widest font-semibold">
          {t("photoGallery.clickToPlace")}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 justify-center" data-testid="photo-gallery">
        {visible.map((p) => {
          const placed = placedPhotoIds.has(p.id);
          const pickNumber = picked ? picked.indexOf(p.id) + 1 : 0;
          const isSelected = picked ? pickNumber > 0 : selectedPhotoId === p.id;
          const dark = isTooDark(p);
          return (
            <div
              key={p.id}
              draggable={!picked}
              {...preview.bind(p.id)}
              {...preview.bindLongPress(p.id)}
              onDragStart={(e) => {
                preview.hide();
                e.dataTransfer.setData("text/photo-id", p.id);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                if (preview.wasLongPress()) return;
                if (picked) onTogglePick && onTogglePick(p.id);
                else onSelectPhoto && onSelectPhoto(isSelected ? null : p.id);
              }}
              data-testid={`gallery-photo-${p.id}`}
              title={[picked ? t(isSelected ? "photoGallery.pickRemove" : "photoGallery.pickAdd") : isSelected ? t("photoGallery.clickToCancel") : t("photoGallery.dragOrClick"), dark && t("albumEditor.tooDark")].filter(Boolean).join("\n")}
              className={`relative w-16 h-16 md:w-20 md:h-20 bg-white border overflow-hidden shrink-0 cursor-pointer active:cursor-grabbing transition-shadow ${
                isSelected ? "outline outline-2 outline-[color:var(--coral)] outline-offset-2" : "border-[color:var(--border-soft)]"
              }`}
            >
              <img
                src={photoImageUrl(p.id)}
                alt=""
                loading="lazy"
                className={`w-full h-full object-cover pointer-events-none select-none ${placed ? "opacity-50" : ""}`}
                draggable={false}
              />
              {dark && (
                <div className="absolute left-1 bottom-1 bg-amber-100/95 text-amber-900 border border-amber-300 rounded-sm p-0.5" aria-label={t("albumEditor.tooDark")} data-testid={`gallery-dark-${p.id}`}>
                  <TriangleAlert size={10} aria-hidden="true" />
                </div>
              )}
              {pickNumber > 0 && (
                <div className="absolute inset-0 bg-[color:var(--coral)]/25 flex items-center justify-center" data-testid={`gallery-pick-${p.id}`}>
                  <span className="min-w-[26px] h-[26px] px-1 rounded-full bg-[color:var(--coral)] text-white text-xs font-bold flex items-center justify-center tabular-nums shadow">{pickNumber}</span>
                </div>
              )}
              {placed && (
                <div className="absolute top-1 right-1 bg-[color:var(--ink)] text-[color:var(--paper)] rounded-full p-0.5">
                  <Check size={10} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      {preview.element}
    </div>
  );
}
