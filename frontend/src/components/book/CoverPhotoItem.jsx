import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ImagePlus, TriangleAlert } from "lucide-react";
import { PhotoFrameToolbar, PhotoEditToolbar, PhotoPanOverlay } from "@/components/ItemToolbars";
import { DraggableItem } from "@/components/book/DraggableItem";
import { FramedPhoto } from "@/components/book/FramedPhoto";
import { coverItemImageSrc } from "@/lib/api";
import { adjustCroppedPatch, canCrop, cropPatch, croppedResizePatch, cropRegionPatch, isCropped, minZoom, pageAspect, quarterTurnPatch, shownAspect, turnPatch, visibleRegion, wholePhotoFields } from "@/lib/photoFit";
import CropPhotoModal from "@/components/editor/CropPhotoModal";
import { coverPhotoWarnings, isCoverPhotoItem } from "@/lib/printQuality";
import { useNaturalSize } from "@/lib/useNaturalSize";

// A cover image that is a photo: a photo frame, or a template's logo the
// person replaced with their own picture (uploaded: storage_path, no asset).
// Template logos and drawings stay plain images.
export const isCoverPhoto = isCoverPhotoItem;

/** The frame's shape: "arch" rounds its top into a half circle (the arch
 *  of the "2026 Arch" cover), whatever its size — the round's height is
 *  the frame's half width, as a share of its height (frameAspect: width ÷
 *  height). Otherwise square corners. */
export function photoShapeStyle(item, frameAspect) {
  if (item.photo_shape !== "arch") return undefined;
  const v = Math.min(100, Math.max(0, (frameAspect || 1) * 50)).toFixed(2);
  return { borderRadius: `50% 50% 0 0 / ${v}% ${v}% 0 0` };
}

/**
 * A photo on the front or back cover, edited the same way as a photo inside
 * the album (see AlbumPage): resizing from a side or corner crops it,
 * "Edit" pans, zooms and turns the photo in its frame or turns the frame,
 * "Show whole photo", duplicate, layer order.
 */
