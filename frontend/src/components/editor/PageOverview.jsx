import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, rectSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripHorizontal, X } from "lucide-react";
import { AlbumPage } from "@/components/book/AlbumPage";

/** The order of `pages` once the page at `from` is dropped at `to`. */
export function movePage(pages, from, to) {
  if (from === to || from < 0 || to < 0 || from >= pages.length || to >= pages.length) return pages;
  return arrayMove(pages, from, to);
}

function PageCard({ page, index, orientation, size, sortable, onOpen, openLabel, onPhotoPointerDown, dropTarget }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `page-${index}`, disabled: !sortable });
  const style = { transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : undefined };
  const photos = (page.items || []).filter((it) => it.type === "photo");
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      // A click (not a drag: that needs a few pixels of movement, or a long
      // press on a phone) opens the page in the editor.
      onClick={() => onOpen(index)}
      title={openLabel}
      data-testid={`overview-page-${index}`}
      className={`relative select-none ${sortable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${isDragging ? "opacity-60 scale-[1.03]" : ""}`}
    >
      <div
        className={`relative bg-white shadow-sm border overflow-hidden ${dropTarget?.page === index && !dropTarget.item ? "border-[color:var(--coral)] ring-2 ring-[color:var(--coral)]" : "border-[color:var(--border-soft)]"}`}
        data-overview-page={index}
      >
        <div className="pointer-events-none">
          <AlbumPage page={page} orientation={orientation} pageIndex={index} pageSize={size} imageVariant="thumb" />
        </div>
        {/* Each photo can be picked up and dropped on another page (or on
            a photo there, to swap them): grabbed here, not by the page. */}
        {sortable &&
          photos.map((it) => (
            <div
              key={it.id}
              data-overview-photo={it.id}
              data-overview-photo-page={index}
              data-testid={`overview-photo-${index}-${it.id}`}
              onPointerDown={it.photo_id ? (e) => onPhotoPointerDown(e, index, it) : undefined}
              onMouseDown={it.photo_id ? (e) => e.stopPropagation() : undefined}
              onTouchStart={it.photo_id ? (e) => e.stopPropagation() : undefined}
              // A click (no drag) opens the page, as anywhere on it.
              onClick={
                it.photo_id
                  ? (e) => {
                      e.stopPropagation();
                      onOpen(index);
                    }
                  : undefined
              }
              className={`absolute ${it.photo_id ? "cursor-move hover:outline hover:outline-2 hover:outline-[color:var(--coral)]" : ""} ${dropTarget?.page === index && dropTarget.item === it.id ? "outline outline-2 outline-[color:var(--coral)] bg-[color:var(--coral)]/20" : ""}`}
              style={{
                left: `${it.x * 100}%`,
                top: `${it.y * 100}%`,
                width: `${it.w * 100}%`,
                height: `${it.h * 100}%`,
                transform: it.frame_rotation ? `rotate(${it.frame_rotation}deg)` : undefined,
                touchAction: it.photo_id ? "none" : undefined,
              }}
            />
          ))}
      </div>
      {/* Its number is also where the page is grabbed (a page covered with
          photos has no other spot to grab it by: those move the photos). */}
      <div className={`mt-1 flex items-center justify-center gap-1 py-0.5 text-[11px] text-[color:var(--muted)] tabular-nums ${sortable ? "hover:text-[color:var(--ink)]" : ""}`} data-testid={`overview-page-handle-${index}`}>
        {sortable && <GripHorizontal size={12} aria-hidden="true" />}
        {index + 1}
      </div>
    </div>
  );
}

/** Where a photo carried over the overview would land: a photo (or empty
 * frame) of a page — swapped with it — or an empty spot of a page, with
 * its position there (shares of the page). Null when over nothing. */
