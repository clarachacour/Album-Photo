import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { photoImageUrl } from "@/lib/api";
import { PhotoFrameToolbar, PhotoEditToolbar, PhotoPanOverlay, TextItemToolbar } from "@/components/ItemToolbars";
import LayoutPicker from "@/components/LayoutPicker";
import { ImagePlus, LayoutGrid, Type, Trash2, TriangleAlert, FilePlus } from "lucide-react";
import { isLowResolution, isTooDark } from "@/lib/printQuality";
import { CenterGuides } from "@/components/book/CenterGuides";
import { DraggableItem } from "@/components/book/DraggableItem";
import { useConfirm } from "@/components/ConfirmDialog";
import { REFERENCE_PAGE_PX } from "@/components/book/textMeasure";
import { FramedPhoto } from "@/components/book/FramedPhoto";
import { adjustCroppedPatch, canCrop, cropPatch, croppedResizePatch, cropRegionPatch, isCropped, minZoom, pageAspect, quarterTurnPatch, shownAspect, turnPatch, visibleRegion, wholePhotoFields } from "@/lib/photoFit";
import CropPhotoModal from "@/components/editor/CropPhotoModal";

/**
 * AlbumPage renders one printable page with draggable + resizable items.
 */
export function AlbumPage({
  page,
  orientation = "portrait",
  pageIndex = 0,
  highRes = false,
  // Photo size to load when not printing: "medium", or "thumb" for small
  // previews (the page overview).
  imageVariant = "medium",
  // The printer's file in the one-sheet hardcover format: plain white paper,
  // no grain (the screen's warm paper colour printed as a tint around the
  // page edge).
  plainWhite = false,
  editable = false,
  onSelectItem,
  onUpdateItem,
  onDeleteItem,
  swapSourceItemId,
  sizeMatch, // while a frame is resized: the frames it shares a size with (see lib/sizeMatch)
  spacingMarks, // while an item is moved: equal spaces on this page (see lib/spacingGuides)
  onItemDragEnd,
  onSwapAction,
  onAddPhotoAt,
  onReplacePhoto,
  onReorderLayer,
  onMoveAcross, // (itemId, clientX, clientY): an item dragged onto another page
  onDuplicateItem, // (itemId): a copy of the item, slightly offset
  onBrighten,
  brighteningItemId,
  onApplyLayout,
  onDeletePage,
  onInsertPageAfter, // adds a blank page right after this one
  placingPhotoId,
  onPhotoPlaced,
  // Several gallery photos chosen: a click on the page puts them all on it.
  placingMany = false,
  onPlaceMany,
  selectedItemId,
  cropMode = false,
  onEnterCrop,
  onExitCrop,
  placingText = false,
  onPlaceText,
  onStartAddText,
  autoEditItemId,
  onTextEditHandled,
  photoSizes, // Map photo id → photo ({ width, height }): warns about low resolution
  pageSize = "A4",
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const containerRef = useRef(null);
  const aspect = orientation === "landscape" ? "aspect-[1.414/1]" : "aspect-[1/1.414]";
  const items = page?.items || [];
  const [draggingId, setDraggingId] = useState(null);
  const [textEditId, setTextEditId] = useState(null);
  // The photo frame whose "Crop" window is open.
  const [cropId, setCropId] = useState(null);
  // Proportions read from loaded images, for photos placed before they were
  // stored on the page item (see FramedPhoto).
  const [loadedAspects, setLoadedAspects] = useState({});
  const [showLayoutPicker, setShowLayoutPicker] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  React.useEffect(() => {
    if (autoEditItemId && items.some((it) => it.id === autoEditItemId)) {
      setTextEditId(autoEditItemId);
      onTextEditHandled && onTextEditHandled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoEditItemId]);

  const handlePhotoDragStateChange = (item, isDragging) => {
    setDraggingId(isDragging ? item.id : null);
    if (!isDragging && onItemDragEnd) onItemDragEnd();
  };

  // Frames of this page sharing their size with the one being resized
  // (it may be on the facing page): id → "both" | "w" | "h".
  const sizeMarks = new Map();
  if (editable && sizeMatch) {
    for (const m of sizeMatch.matches) if (m.pageIndex === pageIndex) sizeMarks.set(m.id, m.kind);
    if (sizeMatch.pageIdx === pageIndex) {
      const kinds = new Set(sizeMatch.matches.map((m) => m.kind));
      sizeMarks.set(sizeMatch.itemId, kinds.has("both") || (kinds.has("w") && kinds.has("h")) ? "both" : kinds.has("w") ? "w" : "h");
    }
  }

  const handleDragOver = (e) => {
    if (!editable) return;
    e.preventDefault();
  };

  const handleDrop = (e) => {
    if (!editable) return;
    e.preventDefault();
    const photoId = e.dataTransfer.getData("text/photo-id");
    if (!photoId || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    // Dropped onto an existing photo frame → replace its content.
    const target = items.find((it) => it.type === "photo" && nx >= it.x && nx <= it.x + it.w && ny >= it.y && ny <= it.y + it.h);
    if (target) {
      onReplacePhoto && onReplacePhoto(target.id, photoId);
    } else {
      // Dropped on empty space → create a new frame centered on the drop point.
      const w = 0.35, h = 0.3;
      onAddPhotoAt && onAddPhotoAt(photoId, {
        x: Math.min(Math.max(nx - w / 2, 0), 1 - w),
        y: Math.min(Math.max(ny - h / 2, 0), 1 - h),
        w,
        h,
      });
    }
  };

  const handleClick = (e) => {
    if (swapSourceItemId) {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const target = itemsRef.current.find(
        (it) => it.type === "photo" && it.id !== swapSourceItemId && nx >= it.x && nx <= it.x + it.w && ny >= it.y && ny <= it.y + it.h
      );
      // A photo or an empty frame: swap with it (the photo just moves into
      // an empty frame). Anywhere else on the page: the photo moves there.
      // Clicking the marked photo itself cancels.
      const inside = (it) => nx >= it.x && nx <= it.x + it.w && ny >= it.y && ny <= it.y + it.h;
      const source = itemsRef.current.find((it) => it.id === swapSourceItemId);
      if (target) onSwapAction && onSwapAction(pageIndex, target.id);
      else if (source && inside(source)) onSwapAction && onSwapAction(pageIndex, null);
      else onSwapAction && onSwapAction(pageIndex, null, { x: nx, y: ny });
      return;
    }
    if (placingMany) {
      onPlaceMany && onPlaceMany();
      return;
    }
    if (placingPhotoId) {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const target = itemsRef.current.find(
        (it) => it.type === "photo" && nx >= it.x && nx <= it.x + it.w && ny >= it.y && ny <= it.y + it.h
      );
      if (target) {
        onReplacePhoto && onReplacePhoto(target.id, placingPhotoId);
      } else {
        const w = 0.35, h = 0.3;
        onAddPhotoAt && onAddPhotoAt(placingPhotoId, {
          x: Math.min(Math.max(nx - w / 2, 0), 1 - w),
          y: Math.min(Math.max(ny - h / 2, 0), 1 - h),
          w,
          h,
        });
      }
      onPhotoPlaced && onPhotoPlaced();
      return;
    }
    if (e.target !== e.currentTarget) return; // ignore clicks that landed on an existing item
    if (placingText) {
      const rect = containerRef.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      onPlaceText && onPlaceText({ x: Math.min(Math.max(nx - 0.25, 0), 0.7), y: Math.min(Math.max(ny - 0.04, 0), 0.92) });
    } else {
      onSelectItem && onSelectItem(null);
    }
  };

  return (
    <div
      ref={containerRef}
      data-tour-page={pageIndex}
      data-tour-selected={items.some((it) => it.id === selectedItemId) || undefined}
      className={`relative w-full ${aspect} ${plainWhite ? "bg-white" : "bg-[color:var(--paper)]"} ${placingText ? "cursor-text" : ""} ${placingPhotoId || placingMany ? "cursor-copy" : ""}`}
      style={{ containerType: "inline-size" }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onClick={handleClick}
    >
      {!plainWhite && <div className="absolute inset-0 grain pointer-events-none" />}
      {items.map((item) => {
        const isSel = selectedItemId === item.id;
        if (item.type === "photo") {
          const frameAspect = (item.w / item.h) * pageAspect(orientation);
          const photoAspect = item.photo_aspect || loadedAspects[item.id];
          const scale = item.scale ?? 1;
          const focalX = item.focal_x ?? 0.5;
          const focalY = item.focal_y ?? 0.5;
          const rotation = item.rotation || 0;
          const frameRotation = item.frame_rotation || 0;
          const inCrop = isSel && cropMode;
          // Turning the photo in its frame: a quarter turn shows it on its
          // side (whole when zoomed out); another angle zooms in as needed
          // to keep the frame filled (see turnPatch).
          const turnPhotoPatch = (r) => turnPatch(item, r, frameAspect);
          const isSwapSource = swapSourceItemId === item.id;
          const isEmpty = !item.photo_id;
          // A frame left without a photo is only an editing aid: not printed.
          if (isEmpty && !editable) return null;
          const lowRes = editable && !isEmpty && isLowResolution(item, photoSizes?.get(item.photo_id), pageSize, orientation);
          const dark = editable && !isEmpty && isTooDark(photoSizes?.get(item.photo_id));
          const warnings = [lowRes && "lowResolution", dark && "tooDark"].filter(Boolean);
          return (
            <React.Fragment key={item.id}>
              <DraggableItem
                item={item}
                // Resizing crops: the photo stays put, the frame's edge moves.
                // A photo cropped by hand keeps its part instead (corners
                // keep the frame's shape).
                onChange={(patch) => onUpdateItem && onUpdateItem(item.id, isEmpty ? patch : item.crop ? croppedResizePatch(item, patch, orientation, photoAspect) : cropPatch(item, patch, orientation, photoAspect))}
                keepAspect={!!item.crop && !isEmpty}
                edgeHandles
                onSelect={() => onSelectItem && onSelectItem(item)}
                onDoubleClick={() => editable && !isEmpty && onSwapAction && onSwapAction(pageIndex, item.id)}
                doubleClickMouseOnly
                selected={isSel}
                containerRef={containerRef}
                editable={editable && !inCrop}
                tid={`page-photo-${item.id}`}
                onDropOutside={onMoveAcross ? (cx, cy) => onMoveAcross(item.id, cx, cy) : undefined}
                onDragStateChange={(d, mode) => handlePhotoDragStateChange(item, d, mode)}
                // The round handle only shows while editing the photo
                // ("Modifier"): it turns the photo in its frame (zooming in
                // just enough to keep the frame filled). The whole frame is
                // turned from the same "Modifier" toolbar.
                rotation={inCrop ? rotation : frameRotation}
                onRotate={editable && onUpdateItem && inCrop && !isEmpty ? (r) => onUpdateItem(item.id, turnPhotoPatch(r)) : undefined}
                rotateHandleInside
                turnedFrame={!!frameRotation}
                extraStyle={{
                  transform: frameRotation ? `rotate(${frameRotation}deg)` : undefined,
                  outline: isSwapSource ? "2px dashed var(--coral)" : undefined,
                  outlineOffset: isSwapSource ? "-2px" : undefined,
                }}
              >
                {/* The photo is clipped to its frame; the handles aren't. */}
                <div className="absolute inset-0 overflow-hidden">
                {isEmpty ? (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-[color:var(--editor-canvas)] border-2 border-dashed border-ink/20 pointer-events-none">
                    <ImagePlus size={22} className="text-[color:var(--muted)]" />
                    <span className="text-[10px] text-[color:var(--muted)] uppercase tracking-widest text-center px-2">Drop a photo here</span>
                  </div>
                ) : (
                  <FramedPhoto
                    src={photoImageUrl(item.photo_id, highRes ? "print" : imageVariant)}
                    frameAspect={frameAspect}
                    photoAspect={item.photo_aspect}
                    zoom={scale}
                    focalX={focalX}
                    focalY={focalY}
                    rotation={rotation}
                    quarterFit={!!item.quarter_fit}
                    onAspect={(a) => setLoadedAspects((prev) => (prev[item.id] === a ? prev : { ...prev, [item.id]: a }))}
                  />
                )}
                {warnings.length > 0 && !inCrop && (
                  <span
                    className="absolute left-1 bottom-1 z-10 inline-flex items-center gap-1 bg-amber-100/95 text-amber-900 border border-amber-300 px-1.5 py-0.5 text-[10px] leading-none rounded-sm"
                    title={warnings.map((w) => t(`albumEditor.${w}`)).join("\n")}
                    aria-label={warnings.map((w) => t(`albumEditor.${w}`)).join(" ")}
                    data-testid={`print-warning-${item.id}`}
                  >
                    <TriangleAlert size={11} aria-hidden="true" />
                    {isSel && <span>{warnings.map((w) => t(`albumEditor.${w}Short`)).join(" · ")}</span>}
                  </span>
                )}
                {sizeMarks.has(item.id) && (
                  <>
                    <div className="absolute inset-0 z-20 pointer-events-none outline outline-2 outline-dashed outline-[color:var(--coral)] outline-offset-[-2px]" />
                    <span
                      className="absolute top-1 left-1 z-20 pointer-events-none bg-[color:var(--coral)] text-[color:var(--paper)] text-[10px] font-semibold leading-none px-1.5 py-1 rounded-sm"
                      data-testid={`size-match-${item.id}`}
                    >
                      {t(`albumPage.sameSize.${sizeMarks.get(item.id)}`)}
                    </span>
                  </>
                )}
                {inCrop && !isEmpty && (
                  <PhotoPanOverlay
                    focalX={focalX}
                    focalY={focalY}
                    onPan={(fx, fy) => onUpdateItem && onUpdateItem(item.id, adjustCroppedPatch(item, { focal_x: fx, focal_y: fy }, orientation, photoAspect))}
                  />
                )}
                </div>
              </DraggableItem>
              {isSel && editable && !inCrop && !isEmpty && (
                <PhotoFrameToolbar
                  x={item.x}
                  y={item.y}
                  w={item.w}
                  onDuplicate={onDuplicateItem ? () => onDuplicateItem(item.id) : undefined}
                  onEdit={() => onEnterCrop && onEnterCrop(item.id)}
                  onTurn={() => onUpdateItem && onUpdateItem(item.id, quarterTurnPatch(item, orientation))}
                  onCrop={canCrop(item) && photoAspect ? () => setCropId(item.id) : undefined}
                  onSwap={() => onSwapAction && onSwapAction(pageIndex, isSwapSource ? null : item.id)}
                  isSwapping={isSwapSource}
                  onBringForward={() => onReorderLayer && onReorderLayer(item.id, "forward")}
                  onSendBackward={() => onReorderLayer && onReorderLayer(item.id, "backward")}
                  onDelete={() => onDeleteItem && onDeleteItem(item.id)}
                  brighten={
                    onBrighten && (dark || photoSizes?.get(item.photo_id)?.derived_from)
                      ? {
                          level: photoSizes?.get(item.photo_id)?.brighten_level || null,
                          busy: brighteningItemId === item.id,
                          onPick: (level) => onBrighten(item.id, level),
                        }
                      : undefined
                  }
                  onShowWhole={
                    isCropped(item, photoSizes?.get(item.photo_id), orientation)
                      ? () => onUpdateItem && onUpdateItem(item.id, wholePhotoFields(item, photoSizes?.get(item.photo_id), orientation))
                      : undefined
                  }
                />
              )}
              {isSel && editable && isEmpty && (
                <PhotoFrameToolbar
                  x={item.x}
                  y={item.y}
                  w={item.w}
                  onEdit={() => {}}
                  onSwap={() => {}}
                  isSwapping={false}
                  onBringForward={() => onReorderLayer && onReorderLayer(item.id, "forward")}
                  onSendBackward={() => onReorderLayer && onReorderLayer(item.id, "backward")}
                  onDelete={() => onDeleteItem && onDeleteItem(item.id)}
                  emptyFrame
                />
              )}
              {cropId === item.id && photoAspect && (
                <CropPhotoModal
                  src={photoImageUrl(item.photo_id, "medium")}
                  aspect={photoAspect}
                  rotation={rotation}
                  quarterFit={!!item.quarter_fit}
                  initial={visibleRegion(item, orientation, photoAspect)}
                  onClose={() => setCropId(null)}
                  onApply={(region) => {
                    onUpdateItem && onUpdateItem(item.id, { ...cropRegionPatch(item, region, orientation, photoAspect), photo_aspect: photoAspect });
                    setCropId(null);
                  }}
                />
              )}
              {inCrop && !isEmpty && (
                <PhotoEditToolbar
                  x={item.x}
                  y={item.y}
                  w={item.w}
                  scale={scale}
                  minScale={minZoom(frameAspect, shownAspect(item, photoAspect))}
                  onScaleChange={(s) => onUpdateItem && onUpdateItem(item.id, adjustCroppedPatch(item, { scale: s }, orientation, photoAspect))}
                  rotation={rotation}
                  onRotationChange={(r) => onUpdateItem && onUpdateItem(item.id, turnPhotoPatch(r))}
                  frameRotation={frameRotation}
                  onFrameRotationChange={(r) => onUpdateItem && onUpdateItem(item.id, { frame_rotation: r })}
                  onDone={() => onExitCrop && onExitCrop()}
                />
              )}
            </React.Fragment>
          );
        }
        if (item.type === "text") {
          const inTextEdit = isSel && textEditId === item.id;
          return (
            <React.Fragment key={item.id}>
              <DraggableItem
                item={item}
                onChange={(patch) => onUpdateItem && onUpdateItem(item.id, patch)}
                onSelect={() => onSelectItem && onSelectItem(item)}
                onDoubleClick={() => setTextEditId(item.id)}
                selected={isSel}
                containerRef={containerRef}
                editable={editable && !inTextEdit}
                tid={`page-text-${item.id}`}
                onDropOutside={onMoveAcross ? (cx, cy) => onMoveAcross(item.id, cx, cy) : undefined}
                onDragStateChange={(d) => setDraggingId(d ? item.id : null)}
                extraStyle={{
                  color: item.color || "#1A1A17",
                  fontFamily: item.font || "Cormorant Garamond, serif",
                  // Was a flat `${item.font_size}px` — a fixed pixel size
                  // with no relationship to how wide the page is actually
                  // being rendered. The live editor and the print export
                  // render this same page at very different physical
                  // pixel widths (the editor fits the book to the
                  // viewport; the print export renders at full print
                  // resolution), so a fixed px size looked completely
                  // different — wrong size, and consequently wrong-looking
                  // position once the text wrapped differently — between
                  // the two. cqw (relative to the page's own container
                  // width, see containerType on this component's root
                  // div) is what the cover text and AutoFitText already
                  // use for exactly this reason; this makes plain page
                  // text consistent with them instead of being the one
                  // text type still sized in absolute pixels.
                  fontSize: `${(((item.font_size || 16) / REFERENCE_PAGE_PX) * 100).toFixed(2)}cqw`,
                  fontWeight: item.font_weight || "normal",
                  fontStyle: item.font_style || "normal",
                  lineHeight: 1.15,
                  overflow: "hidden",
                  wordBreak: "break-word",
                  padding: "2px 0",
                  textAlign: item.text_align || "left",
                }}
              >
                {inTextEdit ? (
                  <textarea
                    autoFocus
                    value={item.content}
                    onChange={(e) => onUpdateItem && onUpdateItem(item.id, { content: e.target.value })}
                    onFocus={(e) => e.target.select()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onBlur={() => setTextEditId(null)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") { e.currentTarget.blur(); }
                      e.stopPropagation();
                    }}
                    className="whitespace-pre-wrap block w-full h-full bg-transparent border-0 outline-none resize-none"
                    style={{ color: "inherit", font: "inherit", lineHeight: "inherit" }}
                    data-testid={`page-text-input-${item.id}`}
                  />
                ) : (
                  <span className="whitespace-pre-wrap block w-full h-full pointer-events-none select-none">
                    {item.content}
                  </span>
                )}
              </DraggableItem>
              {isSel && editable && (
                <TextItemToolbar
                  x={item.x}
                  y={item.y}
                  w={item.w}
                  onDuplicate={onDuplicateItem ? () => onDuplicateItem(item.id) : undefined}
                  item={item}
                  onChange={(patch) => onUpdateItem && onUpdateItem(item.id, patch)}
                  onDelete={() => onDeleteItem && onDeleteItem(item.id)}
                />
              )}
            </React.Fragment>
          );
        }
        return null;
      })}
      <CenterGuides
        show={editable && !!draggingId}
        guideX={page?.align_guide_x}
        guideY={page?.align_guide_y}
      />
      {/* Equal spaces: a measure line with an end tick on each side. */}
      {editable && draggingId && (spacingMarks || []).map((m, i) =>
        m.axis === "x" ? (
          <div
            key={i}
            className="absolute z-30 pointer-events-none"
            style={{ left: `${m.from * 100}%`, width: `${(m.to - m.from) * 100}%`, top: `${m.at * 100}%` }}
            data-testid="spacing-mark"
          >
            <div className="absolute inset-x-0 top-0 border-t border-[color:var(--coral)]" />
            <div className="absolute left-0 -top-1.5 h-3 border-l border-[color:var(--coral)]" />
            <div className="absolute right-0 -top-1.5 h-3 border-r border-[color:var(--coral)]" />
          </div>
        ) : (
          <div
            key={i}
            className="absolute z-30 pointer-events-none"
            style={{ top: `${m.from * 100}%`, height: `${(m.to - m.from) * 100}%`, left: `${m.at * 100}%` }}
            data-testid="spacing-mark"
          >
            <div className="absolute inset-y-0 left-0 border-l border-[color:var(--coral)]" />
            <div className="absolute top-0 -left-1.5 w-3 border-t border-[color:var(--coral)]" />
            <div className="absolute bottom-0 -left-1.5 w-3 border-b border-[color:var(--coral)]" />
          </div>
        )
      )}
      {editable && (onApplyLayout || onStartAddText || onDeletePage || onInsertPageAfter) && (
        <div data-tour="page-tools" className={`absolute top-1/2 -translate-y-1/2 ${pageIndex % 2 === 0 ? "right-1 md:-right-14" : "left-1 md:-left-14"} z-30 flex flex-col gap-2`}>
          {onApplyLayout && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowLayoutPicker(true);
              }}
              data-testid={`page-layout-btn-${pageIndex}`}
              className="relative flex flex-col items-center gap-1 bg-[color:var(--coral)] text-[color:var(--paper)] px-1.5 py-2 md:px-1 md:py-1.5 md:w-12 hover:brightness-110 transition-all shadow-md after:content-[''] after:absolute after:-inset-1"
              title={t("albumPage.changeLayout")}
            >
              <LayoutGrid size={13} />
              <span className="hidden md:block text-[9px] leading-tight text-center max-w-[48px]">{t("toolbars.short.layout")}</span>
            </button>
          )}
          {onStartAddText && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onStartAddText();
              }}
              data-testid={`page-add-text-btn-${pageIndex}`}
              className="relative flex flex-col items-center gap-1 bg-[color:var(--coral)] text-[color:var(--paper)] px-1.5 py-2 md:px-1 md:py-1.5 md:w-12 hover:brightness-110 transition-all shadow-md after:content-[''] after:absolute after:-inset-1"
              title={t("albumPage.addTextBox")}
            >
              <Type size={13} />
              <span className="hidden md:block text-[9px] leading-tight text-center max-w-[48px]">{t("toolbars.short.text")}</span>
            </button>
          )}
          {onInsertPageAfter && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onInsertPageAfter();
              }}
              data-testid={`page-insert-btn-${pageIndex}`}
              className="relative flex flex-col items-center gap-1 bg-[color:var(--coral)] text-[color:var(--paper)] px-1.5 py-2 md:px-1 md:py-1.5 md:w-12 hover:brightness-110 transition-all shadow-md after:content-[''] after:absolute after:-inset-1"
              title={t("albumPage.insertPageAfter")}
              aria-label={t("albumPage.insertPageAfter")}
            >
              <FilePlus size={13} />
              <span className="hidden md:block text-[9px] leading-tight text-center max-w-[48px]">{t("toolbars.short.addPage")}</span>
            </button>
          )}
          {onDeletePage && (
            <button
              onClick={async (e) => {
                e.stopPropagation();
                if (await confirm({ message: t("albumPage.confirmDeletePage"), confirmLabel: t("common.delete") })) {
                  onDeletePage();
                }
              }}
              data-testid={`page-delete-btn-${pageIndex}`}
              className="relative flex flex-col items-center gap-1 bg-[color:var(--coral)] text-[color:var(--paper)] px-1.5 py-2 md:px-1 md:py-1.5 md:w-12 hover:brightness-110 transition-all shadow-md after:content-[''] after:absolute after:-inset-1"
              title={t("albumPage.deletePage")}
            >
              <Trash2 size={13} />
              <span className="hidden md:block text-[9px] leading-tight text-center max-w-[48px]">{t("toolbars.short.deletePage")}</span>
            </button>
          )}
        </div>
      )}
      {showLayoutPicker && (
        <LayoutPicker
          orientation={orientation}
          onClose={() => setShowLayoutPicker(false)}
          onChoose={(patternName) => {
            onApplyLayout(patternName);
            setShowLayoutPicker(false);
          }}
        />
      )}
    </div>
  );
}
