import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { api, coverImageUrl, rememberPhotoLinks } from "@/lib/api";
import { toast } from "sonner";
import { getTemplate, COVER_COLOR_PRESETS } from "@/lib/coverTemplates";
import { CoverEditorPanel, ColorField } from "@/components/CoverEditorPanel";
import { makeCoverEditingActions, computeAlignSnap, computeResizeAlignSnap } from "@/lib/coverEditing";
import { fullPageTemplate, layoutTemplates } from "@/lib/layoutPatterns";
import { useHistoryState } from "@/lib/useHistoryState";
import { HistoryPreviewContext } from "@/lib/historyPreview";
import PhotoTray from "@/components/PhotoTray";
import PhotoGallery from "@/components/PhotoGallery";
import PhotoUploadMethods from "@/components/PhotoUploadMethods";
import { TID } from "@/constants/testIds";
import { useConfirm } from "@/components/ConfirmDialog";
import { useDeselectOutside } from "@/lib/useDeselectOutside";
import { isTouchScreen } from "@/lib/device";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, ShoppingBag, Save, Type, Loader2, Undo2, Redo2, Plus, LayoutGrid } from "lucide-react";
import { BookRenderer } from "@/components/editor/BookRenderer";
import { ProcessingScreen } from "@/components/editor/ProcessingScreen";
import { RepackPagesForm } from "@/components/editor/RepackPagesForm";
import { spreadNumberToPageCount, viewForPage } from "@/components/editor/spreads";
import PageOverview from "@/components/editor/PageOverview";
import { cryptoRandom } from "@/lib/cryptoRandom";
import { MAX_ALBUM_PAGES } from "@/lib/pricing";
import { fitItemToPhoto, placeInSlot } from "@/lib/photoFit";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useGuidedTour, TourHelpButton } from "@/components/tour/GuidedTour";
import { editableContent, useAlbumSaving } from "@/hooks/useAlbumSaving";
import { parseDate } from "@/lib/dates";
import { snapToSameSize, spreadPhotoFrames } from "@/lib/sizeMatch";
import { snapSideResize } from "@/lib/sideResizeSnap";
import TestPdfPanel from "@/components/admin/TestPdfPanel";
import { spacingSnap } from "@/lib/spacingGuides";
import { EDITOR_TOUR } from "@/components/tour/tours";