export function dropTargetAt(clientX, clientY) {
  const els = typeof document === "undefined" ? [] : document.elementsFromPoint(clientX, clientY);
  const photoEl = els.find((el) => el.hasAttribute?.("data-overview-photo"));
  const pageEl = els.find((el) => el.hasAttribute?.("data-overview-page"));
  if (!pageEl) return null;
  const page = Number(pageEl.getAttribute("data-overview-page"));
  const r = pageEl.getBoundingClientRect();
  const point = { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  if (photoEl && Number(photoEl.getAttribute("data-overview-photo-page")) === page) return { page, item: photoEl.getAttribute("data-overview-photo"), point };
  return { page, item: null, point };
}

/**
 * Every page of the album at once, small: drag one to another place to
 * change the order (undoable like any edit), click one to open it in the
 * editor. Read-only (no dragging) once the album is ordered.
 */
export default function PageOverview({ album, editable, onReorder, onOpenPage, onClose, onMovePhoto, onSwapPhotos }) {
  const { t } = useTranslation();
  const pages = album?.pages || [];
  const orientation = album?.orientation || "portrait";
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Escape closes; the page behind doesn't scroll meanwhile.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  // The click that ends a drag isn't a click to open the page.
  const dragged = useRef(false);
  const open = (i) => {
    if (dragged.current) return;
    onOpenPage(i);
  };

  const handleDragEnd = ({ active, over }) => {
    setTimeout(() => { dragged.current = false; }, 80);
    if (!over || active.id === over.id) return;
    const from = parseInt(String(active.id).slice(5), 10);
    const to = parseInt(String(over.id).slice(5), 10);
    if (Number.isNaN(from) || Number.isNaN(to)) return;
    onReorder(movePage(pages, from, to), to);
  };

  // A photo carried from one page to another: follows the pointer (a copy
  // of it), dropped on a photo to swap them or on a page to move it there.
  // On a touch screen it's picked up by holding it a moment (a quick swipe
  // scrolls the list).
  const [carry, setCarry] = useState(null); // { page, item, x, y, w, h, html }
  const [target, setTarget] = useState(null);
  const carryRef = useRef(null);
  const onPhotoPointerDown = (e, pageIdx, item) => {
    if (!editable || e.button > 0) return;
    e.stopPropagation();
    const frame = e.currentTarget;
    const sx = e.clientX;
    const sy = e.clientY;
    const touch = e.pointerType === "touch";
    let started = false;
    let timer = null;
    const begin = (x, y) => {
      started = true;
      const r = frame.getBoundingClientRect();
      const photoEl = frame.parentElement?.querySelector(`[data-testid="page-photo-${item.id}"]`);
      const c = { page: pageIdx, item: item.id, x, y, w: r.width, h: r.height, html: photoEl ? photoEl.innerHTML : "" };
      carryRef.current = c;
      setCarry(c);
      dragged.current = true;
    };
    const move = (ev) => {
      if (!started) {
        const far = Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6;
        if (touch) {
          if (far) cleanup(); // a scroll, not a hold
          return;
        }
        if (!far) return;
        begin(ev.clientX, ev.clientY);
      }
      ev.preventDefault?.();
      carryRef.current = { ...carryRef.current, x: ev.clientX, y: ev.clientY };
      setCarry(carryRef.current);
      setTarget(dropTargetAt(ev.clientX, ev.clientY));
    };
    const blockScroll = (ev) => started && ev.cancelable && ev.preventDefault();
    const up = (ev) => {
      const c = carryRef.current;
      cleanup();
      if (!started || !c) return;
      const tgt = dropTargetAt(ev.clientX, ev.clientY);
      setTimeout(() => { dragged.current = false; }, 80);
      if (!tgt || (tgt.page === c.page && (tgt.item === c.item || !tgt.item))) return;
      if (tgt.item) onSwapPhotos(c.page, c.item, tgt.page, tgt.item);
      else onMovePhoto(c.page, c.item, tgt.page, tgt.point);
    };
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("touchmove", blockScroll);
      carryRef.current = null;
      setCarry(null);
      setTarget(null);
    }
    if (touch) timer = setTimeout(() => begin(sx, sy), 300);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("touchmove", blockScroll, { passive: false });
  };

  const ids = pages.map((_, i) => `page-${i}`);
  const cols = orientation === "landscape" ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4" : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6";

  return (
    <div className="fixed inset-0 z-[60] bg-[color:var(--paper)] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="page-overview-title" data-testid="page-overview">
      <div className="flex items-start justify-between gap-4 px-4 md:px-10 pt-6 pb-4 border-b border-[color:var(--border-soft)]">
        <div>
          <h2 id="page-overview-title" className="font-serif-display text-2xl md:text-3xl tracking-tight">{t("albumEditor.overview.title")}</h2>
          <p className="text-sm text-ink/70 mt-1">{t(editable ? "albumEditor.overview.hint" : "albumEditor.overview.hintReadOnly", { count: pages.length })}</p>
        </div>
        <button onClick={onClose} className="p-2 border border-ink/20 hover:bg-white shrink-0" aria-label={t("albumEditor.overview.close")} data-testid="page-overview-close">
          <X size={18} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 md:px-10 py-6">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => { dragged.current = true; }} onDragEnd={handleDragEnd} onDragCancel={() => { dragged.current = false; }}>
          <SortableContext items={ids} strategy={rectSortingStrategy}>
            <div className={`grid ${cols} gap-x-4 gap-y-5 max-w-[1200px] mx-auto`}>
              {pages.map((page, i) => (
                <PageCard
                  key={page.id || `i-${i}`}
                  page={page}
                  index={i}
                  orientation={orientation}
                  size={album?.size}
                  sortable={editable}
                  onOpen={open}
                  openLabel={t("albumEditor.overview.open", { page: i + 1 })}
                  onPhotoPointerDown={onPhotoPointerDown}
                  dropTarget={carry ? target : null}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>
      {carry && (
        <div
          className="fixed pointer-events-none z-[70] shadow-lg opacity-90 overflow-hidden outline outline-2 outline-[color:var(--coral)] bg-white"
          style={{ left: carry.x - carry.w / 2, top: carry.y - carry.h / 2, width: carry.w, height: carry.h }}
          data-testid="overview-photo-carried"
        >
          <div className="relative w-full h-full" dangerouslySetInnerHTML={{ __html: carry.html }} />
        </div>
      )}
    </div>
  );
}
