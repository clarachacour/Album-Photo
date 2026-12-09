import React from "react";
import { CoverSpine } from "@/components/CoverSpine";
import { spineRatio } from "@/lib/printDims";
import { AlbumPage } from "@/components/book/AlbumPage";
import { CoverFrontPage } from "@/components/book/CoverFrontPage";
import { CoverBackPage } from "@/components/book/CoverBackPage";
import Flipbook from "@/components/Flipbook";

/** While "Add text" waits for a click: a layer over a cover part (front,
 * back, spine) that takes the click, wherever it lands (on the title, an
 * image…), and tells where on that part it was, as a share of its size. */
function PlaceTextLayer({ onPlace }) {
  return (
    <div
      className="absolute inset-0 z-[70] cursor-text"
      data-testid="place-text-layer"
      onClick={(e) => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        onPlace({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
      }}
    />
  );
}

export function BookRenderer({
  album,
  template,
  orientation,
  bookRef,
  onSelectItem,
  onUpdateItem,
  onDeleteItem,
  swapSourceItemId,
  sizeMatch,
  spacingMarks,
  onItemDragEnd,
  onSwapAction,
  onAddPhotoAt,
  onReplacePhoto,
  onReorderLayer,
  onMoveItemAcross,
  onDuplicateItem,
  onBrighten,
  brighteningItemId,
  onApplyLayout,
  onDeletePage,
  onInsertPageAfter,
  placingPhotoId,
  onPhotoPlaced,
  placingMany,
  onPlaceMany,
  selectedId,
  cropMode,
  onEnterCrop,
  onExitCrop,
  placingText,
  onPlaceText,
  onPlaceCoverText,
  onStartAddText,
  autoEditItemId,
  onTextEditHandled,
  onFlip,
  coverImageUrl,
  coverSel,
  onSelectCover,
  onSelectCoverTitle,
  onSelectCoverItem,
  onUpdateCoverTitle,
  onUpdateCoverItem,
  onDuplicateCoverItem,
  onReorderCoverItem,
  onDeleteCoverItem,
  onUpdateCover,
  onSelectSpine,
}) {
  // Pixel size of each photo, for the low-resolution warning (see printQuality).
  const photoSizes = new Map((album.photos || []).map((p) => [p.id, p]));
  const blank = (
    <div className={`w-full ${orientation === "landscape" ? "aspect-[1.414/1]" : "aspect-[1/1.414]"} bg-[color:var(--paper)]`} />
  );
  // Real page count is known here (unlike the creation wizard's cover step,
  // which runs before any photos exist), so the spine matches exactly what
  // the PDF export will produce.
  const spineWidthPercent = spineRatio(album.size, orientation, (album.pages || []).length) * 100;
  const pages = [
    <div key="cover-front" className="relative h-full w-full">
      {/* The front cover keeps its full, correctly-proportioned size
          (matching the chosen format/orientation exactly) — the spine is
          attached as an extra strip just outside its left edge instead of
          eating into its width, which used to squash it and leave a gap. */}
      <div
        className="absolute top-0 h-full"
        style={{ width: `${spineWidthPercent}%`, right: "calc(100% + 3px)" }}
      >
        <CoverSpine
          title={album.title}
          templateId={album.cover_template_id}
          template={template}
          cover={album.cover || {}}
          editable={!album.was_ordered}
          selectedZone={coverSel?.mode}
          onSelectTitle={() => onSelectSpine && onSelectSpine("spine-title")}
          onSelectSubtitle={() => onSelectSpine && onSelectSpine("spine-subtitle")}
          onSelectCaption={() => onSelectSpine && onSelectSpine("spine-caption")}
          onSelectLogo={() => onSelectSpine && onSelectSpine("spine-logo")}
          onSelectDivider={() => onSelectSpine && onSelectSpine("spine-divider")}
          onUpdateCover={onUpdateCover}
        />
        {placingText && !album.was_ordered && <PlaceTextLayer onPlace={(at) => onPlaceCoverText("spine", at)} />}
      </div>
      {/* A thin visible seam between the spine and the cover, matching the
          gap already used in the "Make it yours" flat-spread layout — makes
          it clear these are two separate, distinct pieces. */}
      <div
        className="absolute top-0 h-full bg-ink/70"
        style={{ width: "3px", right: "100%" }}
      />
      <div className="relative h-full w-full">
        {placingText && !album.was_ordered && <PlaceTextLayer onPlace={(at) => onPlaceCoverText("front", at)} />}
        <CoverFrontPage
          template={template}
          title={album.title}
          orientation={orientation}
          size={album.size}
          coverImageUrl={coverImageUrl}
          cover={album.cover || {}}
          templateId={album.cover_template_id}
          editable={!album.was_ordered}
          onSelectCover={() => onSelectCover("front")}
          onSelectTitle={onSelectCoverTitle}
          onSelectItem={(item) => onSelectCoverItem(item, "front")}
          onUpdateTitle={onUpdateCoverTitle}
          onUpdateItem={(itemId, patch) => onUpdateCoverItem(itemId, patch, "front")}
          onDuplicateItem={onDuplicateCoverItem && ((itemId) => onDuplicateCoverItem(itemId, "front"))}
          onReorderItem={onReorderCoverItem && ((itemId, direction) => onReorderCoverItem(itemId, direction, "front"))}
          onDeleteItem={onDeleteCoverItem && ((itemId) => onDeleteCoverItem(itemId, "front"))}
          titleSelected={coverSel?.mode === "title"}
          selectedItemId={coverSel?.mode === "item" && coverSel?.side === "front" ? coverSel.itemId : null}
        />
      </div>
    </div>,
    <React.Fragment key="blank-inner-front">{blank}</React.Fragment>,
    ...(album.pages || []).map((page, i) => (
      <AlbumPage
        key={page.id || i}
        page={page}
        orientation={orientation}
        pageIndex={i}
        editable={!album.was_ordered}
        selectedItemId={selectedId}
        onSelectItem={(item) => onSelectItem(i, item)}
        onUpdateItem={(itemId, patch) => onUpdateItem(i, itemId, patch)}
        onDeleteItem={(itemId) => onDeleteItem(i, itemId)}
        swapSourceItemId={swapSourceItemId}
        sizeMatch={sizeMatch}
        spacingMarks={spacingMarks?.pageIdx === i ? spacingMarks.marks : null}
        onItemDragEnd={onItemDragEnd}
        onSwapAction={onSwapAction}
        onAddPhotoAt={(photoId, box) => onAddPhotoAt(i, photoId, box)}
        onReplacePhoto={(itemId, photoId) => onReplacePhoto(i, itemId, photoId)}
        onReorderLayer={(itemId, direction) => onReorderLayer(i, itemId, direction)}
        onMoveAcross={onMoveItemAcross && ((itemId, cx, cy) => onMoveItemAcross(i, itemId, cx, cy))}
        onDuplicateItem={onDuplicateItem && ((itemId) => onDuplicateItem(i, itemId))}
        onBrighten={onBrighten && ((itemId, level) => onBrighten(i, itemId, level))}
        brighteningItemId={brighteningItemId}
        placingPhotoId={placingPhotoId}
        onPhotoPlaced={onPhotoPlaced}
        placingMany={placingMany}
        onPlaceMany={onPlaceMany && (() => onPlaceMany(i))}
        onApplyLayout={(patternName) => onApplyLayout(i, patternName)}
        onDeletePage={() => onDeletePage(i)}
        onInsertPageAfter={onInsertPageAfter && (() => onInsertPageAfter(i))}
        cropMode={cropMode}
        onEnterCrop={onEnterCrop}
        onExitCrop={onExitCrop}
        placingText={placingText}
        onPlaceText={(box) => onPlaceText(i, box)}
        onStartAddText={onStartAddText}
        autoEditItemId={autoEditItemId}
        onTextEditHandled={onTextEditHandled}
        photoSizes={photoSizes}
        pageSize={album.size}
      />
    )),
    <React.Fragment key="blank-inner-back">{blank}</React.Fragment>,
    <div key="cover-back" className="relative h-full w-full">
      {placingText && !album.was_ordered && <PlaceTextLayer onPlace={(at) => onPlaceCoverText("back", at)} />}
      <CoverBackPage
      template={template}
      country={album.country}
      orientation={orientation}
      size={album.size}
      cover={album.cover || {}}
      editable={!album.was_ordered}
      onSelectCover={() => onSelectCover("back")}
      onSelectItem={(item) => onSelectCoverItem(item, "back")}
      onUpdateItem={(itemId, patch) => onUpdateCoverItem(itemId, patch, "back")}
      onDuplicateItem={onDuplicateCoverItem && ((itemId) => onDuplicateCoverItem(itemId, "back"))}
      onReorderItem={onReorderCoverItem && ((itemId, direction) => onReorderCoverItem(itemId, direction, "back"))}
      onDeleteItem={onDeleteCoverItem && ((itemId) => onDeleteCoverItem(itemId, "back"))}
      selectedItemId={coverSel?.mode === "item" && coverSel?.side === "back" ? coverSel.itemId : null}
      />
    </div>,
  ];
  return <Flipbook ref={bookRef} pages={pages} orientation={orientation} onFlip={onFlip} />;
}