export default function AlbumEditor() {
  usePageMeta("editor");
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { t } = useTranslation();

  // --- États de l'Éditeur ---
  const bookRef = useRef();
  const [album, setAlbum, albumHistory] = useHistoryState(null);
  const [showRepackForm, setShowRepackForm] = useState(false);
  // "New photos that didn't fit" message, once closed, stays closed for that addition.
  const [unplacedDismissedAt, setUnplacedDismissedAt] = useState(() => {
    try {
      return localStorage.getItem(`everbook_unplaced_seen_${id}`);
    } catch {
      return null;
    }
  });
  const [repacking, setRepacking] = useState(false);
  const albumRef = useRef(null);
  useEffect(() => {
    albumRef.current = album;
  }, [album]);
  // "All your photos" is otherwise in raw upload order — sorted here the
  // same way the AI's own curation prioritizes: taken_at when a photo has
  // one (undated photos pushed to the end, in their original relative
  // order, rather than scattered throughout). This mirrors the AI's
  // chronological ordering for browsing purposes; it doesn't replicate its
  // fuller location-clustering logic, which is really about how photos
  // land on album PAGES, not about sorting a flat browsing list.
  const sortedAlbumPhotos = useMemo(() => {
    // Brightened copies (see brightenPhoto) aren't photos of their own.
    const photos = (album?.photos || []).filter((p) => !p.derived_from);
    return [...photos].sort((a, b) => {
      if (a.taken_at && b.taken_at) return parseDate(a.taken_at) - parseDate(b.taken_at);
      if (a.taken_at) return -1;
      if (b.taken_at) return 1;
      return 0;
    });
  }, [album?.photos]);
  const [pageIndex, setPageIndex] = useState(0);
  // Every page at once, to see the whole album and change the page order.
  const [showOverview, setShowOverview] = useState(false);
  const [selected, setSelected] = useState(null);
  const [cropMode, setCropMode] = useState(false);
  const [processing, setProcessing] = useState(params.get("processing") === "1");
  const [coverSel, setCoverSel] = useState(null);
  const clipboardRef = useRef(null);
  // Guards against the "Album prêt" toast appearing more than once for the
  // same processing run (e.g. React re-invoking effects, or the status
  // poll landing twice before the interval is torn down).
  const notifiedRef = useRef(false);
  // Saving: automatic, retried after a dropped connection, with a copy of
  // unsaved edits kept on this device (see useAlbumSaving).
  const saver = useAlbumSaving({ albumId: id, album, autosave: Boolean(album && !processing && !album.was_ordered) });
  const saving = saver.status === "saving";

  // "Regenerate the album": every page after the title made again from the
  // photos, as at its creation — what was changed here is lost, so asked
  // first. Edits waiting are saved before (nothing lost if it's refused).
  const regeneratingRef = useRef(false);
  const confirm = useConfirm();
  // Back to the album's photos (the creation's last step): add or remove
  // some, then make the album again from them. Edits waiting are saved.
  const backToPhotos = async () => {
    if (!(await confirm({ message: t("albumEditor.backToPhotosConfirm"), confirmLabel: t("albumEditor.backToPhotos") }))) return;
    await saver.save();
    nav(`/create?albumId=${id}`);
  };

  const regenerateAlbum = async () => {
    if (!(await confirm({ message: t("regenerate.confirm"), confirmLabel: t("regenerate.confirmLabel") }))) return;
    await saver.save();
    setSelected(null);
    regeneratingRef.current = true;
    notifiedRef.current = false;
    setProcessing(true);
    try {
      await api.post(`/albums/${id}/process`);
    } catch (err) {
      // No answer (connection dropped): the server may well be at it — the
      // status poll follows it.
      if (!err?.response) return;
      regeneratingRef.current = false;
      setProcessing(false);
      toast.error(err.response.data?.detail || t("regenerate.error"));
    }
  };

  const loadedRef = useRef(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = saver.dirty;

  // Shows the album as it is on the server, without ever losing edits made
  // here: unchanged on the server (same version) → only the photo list and
  // such are refreshed; changed there while there are edits here → the
  // person chooses (conflict banner). force: take the server's version.
  const loadAlbum = useCallback(async ({ force = false } = {}) => {
    try {
      // Edits waiting here go first; refused if the album changed meanwhile.
      if (!force && loadedRef.current && dirtyRef.current && (await saver.save()) === "conflict") return;
      const { data } = await api.get(`/albums/${id}`);
      const unchanged = (data.version ?? 0) === saver.getVersion();
      if (!force && loadedRef.current && unchanged) {
        const serverFields = { ...data };
        for (const key of Object.keys(editableContent(data))) delete serverFields[key];
        albumHistory.mergeState(serverFields);
      } else if (!force && loadedRef.current && dirtyRef.current) {
        saver.markConflict();
        return;
      } else {
        albumHistory.resetState(data);
        saver.markLoaded(data);
        loadedRef.current = true;
      }
      if (data.status === "processing") {
        notifiedRef.current = false;
        setProcessing(true);
      } else setProcessing(false);
    } catch {
      // Opening the album failed; a later refresh failing just leaves it as is.
      if (loadedRef.current) return;
      toast.error(t("albumEditor.loadError"));
      nav("/dashboard");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, nav, saver.markLoaded, saver.markConflict, saver.getVersion, saver.save]);

  useEffect(() => {
    loadAlbum();
  }, [loadAlbum]);

  // Back on this tab: if the album was changed elsewhere (another tab or
  // device) in the meantime, show that version (or ask, with edits here).
  const { getVersion } = saver;
  const checkForChanges = useCallback(async () => {
    if (document.visibilityState !== "visible" || !loadedRef.current) return;
    try {
      const { data } = await api.get(`/albums/${id}/status`);
      if ((data.version ?? 0) !== getVersion()) loadAlbum();
    } catch {
      /* offline: checked again next time */
    }
  }, [id, loadAlbum, getVersion]);
  useEffect(() => {
    // Checked again a moment later: the tab just left saves as it's left,
    // and that save may land after the first check.
    let later;
    const check = () => {
      checkForChanges();
      clearTimeout(later);
      later = setTimeout(checkForChanges, 2000);
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      clearTimeout(later);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [checkForChanges]);
  // The first edit on a copy that's already outdated: said at once, not
  // only when the automatic save is refused a few seconds later.
  useEffect(() => {
    if (saver.dirty) checkForChanges();
  }, [saver.dirty, checkForChanges]);

  useEffect(() => {
    if (!coverSel) return;
    const onPaste = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      const text = e.clipboardData?.getData("text/plain");
      if (text && text.trim()) {
        e.preventDefault();
        addCoverText(text.trim().slice(0, 500));
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coverSel]);

  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || document.activeElement?.isContentEditable) return;

      const isMod = e.ctrlKey || e.metaKey;

      if (isMod && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        albumHistory.undo();
        return;
      }
      if (isMod && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        albumHistory.redo();
        return;
      }
      if (isMod && e.key.toLowerCase() === "c") {
        if (selected) {
          clipboardRef.current = { scope: "page", pageIdx: selected.pageIdx, item: JSON.parse(JSON.stringify(selected.item)) };
        } else if (coverSel?.mode === "item") {
          const cover = albumRef.current?.cover || {};
          const key = coverSel.side === "back" ? "back_extra_items" : "extra_items";
          const found = (cover[key] || []).find((it) => it.id === coverSel.itemId);
          if (found) clipboardRef.current = { scope: "cover", side: coverSel.side, item: JSON.parse(JSON.stringify(found)) };
        }
        return;
      }
      if (isMod && e.key.toLowerCase() === "v") {
        const clip = clipboardRef.current;
        if (!clip) return;
        e.preventDefault();
        const newId = cryptoRandom();
        const offset = 0.03;
        const w = clip.item.w ?? 0.1;
        const h = clip.item.h ?? 0.1;
        const nx = Math.min((clip.item.x || 0) + offset, 1 - w);
        const ny = Math.min((clip.item.y || 0) + offset, 1 - h);
        if (clip.scope === "page") {
          const targetPageIdx = selected ? selected.pageIdx : clip.pageIdx;
          const newItem = { ...clip.item, id: newId, x: nx, y: ny };
          setAlbum((prev) => {
            const newPages = [...prev.pages];
            newPages[targetPageIdx] = { ...newPages[targetPageIdx], items: [...newPages[targetPageIdx].items, newItem] };
            return { ...prev, pages: newPages };
          });
          setSelected({ pageIdx: targetPageIdx, item: newItem });
        } else if (clip.scope === "cover") {
          const side = coverSel?.side || clip.side;
          const key = side === "back" ? "back_extra_items" : "extra_items";
          const newItem = { ...clip.item, id: newId, x: nx, y: ny };
          setAlbum((prev) => {
            const cover = prev.cover || {};
            return { ...prev, cover: { ...cover, [key]: [...(cover[key] || []), newItem] } };
          });
          setCoverSel({ mode: "item", side, itemId: newId });
        }
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selected) {
          e.preventDefault();
          removeSelected();
        } else if (coverSel?.mode === "item") {
          e.preventDefault();
          removeCoverItem(coverSel.itemId, coverSel.side);
        } else if (coverSel?.mode === "title" || coverSel?.mode?.startsWith("spine-")) {
          e.preventDefault();
          clearSpineZone(coverSel.mode);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, coverSel]);

  useEffect(() => {
    if (!processing) return;
    const interval = setInterval(async () => {
      try {
        const { data } = await api.get(`/albums/${id}/status`);
        if (data.status !== "processing") {
          setProcessing(false);
          // Regenerated: the new pages replace what was shown here.
          loadAlbum(regeneratingRef.current ? { force: true } : undefined);
          regeneratingRef.current = false;
          if (!notifiedRef.current) {
            notifiedRef.current = true;
            if (data.status === "ready") toast.success(t("albumEditor.readyToast"));
            if (data.status === "error") toast.error(t("albumEditor.aiError"));
          }
        }
      } catch {
        /* noop */
      }
    }, 2500);
    return () => clearInterval(interval);
  }, [processing, id, loadAlbum, t]);

  const save = async (opts = {}) => {
    const { silent = false } = opts;
    const result = await saver.save();
    if (!silent) {
      if (result === "saved") toast.success(t("common.saved"));
      else if (result !== "conflict") toast.error(result === "locked" ? t("albumEditor.lockedError") : t("albumEditor.saveOffline"));
    } else if (result === "locked") {
      toast.error(t("albumEditor.lockedError"));
    } else if (result === "failed") {
      toast.error(t("albumEditor.saveOffline"));
    }
    return result === "saved";
  };

  const goToOrder = async () => {
    // Auto-save only runs every 2 minutes (or on a manual Save click) —
    // without an explicit save here, a page deletion (or any other edit)
    // made right before clicking "Order Album" was still sitting only in
    // this component's local state, never sent to the server. The order
    // page then fetched "fresh" data that was genuinely still the old,
    // pre-edit version, since the edit itself had never been saved yet —
    // showing as a stale page count that never seemed to update.
    // The PDF is made from the saved album: never go on to the order with
    // edits that didn't reach the server.
    // Already ordered: nothing to save (it's locked), the other version
    // (printed book or PDF) can still be ordered.
    if (album?.was_ordered) return nav(`/order/${id}`);
    if (!(await save({ silent: true }))) return;
    nav(`/order/${id}`);
  };

  const updateItemById = (pageIdx, itemId, patch) => {
    // Resizing a photo frame: a width or height close to another frame's
    // on the spread snaps to it, and both are marked (see sizeMatch). The
    // edge alignment below then leaves that axis alone.
    const sizeLock = { w: false, h: false };
    const resized = album?.pages?.[pageIdx]?.items?.find((it) => it.id === itemId);
    // Resizing from a side or another corner (x, y, w and h together): the
    // same help — same size as another photo, pulled edge lined up with a
    // guide line. Not for a turned frame (its edges aren't the page's).
    let sideGuides = null;
    const turned = resized && (resized.frame_rotation || (resized.type !== "photo" && resized.rotation));
    if (resized && !turned && patch.slot === undefined && [patch.x, patch.y, patch.w, patch.h].every((v) => v !== undefined)) {
      const siblings = album.pages[pageIdx].items.filter((it) => it.id !== itemId && it.w != null && it.h != null);
      const frames = resized.type === "photo" ? spreadPhotoFrames(album.pages, pageIdx, itemId) : null;
      const r = snapSideResize(resized, patch, siblings, frames);
      patch = { ...patch, ...r.patch };
      sideGuides = { x: r.guideX, y: r.guideY };
      setSizeMatch(r.matches.length ? { itemId, pageIdx, matches: r.matches } : null);
    }
    if (resized?.type === "photo" && patch.w !== undefined && patch.h !== undefined && patch.x === undefined && patch.y === undefined) {
      const s = snapToSameSize(patch.w, patch.h, spreadPhotoFrames(album.pages, pageIdx, itemId), {
        maxW: 1 - (resized.x ?? 0),
        maxH: 1 - (resized.y ?? 0),
      });
      patch = { ...patch, w: s.w, h: s.h };
      sizeLock.w = s.snappedW;
      sizeLock.h = s.snappedH;
      setSizeMatch(s.matches.length ? { itemId, pageIdx, matches: s.matches } : null);
    }
    // Moving an item: equal spacing (margins, spaces between items, see
    // spacingGuides) competes with edge/centre alignment; the closer wins,
    // and the equal spaces are marked while it moves.
    const moveSnap = {};
    if (resized && patch.x !== undefined && patch.y !== undefined && patch.w === undefined && patch.h === undefined) {
      const others = album.pages[pageIdx].items.filter((it) => it.id !== itemId && it.w != null && it.h != null);
      const w = resized.w ?? 0;
      const h = resized.h ?? 0;
      const marks = [];
      for (const [axis, pos, size, cross, crossSize] of [["x", patch.x, w, patch.y, h], ["y", patch.y, h, patch.x, w]]) {
        const align = computeAlignSnap(pos, size, others, axis);
        const spacing = spacingSnap(pos, size, cross, crossSize, others, axis);
        if (spacing && (align.guide === null || spacing.diff <= Math.abs(align.value - pos) + 1e-9)) {
          const sameAsAlign = align.guide !== null && Math.abs(align.value - spacing.value) < 1e-9;
          moveSnap[axis] = { value: spacing.value, guide: sameAsAlign ? align.guide : null };
          marks.push(...spacing.marks);
        }
      }
      setSpacingMarks(marks.length ? { pageIdx, marks } : null);
    }
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      const pageItems = newPages[pageIdx].items;
      const siblings = pageItems.filter((it) => it.id !== itemId);
      let guideX = null, guideY = null;
      const items = pageItems.map((it) => {
        if (it.id !== itemId) return it;
        const updatedPatch = { ...patch };
        const currentW = updatedPatch.w ?? it.w ?? 0;
        const currentH = updatedPatch.h ?? it.h ?? 0;
        // A frame placed by the editor itself (with its slot, e.g. "show the
        // whole photo") goes exactly where it's put: no snapping.
        const placed = patch.slot !== undefined;
        // A side or corner pulled (x and w together): the far side stays
        // exactly where it is, so no snapping that would move it.
        const edgeResized = patch.w !== undefined || patch.h !== undefined;
        if (updatedPatch.x !== undefined && !placed && !edgeResized) {
          const s = moveSnap.x ?? computeAlignSnap(updatedPatch.x, currentW, siblings, "x");
          updatedPatch.x = s.value;
          guideX = s.guide;
        }
        if (updatedPatch.y !== undefined && !placed && !edgeResized) {
          const s = moveSnap.y ?? computeAlignSnap(updatedPatch.y, currentH, siblings, "y");
          updatedPatch.y = s.value;
          guideY = s.guide;
        }
        // Resizing (dragging the corner handle) only ever changes w/h, not
        // x/y — the item's top-left corner stays put, so this checks
        // whether the *moving* edge (x+w or y+h) lines up with a sibling's
        // edge/center instead, using the same guide-line mechanism as a
        // move.
        // A size taken from another photo (sizeLock) isn't moved for an
        // alignment, but its guide line shows when the edge also lines up.
        if (updatedPatch.w !== undefined && updatedPatch.x === undefined) {
          const s = computeResizeAlignSnap(it.x ?? 0, updatedPatch.w, siblings, "x");
          if (!sizeLock.w) updatedPatch.w = s.value;
          guideX = !sizeLock.w || Math.abs(s.value - updatedPatch.w) < 1e-6 ? s.guide : null;
        }
        if (updatedPatch.h !== undefined && updatedPatch.y === undefined) {
          const s = computeResizeAlignSnap(it.y ?? 0, updatedPatch.h, siblings, "y");
          if (!sizeLock.h) updatedPatch.h = s.value;
          guideY = !sizeLock.h || Math.abs(s.value - updatedPatch.h) < 1e-6 ? s.guide : null;
        }
        if (it.type === "photo" && it.slot && patch.slot === undefined) {
          const moved = { ...it, ...updatedPatch };
          if (updatedPatch.w !== undefined || updatedPatch.h !== undefined) {
            // Resized by hand: the new frame becomes its area.
            updatedPatch.slot = { x: moved.x, y: moved.y, w: moved.w, h: moved.h };
          } else if (updatedPatch.x !== undefined || updatedPatch.y !== undefined) {
            // Moved: the area follows.
            updatedPatch.slot = { ...it.slot, x: it.slot.x + (moved.x - it.x), y: it.slot.y + (moved.y - it.y) };
          }
        }
        return { ...it, ...updatedPatch };
      });
      if (sideGuides) ({ x: guideX, y: guideY } = sideGuides);
      newPages[pageIdx] = { ...newPages[pageIdx], items, align_guide_x: guideX, align_guide_y: guideY };
      return { ...prev, pages: newPages };
    });
    setSelected((prev) => (prev && prev.item?.id === itemId ? { ...prev, item: { ...prev.item, ...patch } } : prev));
  };

  const { updateCover, updateCoverTitle, updateAlbumTitle, updateCoverItem, duplicateCoverItem, reorderCoverItem, addCoverText, addSpineText, addCoverShape, addCoverImage, addCoverDrawing, makeCoverSilhouette, undoCoverSilhouette, removeCoverItem, clearSpineZone } =
    makeCoverEditingActions({ setAlbum, albumId: id, coverSel, setCoverSel });

  const deleteItemById = (pageIdx, itemId) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      newPages[pageIdx] = {
        ...newPages[pageIdx],
        items: newPages[pageIdx].items.filter((it) => it.id !== itemId),
      };
      return { ...prev, pages: newPages };
    });
    setSelected((prev) => (prev && prev.item?.id === itemId ? null : prev));
    setCropMode(false);
  };

  const swapItemsAcrossPages = (srcPageIdx, srcItemId, tgtPageIdx, tgtItemId) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      const srcItems = newPages[srcPageIdx].items;
      const tgtItems = srcPageIdx === tgtPageIdx ? srcItems : newPages[tgtPageIdx].items;
      const a = srcItems.find((it) => it.id === srcItemId);
      const b = tgtItems.find((it) => it.id === tgtItemId);
      if (!a || !b) return prev;
      const photoOf = (photoId) => prev.photos?.find((p) => p.id === photoId);
      const swapFields = (it, other) => ({
        ...it,
        photo_id: other.photo_id,
        focal_x: other.focal_x,
        focal_y: other.focal_y,
        scale: other.scale,
        rotation: other.rotation,
        crop: !!other.crop,
        crop_region: other.crop_region || null,
        // In this frame's slot, showing what it showed (see placeInSlot).
        ...placeInSlot(other, it.slot || { x: it.x, y: it.y, w: it.w, h: it.h }, photoOf(other.photo_id), prev.orientation),
      });
      if (srcPageIdx === tgtPageIdx) {
        newPages[srcPageIdx] = {
          ...newPages[srcPageIdx],
          items: srcItems.map((it) => {
            if (it.id === srcItemId) return swapFields(it, b);
            if (it.id === tgtItemId) return swapFields(it, a);
            return it;
          }),
        };
      } else {
        newPages[srcPageIdx] = { ...newPages[srcPageIdx], items: srcItems.map((it) => (it.id === srcItemId ? swapFields(it, b) : it)) };
        newPages[tgtPageIdx] = { ...newPages[tgtPageIdx], items: tgtItems.map((it) => (it.id === tgtItemId ? swapFields(it, a) : it)) };
      }
      return { ...prev, pages: newPages };
    });
    const target = album?.pages?.[tgtPageIdx]?.items.find((it) => it.id === tgtItemId);
    toast.success(t(target?.photo_id ? "albumEditor.picturesSwapped" : "albumEditor.photoMoved"));
  };

  // Global so a swap can be started on one page and completed on another —
  // click "Swap" (or double-click a photo) to mark it as the source, then
  // click any other photo anywhere in the book to complete the swap.
  const [swapSource, setSwapSource] = useState(null); // { pageIdx, itemId } | null
  // While a photo frame is resized: the frames it now shares a size with.
  const [sizeMatch, setSizeMatch] = useState(null); // { itemId, pageIdx, matches: [{ id, pageIndex, kind }] } | null
  // While an item is moved: the equal spaces to mark (see spacingGuides).
  const [spacingMarks, setSpacingMarks] = useState(null); // { pageIdx, marks: [{ axis, from, to, at }] } | null
  const [placingPhotoId, setPlacingPhotoId] = useState(null); // gallery photo armed for click-to-place
  // Photos chosen one by one in the gallery for new pages, in that order
  // (null: not choosing).
  const [pickedIds, setPickedIds] = useState(null);
  const [addingPages, setAddingPages] = useState(false);
  const togglePicked = (photoId) =>
    setPickedIds((prev) => (prev || []).includes(photoId) ? prev.filter((x) => x !== photoId) : [...(prev || []), photoId]);
  // The chosen photos laid out on new pages, in the order chosen (by the
  // server, like the automatic layout), added at the end of the album —
  // undoable like any edit — and shown.
  const addPickedPages = async () => {
    if (!pickedIds?.length) return;
    setAddingPages(true);
    try {
      const { data } = await api.post(`/albums/${id}/pages-from-photos`, { photo_ids: pickedIds });
      const newPages = data.pages || [];
      const start = (album?.pages || []).length;
      if (start + newPages.length > MAX_ALBUM_PAGES) {
        toast.error(t("albumEditor.pickedTooMany", { max: MAX_ALBUM_PAGES }));
        return;
      }
      setAlbum((prev) => (prev ? { ...prev, pages: [...(prev.pages || []), ...newPages] } : prev));
      setPickedIds(null);
      setSelected(null);
      toast.success(t("albumEditor.pickedAdded", { count: newPages.length }));
      setTimeout(() => {
        bookRef.current?.goTo(viewForPage(start));
        document.querySelector('[data-tour="book"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 50);
    } catch (err) {
      toast.error(err?.response?.data?.detail || t("albumEditor.pickedFailed"));
    } finally {
      setAddingPages(false);
    }
  };

  // A click anywhere outside the book and its tools (or Escape) clears
  // the selection — page item or cover piece.
  const clearSelection = useCallback(() => {
    setSelected(null);
    setCropMode(false);
    setCoverSel(null);
  }, []);
  useDeselectOutside(!!(selected || coverSel), clearSelection);

  // Escape cancels a swap/move in progress.
  useEffect(() => {
    if (!swapSource) return;
    const onKey = (e) => e.key === "Escape" && setSwapSource(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [swapSource]);

  // The photo marked for a swap goes, frame and all, to a free spot of a
  // page (centered on `point`, kept inside the page): moving a photo to
  // another page, or elsewhere on its own.
  const moveItemToPage = (srcPageIdx, itemId, tgtPageIdx, point) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const item = prev.pages[srcPageIdx]?.items.find((it) => it.id === itemId);
      if (!item || !prev.pages[tgtPageIdx]) return prev;
      const clamp = (v, max) => Math.min(Math.max(v, 0), Math.max(0, max));
      const moved = {
        ...item,
        x: clamp(point.x - item.w / 2, 1 - item.w),
        y: clamp(point.y - item.h / 2, 1 - item.h),
        slot: undefined,
      };
      const newPages = [...prev.pages];
      newPages[srcPageIdx] = { ...newPages[srcPageIdx], items: newPages[srcPageIdx].items.filter((it) => it.id !== itemId) };
      newPages[tgtPageIdx] = { ...newPages[tgtPageIdx], items: [...newPages[tgtPageIdx].items, moved] };
      return { ...prev, pages: newPages };
    });
    setSelected(null);
    toast.success(t(tgtPageIdx === srcPageIdx ? "albumEditor.photoMoved" : "albumEditor.itemMoved"));
  };

  // "Duplicate" (photo or text): a copy just below-right of the original,
  // kept on the page, and selected.
  const duplicateItem = (pageIdx, itemId) => {
    const item = album?.pages?.[pageIdx]?.items.find((it) => it.id === itemId);
    if (!item) return;
    const copy = {
      ...JSON.parse(JSON.stringify(item)),
      id: cryptoRandom(),
      x: Math.min((item.x || 0) + 0.03, Math.max(0, 1 - item.w)),
      y: Math.min((item.y || 0) + 0.03, Math.max(0, 1 - item.h)),
      slot: undefined,
    };
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      newPages[pageIdx] = { ...newPages[pageIdx], items: [...newPages[pageIdx].items, copy] };
      return { ...prev, pages: newPages };
    });
    setCropMode(false);
    setSelected({ pageIdx, item: copy });
  };

  // An item (photo or text) dragged and released over another page: it
  // moves there, centered where it was dropped.
  const moveItemAcross = (srcPageIdx, itemId, clientX, clientY) => {
    const pageEl = document
      .elementsFromPoint(clientX, clientY)
      .find((el) => el.hasAttribute("data-tour-page"));
    if (!pageEl) return;
    const tgtPageIdx = Number(pageEl.getAttribute("data-tour-page"));
    if (!Number.isInteger(tgtPageIdx) || tgtPageIdx === srcPageIdx) return;
    const r = pageEl.getBoundingClientRect();
    moveItemToPage(srcPageIdx, itemId, tgtPageIdx, { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height });
  };

  // (pageIdx, itemId): a photo or an empty frame clicked; (pageIdx, null,
  // point): an empty spot of a page clicked; (…, null) alone: cancel.
  const handleSwapAction = (pageIdx, itemId, point) => {
    if (itemId === null) {
      if (swapSource && point) moveItemToPage(swapSource.pageIdx, swapSource.itemId, pageIdx, point);
      setSwapSource(null);
      return;
    }
    if (!swapSource) {
      setSwapSource({ pageIdx, itemId });
      return;
    }
    if (swapSource.pageIdx === pageIdx && swapSource.itemId === itemId) {
      setSwapSource(null); // clicked the same photo again — cancel
      return;
    }
    swapItemsAcrossPages(swapSource.pageIdx, swapSource.itemId, pageIdx, itemId);
    setSwapSource(null);
  };

  // Moves an item one step forward (toward the top) or backward (toward
  // the bottom) in the stacking order — items later in the array render on
  // top of earlier ones.
  const reorderItemLayer = (pageIdx, itemId, direction) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const items = [...prev.pages[pageIdx].items];
      const idx = items.findIndex((it) => it.id === itemId);
      if (idx === -1) return prev;
      const newIdx = direction === "forward" ? Math.min(idx + 1, items.length - 1) : Math.max(idx - 1, 0);
      if (newIdx === idx) return prev;
      const [moved] = items.splice(idx, 1);
      items.splice(newIdx, 0, moved);
      const newPages = [...prev.pages];
      newPages[pageIdx] = { ...newPages[pageIdx], items };
      return { ...prev, pages: newPages };
    });
  };

  // Reflows a page onto the chosen layout: existing photos (their content —
  // photo, zoom, focal point, rotation) move into the new pattern's slots in
  // order, and any extra slots the pattern needs become empty frames. If the
  // page already has more photos than the pattern has slots, the extra ones
  // are left exactly where they were rather than dropped.
  // Removes a whole page — any photos placed on it simply become
  // unplaced again (they're still part of the curated set and reappear in
  // "All your photos" below, since that gallery derives what's "placed"
  // from album.pages at render time; nothing extra to clean up there).
  // Page 0 (the very first interior page) isn't specially protected here —
  // any interior page can go, since the actual cover/title lives in its
  // own separate CoverFrontPage, not in this array.
  const deletePage = (pageIdx) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = prev.pages.filter((_, i) => i !== pageIdx);
      return { ...prev, pages: newPages };
    });
    setSelected(null);
  };

  // Appends one new, empty page (a single photo slot, ready to drag a
  // photo from "All your photos" onto) — for when album.pages is shorter
  // than the page count the person actually chose and paid for (e.g. after
  // deleting some, or if the AI fell short — see pages_below_target).
  // No page past MAX_ALBUM_PAGES (the server refuses it too).
  const atPageLimit = () => {
    if ((album?.pages || []).length < MAX_ALBUM_PAGES) return false;
    toast.error(t("albumEditor.pageLimit", { count: MAX_ALBUM_PAGES }));
    return true;
  };

  const addBlankPage = () => {
    if (atPageLimit()) return;
    setAlbum((prev) => {
      if (!prev) return prev;
      const template = fullPageTemplate(prev.orientation);
      const slot = template.slots[0];
      const newPage = {
        id: cryptoRandom(),
        layout: template.name,
        items: [
          {
            id: cryptoRandom(),
            type: "photo",
            photo_id: null,
            focal_x: 0.5,
            focal_y: 0.5,
            scale: 1,
            rotation: 0,
            ...slot,
          },
        ],
      };
      // Inserted right after whichever double-page spread is currently
      // showing (same "Double-page N" → pages-array-index math used by
      // "Change total page count" below), rather than always tacked onto
      // the very end — so it lands right where the person's actually
      // looking, not somewhere they have to go hunt for afterward.
      const insertAt = Math.min(prev.pages.length, spreadNumberToPageCount(pageIndex + 1));
      const newPages = [...prev.pages.slice(0, insertAt), newPage, ...prev.pages.slice(insertAt)];
      return { ...prev, pages: newPages };
    });
  };

  // The "+" next to a page: a new, completely blank page right after it.
  // The other pages (and their layouts) stay exactly as they are; photos
  // or a layout can then be put on it like on any page.
  const insertBlankPageAfter = (pageIdx) => {
    if (atPageLimit()) return;
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPage = { id: cryptoRandom(), layout: "blank", items: [] };
      const at = Math.min(prev.pages.length, pageIdx + 1);
      return { ...prev, pages: [...prev.pages.slice(0, at), newPage, ...prev.pages.slice(at)] };
    });
    setSelected(null);
    toast.success(t("albumEditor.pageAdded"));
  };

  // Changes the album's total page count after the fact (e.g. 150 → 100)
  // without re-running curation — the backend re-flows every photo already
  // on the pages being touched into a denser or sparser layout, keeping
  // the first `keepFirstPages` pages (title page, plus anything already
  // hand-edited) completely untouched.
  const handleRepackPages = async ({ targetPages, keepFirstPages }) => {
    if (!album) return;
    if (targetPages > MAX_ALBUM_PAGES) {
      toast.error(t("albumEditor.pageLimit", { count: MAX_ALBUM_PAGES }));
      return;
    }
    setRepacking(true);
    try {
      // The pages are rebuilt from the saved album: edits here go first.
      if ((await saver.save()) === "conflict") return;
      const { data } = await api.post(`/albums/${album.id}/repack-pages`, {
        target_pages: targetPages,
        keep_first_pages: keepFirstPages,
      });
      toast.success(t("albumEditor.resizedToast", { count: data.pages }));
      setShowRepackForm(false);
      await loadAlbum();
    } catch (err) {
      toast.error(err?.response?.data?.detail || t("albumEditor.resizeError"));
    } finally {
      setRepacking(false);
    }
  };

  const applyLayoutToPage = (pageIdx, patternName) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      // Templates drawn for this album's page orientation (see layoutPatterns).
      const pattern = layoutTemplates(prev.orientation)[patternName];
      if (!pattern) return prev;
      const existingItems = prev.pages[pageIdx].items || [];
      const existingPhotos = existingItems.filter((it) => it.type === "photo");
      const otherItems = existingItems.filter((it) => it.type !== "photo");
      const reflowedPhotos = pattern.slots.map((slot, i) => {
        const existing = existingPhotos[i];
        if (existing) {
          const photo = prev.photos?.find((p) => p.id === existing.photo_id);
          // A cropped or zoomed photo keeps the part it showed (see placeInSlot).
          return { ...existing, ...placeInSlot(existing, slot, photo, prev.orientation) };
        }
        return {
          slot,
          id: cryptoRandom(),
          type: "photo",
          photo_id: null,
          focal_x: 0.5,
          focal_y: 0.5,
          scale: 1,
          rotation: 0,
          ...slot,
        };
      });
      const leftoverPhotos = existingPhotos.slice(pattern.slots.length); // kept untouched if the new layout has fewer slots
      const newPages = [...prev.pages];
      newPages[pageIdx] = { ...newPages[pageIdx], layout: patternName, items: [...reflowedPhotos, ...leftoverPhotos, ...otherItems] };
      return { ...prev, pages: newPages };
    });
  };

  // "Brighten" on a dark photo: the server makes a lighter copy at full
  // resolution (so the PDF prints it sharp), which takes the frame's place
  // with the same framing; level null puts the original back.
  const [brighteningItemId, setBrighteningItemId] = useState(null);
  const brightenPhoto = async (pageIdx, itemId, level) => {
    const item = album?.pages?.[pageIdx]?.items?.find((it) => it.id === itemId);
    const photo = album?.photos?.find((p) => p.id === item?.photo_id);
    if (!photo) return;
    let target = level === null ? album.photos.find((p) => p.id === photo.derived_from) : null;
    if (level !== null) {
      setBrighteningItemId(itemId);
      try {
        ({ data: target } = await api.post(`/albums/${id}/photos/${photo.id}/brighten`, null, { params: { level } }));
        rememberPhotoLinks([target]);
      } catch {
        toast.error(t("albumEditor.brightenFailed"));
        return;
      } finally {
        setBrighteningItemId(null);
      }
    }
    if (!target) return;
    setAlbum((prev) => {
      if (!prev) return prev;
      const photos = prev.photos.some((p) => p.id === target.id) ? prev.photos : [...prev.photos, target];
      const pages = prev.pages.map((pg, i) =>
        i !== pageIdx ? pg : { ...pg, items: pg.items.map((it) => (it.id === itemId ? { ...it, photo_id: target.id } : it)) }
      );
      return { ...prev, photos, pages };
    });
  };

  const replacePhotoInItem = (pageIdx, itemId, photoId) => {
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      const photo = prev.photos?.find((p) => p.id === photoId);
      newPages[pageIdx] = {
        ...newPages[pageIdx],
        items: newPages[pageIdx].items.map((it) =>
          it.id === itemId
            ? {
                ...it,
                ...fitItemToPhoto(it, photo, prev.orientation),
                photo_id: photoId,
                // Centred on the face found in it, if any (the crop rule
                // relies on it to never cut a face).
                focal_x: photo?.ai_focal_x ?? 0.5,
                focal_y: photo?.ai_focal_y ?? 0.5,
                scale: 1,
                crop: false,
                crop_region: null,
              }
            : it
        ),
      };
      return { ...prev, pages: newPages };
    });
  };

  const addPhotoAt = (pageIdx, photoId, box) => {
    const photo = album?.photos?.find((p) => p.id === photoId);
    const newItem = {
      id: cryptoRandom(),
      type: "photo",
      photo_id: photoId,
      focal_x: 0.5,
      focal_y: 0.5,
      scale: 1,
      ...fitItemToPhoto(box, photo, album?.orientation),
    };
    setAlbum((prev) => {
      if (!prev) return prev;
      const newPages = [...prev.pages];
      newPages[pageIdx] = { ...newPages[pageIdx], items: [...newPages[pageIdx].items, newItem] };
      return { ...prev, pages: newPages };
    });
    setSelected({ pageIdx, item: newItem });
    toast.success(t("albumEditor.pictureAdded"));
  };

  const [placingText, setPlacingText] = useState(false);
  // Step-by-step guide: opens by itself the first time an album is ready.
  const tour = useGuidedTour({
    id: "editor",
    prefix: "tour.editor",
    steps: EDITOR_TOUR,
    autoStart: Boolean(album && !processing && !album.was_ordered && (album.pages || []).length > 0),
    context: {
      // Book views: 0 is the cover alone, then [blank, page 0], [page 1, page 2]…
      showCover: () => {
        setSelected(null);
        bookRef.current?.goTo(0);
      },
      showFirstPage: () => {
        setSelected(null);
        bookRef.current?.goTo(1);
      },
      // The first real photo of the album, selected so its toolbar shows.
      showPhoto: () => {
        const pages = album?.pages || [];
        for (let p = 0; p < pages.length; p++) {
          const item = (pages[p].items || []).find((it) => it.type === "photo" && it.photo_id);
          if (item) {
            bookRef.current?.goTo(Math.floor((p + 3) / 2));
            setCropMode(false);
            setCoverSel(null);
            setSelected({ pageIdx: p, item });
            return;
          }
        }
        bookRef.current?.goTo(2);
      },
    },
  });
  const [autoEditItemId, setAutoEditItemId] = useState(null);

  const placeTextAt = (pageIdx, box) => {
    const newItem = {
      id: cryptoRandom(),
      type: "text",
      content: t("albumEditor.yourCaption"),
      x: box.x,
      y: box.y,
      w: 0.5,
      h: 0.08,
      font: "'Cormorant Garamond', serif",
      color: "#1A1A17",
      font_size: 24,
    };
    setAlbum((prev) => {
      const newPages = [...prev.pages];
      newPages[pageIdx] = { ...newPages[pageIdx], items: [...newPages[pageIdx].items, newItem] };
      return { ...prev, pages: newPages };
    });
    setSelected({ pageIdx, item: newItem });
    setPlacingText(false);
    setAutoEditItemId(newItem.id);
  };

  const removeSelected = () => {
    if (!selected) return;
    const { pageIdx, item } = selected;
    const newPages = [...album.pages];
    newPages[pageIdx] = {
      ...newPages[pageIdx],
      items: newPages[pageIdx].items.filter((it) => it.id !== item.id),
    };
    setAlbum({ ...album, pages: newPages });
    setSelected(null);
  };

  const reorderPhotoSequence = (newPhotoIdSequence) => {
    const newPages = [];
    let idx = 0;
    for (const p of album.pages) {
      const newItems = p.items.map((it) => {
        // Empty frames aren't in the tray: they keep their place, empty.
        if (it.type !== "photo" || !it.photo_id) return it;
        const newPhotoId = newPhotoIdSequence[idx] ?? it.photo_id;
        idx += 1;
        return { ...it, photo_id: newPhotoId };
      });
      newPages.push({ ...p, items: newItems });
    }
    setAlbum({ ...album, pages: newPages });
  };

  // From "Rearrange the photos": to the double page holding the n-th
  // photo of the album, with that photo selected.
  const showPhotoAt = (seqIndex) => {
    const pages = album?.pages || [];
    let n = 0;
    for (let p = 0; p < pages.length; p++) {
      for (const item of pages[p].items || []) {
        if (item.type !== "photo" || !item.photo_id) continue;
        if (n++ === seqIndex) {
          // Book views: 0 is the cover alone, then [blank, page 0], [page 1, page 2]…
          bookRef.current?.goTo(Math.floor((p + 3) / 2));
          setCropMode(false);
          setCoverSel(null);
          setSelected({ pageIdx: p, item });
          document.querySelector('[data-tour="book"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
          return;
        }
      }
    }
  };

  const photoSequence = () => {
    const seq = [];
    for (const p of album?.pages || []) {
      for (const it of p.items || []) {
        if (it.type === "photo" && it.photo_id) seq.push(it.photo_id);
      }
    }
    return seq;
  };

  // ==========================================
  // RENDU : ÉCRAN DE CHARGEMENT DE L'IA
  // ==========================================
  if (!album) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[color:var(--editor-canvas)]">
        <p className="eyebrow animate-slow-pulse">{t("albumEditor.loadingAlbum")}</p>
      </div>
    );
  }

  if (processing) {
    return <ProcessingScreen title={album.title} />;
  }

  // ==========================================
  // RENDU : ÉDITEUR D'ALBUM PRINCIPAL
  // ==========================================
  const albumOrientation = album?.orientation || "portrait";
  const albumTemplate = getTemplate();

  return (
    // Fonts tried out in a list aren't added to the undo history.
    <HistoryPreviewContext.Provider value={albumHistory.withoutHistory}>
    <main className="min-h-screen bg-[color:var(--editor-canvas)] pt-16 pb-16 relative">
      <div className="absolute inset-0 grain pointer-events-none" />

      <div className="max-w-[1600px] mx-auto px-4 md:px-8 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6 items-start">
        {/* Zone du Livre */}
        <div className="flex flex-col items-center pt-2">
          {!album.was_ordered && (
            <div className="w-full max-w-2xl mb-2">
              <button
                onClick={backToPhotos}
                data-testid="editor-back-to-photos"
                data-tour="back-to-photos"
                className="inline-flex items-center gap-2 text-xs font-semibold tracking-widest uppercase text-[color:var(--muted)] hover:text-[color:var(--ink)] transition-colors"
              >
                <ChevronLeft size={14} /> {t("albumEditor.backToPhotos")}
              </button>
            </div>
          )}
          <div className="w-full max-w-2xl mb-4 flex items-center justify-between">
            <h1 className="font-serif-display text-2xl truncate">{album.title}</h1>
            <TourHelpButton onClick={tour.start} className="shrink-0 ml-4" />
          </div>
          {album.was_ordered && (
            <div className="w-full max-w-2xl mb-4 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
              {t("albumEditor.orderedBanner")}
            </div>
          )}
          {album.admin_editing && (
            <div className="w-full max-w-2xl mb-4 text-xs text-[color:var(--paper)] bg-[color:var(--ink)] rounded px-3 py-2" data-testid="editor-admin-banner">
              {t("albumEditor.adminBanner")}
            </div>
          )}
          {album.unplaced_added > 0 && unplacedDismissedAt !== album.unplaced_added_at && !album.was_ordered && (
            <div className="w-full max-w-2xl mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" data-testid="editor-unplaced">
              <span>{t("albumEditor.unplacedPhotos", { count: album.unplaced_added, pages: (album.pages || []).length })}</span>
              <span className="flex gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowRepackForm(true);
                    document.querySelector(`[data-tour="page-nav"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                  }}
                  className="text-xs font-semibold tracking-widest uppercase underline underline-offset-4"
                >
                  {t("albumEditor.changePageCount")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnplacedDismissedAt(album.unplaced_added_at);
                    try {
                      localStorage.setItem(`everbook_unplaced_seen_${id}`, album.unplaced_added_at);
                    } catch {
                      /* storage unavailable */
                    }
                  }}
                  className="text-xs font-semibold tracking-widest uppercase text-[color:var(--muted)] hover:text-[color:var(--ink)]"
                >
                  {t("albumEditor.gotIt")}
                </button>
              </span>
            </div>
          )}
          {swapSource && (
            <div className="w-full max-w-2xl mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[color:var(--ink)] bg-coral/10 border border-coral/40 rounded px-3 py-2" role="status" data-testid="editor-swap-banner">
              <span>{t("albumEditor.swapBanner")}</span>
              <button
                type="button"
                onClick={() => setSwapSource(null)}
                className="text-xs font-semibold tracking-widest uppercase underline underline-offset-4"
                data-testid="editor-swap-cancel"
              >
                {t("common.cancel")}
              </button>
            </div>
          )}
          {!saver.online && (
            <div className="w-full max-w-2xl mb-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="status" data-testid="editor-offline">
              {t("albumEditor.offlineBanner")}
            </div>
          )}
          {saver.status === "conflict" && (
            <div className="w-full max-w-2xl mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" role="alert" data-testid="editor-conflict">
              <span>{t("albumEditor.conflict.body")}</span>
              <span className="flex gap-4">
                <button
                  type="button"
                  onClick={() => loadAlbum({ force: true })}
                  className="text-xs font-semibold tracking-widest uppercase underline underline-offset-4"
                  data-testid="editor-conflict-load"
                >
                  {t("albumEditor.conflict.loadLatest")}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const result = await saver.keepMine();
                    if (result === "saved") toast.success(t("common.saved"));
                    else if (result !== "conflict") toast.error(t("albumEditor.saveOffline"));
                  }}
                  className="text-xs font-semibold tracking-widest uppercase text-[color:var(--muted)] hover:text-[color:var(--ink)]"
                  data-testid="editor-conflict-keep"
                >
                  {t("albumEditor.conflict.keepMine")}
                </button>
              </span>
            </div>
          )}
          {saver.recovered && !album.was_ordered && (
            <div className="w-full max-w-2xl mb-4 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2" data-testid="editor-recovered">
              <span>{t("albumEditor.recovered.body")}</span>
              <span className="flex gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setAlbum((prev) => ({ ...prev, ...saver.recovered }));
                    saver.clearRecovered();
                  }}
                  className="text-xs font-semibold tracking-widest uppercase underline underline-offset-4"
                  data-testid="editor-recovered-restore"
                >
                  {t("albumEditor.recovered.restore")}
                </button>
                <button type="button" onClick={saver.dismissRecovered} className="text-xs font-semibold tracking-widest uppercase text-[color:var(--muted)] hover:text-[color:var(--ink)]">
                  {t("albumEditor.recovered.dismiss")}
                </button>
              </span>
            </div>
          )}
          {/* Fewer pages than chosen: the photos left once duplicates and
              bursts are removed don't fill them (each page holds at least
              one). Up top, where it's seen right after the layout. */}
          {!album.was_ordered && album.target_pages && (album.pages || []).length < album.target_pages && (
            <div className="w-full max-w-2xl mb-4 text-xs leading-relaxed text-amber-900 bg-amber-50 border border-amber-300 rounded px-3 py-2.5" data-testid="editor-pages-short">
              <p className="font-semibold">
                {t("albumEditor.pagesShortTitle", { count: (album.pages || []).length, target: album.target_pages })}
              </p>
              <p className="mt-0.5">
                {t("albumEditor.pagesShortBody", { count: album.target_pages - (album.pages || []).length })}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => document.querySelector('[data-tour="add-photos"]')?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="inline-flex items-center gap-1 bg-[color:var(--coral)] text-[color:var(--paper)] px-2.5 py-1 hover:brightness-110 transition-all"
                  data-testid="editor-pages-short-add-photos"
                >
                  <Plus size={12} /> {t("albumEditor.addPhotosButton")}
                </button>
                <button
                  type="button"
                  onClick={addBlankPage}
                  data-testid={TID.editorAddPage}
                  className="inline-flex items-center gap-1 border border-amber-400 px-2.5 py-1 hover:bg-amber-100 transition-colors"
                >
                  {t("albumEditor.addBlankPage")}
                </button>
              </div>
            </div>
          )}
          <div className="w-full max-w-2xl mb-4 text-xs text-[color:var(--muted)] bg-[color:var(--editor-canvas)] border border-[color:var(--border-soft)] rounded px-3 py-2">
            {t("albumEditor.previewQualityNote")}
          </div>

          <div data-tour="book" className="w-full flex flex-col items-center">
          <BookRenderer
            album={album}
            template={albumTemplate}
            orientation={albumOrientation}
            bookRef={bookRef}
            onSelectItem={(pageIdx, item) => {
              setSelected(item ? { pageIdx, item } : null);
              setCropMode(false);
              setCoverSel(null);
            }}
            onUpdateItem={updateItemById}
            onDeleteItem={deleteItemById}
            swapSourceItemId={swapSource?.itemId}
            sizeMatch={sizeMatch}
            spacingMarks={spacingMarks}
            onItemDragEnd={() => {
              setSizeMatch(null);
              setSpacingMarks(null);
            }}
            onSwapAction={handleSwapAction}
            onAddPhotoAt={addPhotoAt}
            onReplacePhoto={replacePhotoInItem}
            onReorderLayer={reorderItemLayer}
            onMoveItemAcross={moveItemAcross}
            onDuplicateItem={duplicateItem}
            onBrighten={brightenPhoto}
            brighteningItemId={brighteningItemId}
            onApplyLayout={applyLayoutToPage}
            onDeletePage={deletePage}
            onInsertPageAfter={insertBlankPageAfter}
            placingPhotoId={placingPhotoId}
            onPhotoPlaced={() => setPlacingPhotoId(null)}
            selectedId={selected?.item?.id}
            cropMode={cropMode}
            onEnterCrop={(itemId) => setCropMode(true)}
            onExitCrop={() => setCropMode(false)}
            placingText={placingText}
            onPlaceText={placeTextAt}
            onPlaceCoverText={(where, at) => {
              // The one "Add text": a click on the cover, the back cover or
              // the spine adds the text there, as on a page.
              setPlacingText(false);
              setSelected(null);
              if (where === "spine") {
                if (!addSpineText(album.cover || {})) toast.error(t("coverPanel.spineFull"));
              } else {
                addCoverText(undefined, where, at);
              }
            }}
            onStartAddText={() => setPlacingText(true)}
            autoEditItemId={autoEditItemId}
            onTextEditHandled={() => setAutoEditItemId(null)}
            onFlip={(p) => {
              setPageIndex(p);
              if (p !== 0) setCoverSel(null);
            }}
            coverImageUrl={album.cover_image_path ? coverImageUrl(id, 0) : null}
            coverSel={coverSel}
            onSelectCover={(side = "front") => { setSelected(null); setCoverSel({ mode: "cover", side }); }}
            onSelectCoverTitle={() => { setSelected(null); setCoverSel({ mode: "title", side: "front" }); }}
            onSelectCoverItem={(item, side = "front") => { setSelected(null); setCoverSel({ mode: "item", side, itemId: item.id }); }}
            onUpdateCoverTitle={updateCoverTitle}
            onUpdateCoverItem={updateCoverItem}
            onDuplicateCoverItem={duplicateCoverItem}
            onReorderCoverItem={reorderCoverItem}
            onDeleteCoverItem={removeCoverItem}
            onUpdateCover={updateCover}
            onSelectSpine={(mode) => { setSelected(null); setCoverSel({ mode }); }}
          />
          </div>

          <div className="flex items-center gap-2 sm:gap-4 mt-4" data-tour="page-nav">
            <button
              data-testid="editor-first"
              onClick={() => bookRef.current?.goTo(0)}
              className="flex flex-col items-center gap-1 px-3 py-2 border border-ink/20 hover:bg-white transition-colors"
              aria-label={t("albumEditor.firstPage")}
              title={t("albumEditor.firstPage")}
            >
              <ChevronsLeft size={16} />
              <span className="text-[9px] leading-none uppercase tracking-wider">{t("toolbars.short.start")}</span>
            </button>
            <button
              data-testid={TID.editorPrev}
              onClick={() => bookRef.current?.pageFlip()?.flipPrev()}
              className="p-3 border border-ink/20 hover:bg-white transition-colors"
              aria-label={t("albumEditor.previousPage")}
            >
              <ChevronLeft size={16} />
            </button>
            <span className="eyebrow">{t("albumEditor.doublePage", { count: pageIndex + 1 })}</span>
            <button
              data-testid={TID.editorNext}
              onClick={() => bookRef.current?.pageFlip()?.flipNext()}
              className="p-3 border border-ink/20 hover:bg-white transition-colors"
              aria-label={t("albumEditor.nextPage")}
            >
              <ChevronRight size={16} />
            </button>
            <button
              data-testid="editor-last"
              onClick={() => bookRef.current?.goTo(Number.MAX_SAFE_INTEGER)}
              className="flex flex-col items-center gap-1 px-3 py-2 border border-ink/20 hover:bg-white transition-colors"
              aria-label={t("albumEditor.lastPage")}
              title={t("albumEditor.lastPage")}
            >
              <ChevronsRight size={16} />
              <span className="text-[9px] leading-none uppercase tracking-wider">{t("toolbars.short.end")}</span>
            </button>
            <button
              data-testid="editor-overview"
              onClick={() => setShowOverview(true)}
              className="flex flex-col items-center gap-1 px-3 py-2 border border-ink/20 hover:bg-white transition-colors"
              aria-label={t("albumEditor.overview.button")}
              title={t("albumEditor.overview.button")}
            >
              <LayoutGrid size={16} />
              <span className="text-[9px] leading-none uppercase tracking-wider">{t("albumEditor.overview.short")}</span>
            </button>
          </div>

          <div className="mt-4">
            {showRepackForm ? (
              <RepackPagesForm
                currentPageCount={(album.pages || []).length}
                currentTargetPages={album.target_pages}
                busy={repacking}
                onCancel={() => setShowRepackForm(false)}
                onSubmit={handleRepackPages}
              />
            ) : (
              <button
                onClick={() => setShowRepackForm(true)}
                data-testid={TID.editorChangePageCount}
                className="text-sm text-[color:var(--muted)] hover:text-[color:var(--ink)] underline underline-offset-2"
              >
                {t("albumEditor.changePageCountLink")}
              </button>
            )}
          </div>
          {!album.was_ordered && (
            <div className="mt-3">
              <button
                onClick={regenerateAlbum}
                data-testid="editor-regenerate"
                className="text-sm text-[color:var(--muted)] hover:text-[color:var(--ink)] underline underline-offset-2"
              >
                {t("regenerate.link")}
              </button>
            </div>
          )}

          {album.pages && album.pages.length > 0 && (
            <div className="w-full mt-12 max-w-4xl" data-tour="rearrange">
              <div className="eyebrow mb-3 text-center">{t("albumEditor.rearrangePhotos")}</div>
              <PhotoTray
                photoIds={photoSequence()}
                onReorder={reorderPhotoSequence}
                onOpen={showPhotoAt}
                openTitle={t("albumEditor.showPhotoPage")}
              />
            </div>
          )}

          {album.photos && album.photos.length > 0 && (
            <div className="w-full mt-8 max-w-4xl">
              <div className="eyebrow mb-3 text-center">{t(isTouchScreen() ? "albumEditor.allYourPhotosTouch" : "albumEditor.allYourPhotos")}</div>
              {!album.was_ordered && (
                <div className="flex flex-wrap items-center justify-center gap-2 mb-3" data-testid="pick-bar">
                  {pickedIds ? (
                    <>
                      <span className="text-sm text-ink/80">{t("albumEditor.pickedCount", { count: pickedIds.length })}</span>
                      <button
                        onClick={addPickedPages}
                        disabled={!pickedIds.length || addingPages}
                        data-testid="pick-add-pages"
                        className="inline-flex items-center gap-2 bg-[color:var(--ink)] text-[color:var(--paper)] px-4 py-2 text-xs font-semibold tracking-widest uppercase hover:bg-[color:var(--coral)] transition-colors disabled:opacity-40"
                      >
                        {addingPages ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} {t("albumEditor.pickedAdd")}
                      </button>
                      <button
                        onClick={() => setPickedIds(null)}
                        data-testid="pick-cancel"
                        className="px-4 py-2 border border-ink/30 text-xs font-semibold tracking-widest uppercase hover:border-[color:var(--ink)]"
                      >
                        {t("common.cancel")}
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setPlacingPhotoId(null);
                        setPickedIds([]);
                      }}
                      data-testid="pick-start"
                      className="inline-flex items-center gap-2 px-4 py-2 border border-ink/30 text-xs font-semibold tracking-widest uppercase hover:border-[color:var(--ink)]"
                    >
                      <Plus size={14} /> {t("albumEditor.pickedStart")}
                    </button>
                  )}
                </div>
              )}
              {pickedIds && <p className="text-xs text-center text-[color:var(--coral)] mb-2 font-semibold">{t("albumEditor.pickedHint")}</p>}
              <PhotoGallery
                picked={pickedIds}
                onTogglePick={togglePicked}
                photos={sortedAlbumPhotos}
                placedPhotoIds={new Set((album.pages || []).flatMap((pg) => (pg.items || []).filter((it) => it.type === "photo").map((it) => it.photo_id)))}
                selectedPhotoId={placingPhotoId}
                onSelectPhoto={setPlacingPhotoId}
              />
            </div>
          )}

          {/* Add more photos — same 3 methods as the creation wizard. The AI
              curates just the new ones and appends new pages at the end. */}
          <div className="w-full mt-10 max-w-4xl" data-tour="add-photos">
            <div className="eyebrow mb-3 text-center">{t("albumEditor.addMorePhotos")}</div>
            {album.target_pages && (album.pages || []).length >= album.target_pages && (
              <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-4 text-center" data-testid="editor-album-full">
                {t("albumEditor.albumFull", { pages: (album.pages || []).length })}
              </p>
            )}
            <PhotoUploadMethods
              albumId={id}
              mode="editor"
              photos={[]}
              onPhotosChange={() => loadAlbum()}
              beforeAlbumChange={saver.save}
              onProcessingStarted={() => {
                notifiedRef.current = false;
                setProcessing(true);
              }}
            />
            <p className="text-xs text-[color:var(--muted)] mt-4 text-center">
              {t("albumEditor.addMorePhotosNote")}
            </p>
          </div>
        </div>

        {/* Barre latérale (Sidebar) */}
        <aside className="lg:sticky lg:top-16 bg-white p-4 border border-[color:var(--border-soft)] max-h-[calc(100vh-5rem)] overflow-y-auto">
          <div className="eyebrow mb-3">{t("albumEditor.tools")}</div>

          <div className="space-y-2 mb-4" data-tour="editor-tools">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => albumHistory.undo()}
                disabled={!albumHistory.canUndo()}
                data-testid="editor-undo"
                className="inline-flex items-center justify-center gap-2 border border-ink/30 py-2 hover:border-[color:var(--ink)] transition-colors disabled:opacity-40"
                title={t("albumEditor.undoTitle")}
              >
                <Undo2 size={14} />
                <span className="text-xs font-semibold tracking-wider uppercase">{t("toolbars.short.undo")}</span>
              </button>
              <button
                onClick={() => albumHistory.redo()}
                disabled={!albumHistory.canRedo()}
                data-testid="editor-redo"
                className="inline-flex items-center justify-center gap-2 border border-ink/30 py-2 hover:border-[color:var(--ink)] transition-colors disabled:opacity-40"
                title={t("albumEditor.redoTitle")}
              >
                <Redo2 size={14} />
                <span className="text-xs font-semibold tracking-wider uppercase">{t("toolbars.short.redo")}</span>
              </button>
            </div>
            <button
              data-testid={TID.editorSave}
              onClick={save}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 bg-[color:var(--ink)] text-[color:var(--paper)] py-2 hover:bg-[color:var(--coral)] transition-colors disabled:opacity-60"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span className="text-sm font-semibold tracking-widest uppercase">{t("common.save")}</span>
            </button>
            {/* Its line is always there, empty until the first change: the
                panel below doesn't jump when it shows up (a font list under
                the pointer would move by a line). */}
            <p
              className={`text-[11px] leading-4 min-h-[1rem] text-center -mt-1 ${saver.status === "offline" || saver.status === "error" ? "text-amber-700" : "text-[color:var(--muted)]"}`}
              data-testid={saver.status !== "saved" || saver.lastSavedAt ? "editor-save-status" : undefined}
            >
              {saver.status !== "saved"
                ? t(`albumEditor.saveStatus.${saver.status}`)
                : saver.lastSavedAt
                  ? t("albumEditor.savedAt", { time: saver.lastSavedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
                  : ""}
            </p>
            {/* Not for the admin fixing a customer's album: it's hers to order. */}
            {!album.admin_editing && (
              <button
                data-testid={TID.editorExportPdf}
                onClick={goToOrder}
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 bg-[color:var(--ink)] text-[color:var(--paper)] py-2.5 hover:bg-[color:var(--coral)] transition-colors disabled:opacity-60"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <ShoppingBag size={14} />}
                <span className="text-sm font-semibold tracking-widest uppercase">{t("albumEditor.orderThisAlbum")}</span>
              </button>
            )}
            <button
              data-testid={TID.editorAddText}
              onClick={() => setPlacingText((v) => !v)}
              className={`w-full inline-flex items-center justify-center gap-2 border py-2 transition-colors ${
                placingText
                  ? "bg-[color:var(--coral)] text-[color:var(--paper)] border-[color:var(--coral)]"
                  : "border-ink/30 hover:border-[color:var(--ink)]"
              }`}
            >
              <Type size={14} />
              <span className="text-sm font-semibold tracking-widest uppercase">
                {placingText ? t("albumEditor.clickOnPage") : t("albumEditor.addTextButton")}
              </span>
            </button>
          </div>

          {/* The cover's color, without having to select the cover first
              (selecting it shows the same field among its settings). */}
          {!coverSel && (
            <div className="border-t border-[color:var(--border-soft)] pt-4 mb-4" data-testid="editor-cover-color">
              <div className="eyebrow mb-3">{t("albumEditor.coverColor")}</div>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {COVER_COLOR_PRESETS.map((p) => {
                  const current = (album.cover?.bg_color || albumTemplate.bg).toLowerCase() === p.bg_color.toLowerCase();
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => updateCover({ bg_color: p.bg_color })}
                      title={p.name}
                      aria-label={p.name}
                      aria-pressed={current}
                      className={`w-7 h-7 border transition-shadow ${current ? "ring-2 ring-offset-1 ring-[color:var(--ink)]" : "border-ink/20 hover:ring-1 hover:ring-ink/40"}`}
                      style={{ background: p.bg_color }}
                    />
                  );
                })}
              </div>
              <ColorField
                label={t("coverPanel.bgColorShort")}
                value={album.cover?.bg_color || albumTemplate.bg}
                onChange={(v) => updateCover({ bg_color: v || null })}
                tid="editor-cover-bg-color"
                onReset={() => updateCover({ bg_color: null })}
              />
            </div>
          )}

          <div className="border-t border-[color:var(--border-soft)] pt-4">
            <div className="eyebrow mb-3">{t("albumEditor.editing")}</div>
            {coverSel ? (
              <CoverEditorPanel
                textButtons={false}
                album={album}
                coverSel={coverSel}
                updateCover={updateCover}
                updateCoverItem={updateCoverItem}
                addCoverShape={addCoverShape}
                addCoverImage={addCoverImage}
                addCoverDrawing={addCoverDrawing}
                makeCoverSilhouette={makeCoverSilhouette}
                undoCoverSilhouette={undoCoverSilhouette}
                removeCoverItem={removeCoverItem}
                updateAlbumTitle={updateAlbumTitle}
                addSpineText={addSpineText}
                onDismiss={() => setCoverSel(null)}
              />
            ) : selected ? (
              <p className="text-xs text-[color:var(--muted)] leading-relaxed">
                {t("albumEditor.selectedHint")}
              </p>
            ) : (
              <p className="text-xs text-[color:var(--muted)] leading-relaxed">
                {t("albumEditor.nothingSelectedHint")}<br /><br />
                <em>{t("albumEditor.tipLabel")}</em> : {t("albumEditor.tipText")}
              </p>
            )}
          </div>

          <div className="border-t border-[color:var(--border-soft)] pt-6 mt-6">
            <div className="eyebrow mb-3">{t("albumEditor.about")}</div>
            <div className="text-sm text-ink/70 space-y-1">
              <div>{t("albumEditor.pagesCount", { count: album.pages?.length || 0 })}</div>
              <div>{t("albumEditor.photosUsed", { count: new Set((album.pages || []).flatMap((pg) => (pg.items || []).filter((it) => it.type === "photo" && it.photo_id).map((it) => it.photo_id))).size })}</div>
              <div>{t("albumEditor.formatLine", { size: album.size, orientation: albumOrientation })}</div>
            </div>
          </div>
          {/* Admin only (it shows nothing to anyone else): the edits are saved first. */}
          <TestPdfPanel albumId={id} beforeMake={async () => !["conflict", "failed"].includes(await saver.save())} />
        </aside>
      </div>
      {tour.element}
      {showOverview && (
        <PageOverview
          album={album}
          editable={!album.was_ordered}
          // Undoable like any edit (the album's history), saved with it.
          onReorder={(pages) => {
            setSelected(null);
            setAlbum((prev) => (prev ? { ...prev, pages } : prev));
          }}
          // A photo carried to another page: moved there, or swapped with
          // the photo it's dropped on (undoable too).
          onMovePhoto={(src, itemId, tgt, point) => moveItemToPage(src, itemId, tgt, point)}
          onSwapPhotos={(src, itemId, tgt, tgtItem) => {
            setSelected(null);
            swapItemsAcrossPages(src, itemId, tgt, tgtItem);
          }}
          onOpenPage={(i) => {
            setShowOverview(false);
            bookRef.current?.goTo(viewForPage(i));
          }}
          onClose={() => setShowOverview(false)}
        />
      )}
    </main>
    </HistoryPreviewContext.Provider>
  );
}