export function CoverPhotoItem({
  item,
  orientation,
  // The album's format (A4/A5), for the print resolution warning.
  size,
  editable,
  selected,
  containerRef,
  imageVariant = "medium",
  tid,
  onSelect,
  onUpdate,
  onDuplicate,
  onReorder,
  onDelete,
  onDragStateChange,
}) {
  const { t } = useTranslation();
  // Pan/zoom/rotate mode: local UI state only, like the interior's cropMode.
  const [inCropState, setInCrop] = useState(false);
  const [loadedAspect, setLoadedAspect] = useState(null);
  const [cropOpen, setCropOpen] = useState(false);
  const isEmpty = !item.image_url;
  const inCrop = inCropState && selected && !isEmpty;
  const rotation = item.rotation || 0;
  const frameRotation = item.frame_rotation || 0;
  const focalX = item.focal_x ?? 0.5;
  const focalY = item.focal_y ?? 0.5;
  const frameAspect = (item.w / item.h) * pageAspect(orientation);
  const photoAspect = item.photo_aspect || loadedAspect;
  // A logo replaced by a photo before it became a photo frame was shown
  // whole in its box: kept that way (and printed that way) until edited.
  const scale = item.scale ?? (item.is_photo ? 1 : minZoom(frameAspect, photoAspect));
  const update = (patch) => onUpdate && onUpdate(patch);
  // Turning the photo in its frame zooms in as needed to keep it filled.
  const turnPhotoPatch = (r) => turnPatch({ ...item, scale }, r, frameAspect);
  const withAspect = { ...item, photo_aspect: photoAspect };
  // Print warnings, in the editor only. A photo placed before its pixel size
  // was kept on it is measured from the printed file itself.
  const checkQuality = editable && !!size && !isEmpty && isCoverPhotoItem(item);
  const measured = useNaturalSize(checkQuality && !item.photo_width ? coverItemImageSrc(item, "original") : null);
  const warnings = checkQuality ? coverPhotoWarnings(withAspect, size, orientation, measured) : [];
  // A frame left without a photo is only an editing aid: not printed.
  if (isEmpty && !editable) return null;

  return (
    <>
      <DraggableItem
        item={item}
        // Resizing crops: the photo stays put, the frame's edge moves.
        onChange={(patch) => update(isEmpty ? patch : item.crop ? croppedResizePatch({ ...item, scale }, patch, orientation, photoAspect) : cropPatch({ ...item, scale }, patch, orientation, photoAspect))}
        keepAspect={!!item.crop && !isEmpty}
        edgeHandles
        onSelect={onSelect}
        selected={selected}
        containerRef={containerRef}
        editable={editable && !inCrop}
        tid={tid}
        onDragStateChange={onDragStateChange}
        rotation={inCrop ? rotation : frameRotation}
        onRotate={editable && inCrop ? (r) => update(turnPhotoPatch(r)) : undefined}
        rotateHandleInside
        turnedFrame={!!frameRotation}
        extraStyle={{ transform: frameRotation ? `rotate(${frameRotation}deg)` : undefined }}
      >
        {/* The photo is clipped to its frame; the handles aren't. */}
        <div className="absolute inset-0 overflow-hidden" style={photoShapeStyle(item, frameAspect)}>
          {isEmpty ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-black/5 border-2 border-dashed border-current opacity-60 pointer-events-none">
              <ImagePlus size={18} />
              <span className="text-[9px] uppercase tracking-widest text-center px-1">Add a photo</span>
            </div>
          ) : (
            <FramedPhoto
              src={coverItemImageSrc(item, imageVariant)}
              frameAspect={frameAspect}
              photoAspect={item.photo_aspect}
              zoom={scale}
              focalX={focalX}
              focalY={focalY}
              rotation={rotation}
              quarterFit={!!item.quarter_fit}
              onAspect={setLoadedAspect}
            />
          )}
          {warnings.length > 0 && !inCrop && (
            <span
              className="absolute left-1 bottom-1 z-10 inline-flex items-center gap-1 bg-amber-100/95 text-amber-900 border border-amber-300 px-1.5 py-0.5 text-[10px] leading-none rounded-sm"
              title={warnings.map((w) => t(`albumEditor.${w}`)).join("\n")}
              aria-label={warnings.map((w) => t(`albumEditor.${w}`)).join(" ")}
              data-testid={`cover-print-warning-${item.id}`}
            >
              <TriangleAlert size={11} aria-hidden="true" />
              {selected && <span>{warnings.map((w) => t(`albumEditor.${w}Short`)).join(" · ")}</span>}
            </span>
          )}
          {inCrop && <PhotoPanOverlay focalX={focalX} focalY={focalY} onPan={(fx, fy) => update(adjustCroppedPatch({ ...item, scale }, { focal_x: fx, focal_y: fy }, orientation, photoAspect))} />}
        </div>
      </DraggableItem>
      {selected && editable && !inCrop && !isEmpty && (
        <PhotoFrameToolbar
          x={item.x}
          y={item.y}
          w={item.w}
          onDuplicate={onDuplicate}
          onEdit={() => setInCrop(true)}
          onTurn={() => update(quarterTurnPatch({ ...item, scale }, orientation))}
          onCrop={canCrop(item) && photoAspect ? () => setCropOpen(true) : undefined}
          hideSwap
          hideReorder={!onReorder}
          onBringForward={() => onReorder && onReorder("forward")}
          onSendBackward={() => onReorder && onReorder("backward")}
          // The frame goes, as inside the album (only emptied without onDelete).
          onDelete={onDelete || (() => update({ image_url: null, storage_path: null, asset: null, photo_aspect: null, scale: 1, rotation: 0, frame_rotation: 0, focal_x: 0.5, focal_y: 0.5 }))}
          onShowWhole={isCropped(withAspect, null, orientation) ? () => update(wholePhotoFields(withAspect, null, orientation)) : undefined}
        />
      )}
      {cropOpen && photoAspect && (
        <CropPhotoModal
          src={coverItemImageSrc(item, "medium")}
          aspect={photoAspect}
          rotation={rotation}
          quarterFit={!!item.quarter_fit}
          initial={visibleRegion({ ...item, scale }, orientation, photoAspect)}
          onClose={() => setCropOpen(false)}
          onApply={(region) => {
            update({ ...cropRegionPatch({ ...item, scale }, region, orientation, photoAspect), photo_aspect: photoAspect });
            setCropOpen(false);
          }}
        />
      )}
      {inCrop && (
        <PhotoEditToolbar
          x={item.x}
          y={item.y}
          w={item.w}
          scale={scale}
          minScale={minZoom(frameAspect, shownAspect(item, photoAspect))}
          onScaleChange={(s) => update(adjustCroppedPatch({ ...item, scale }, { scale: s }, orientation, photoAspect))}
          rotation={rotation}
          onRotationChange={(r) => update(turnPhotoPatch(r))}
          frameRotation={frameRotation}
          onFrameRotationChange={(r) => update({ frame_rotation: r })}
          onDone={() => setInCrop(false)}
        />
      )}
    </>
  );
}
