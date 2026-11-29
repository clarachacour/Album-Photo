import axios from "axios";
import { reportWarning } from "@/lib/monitoring";

// Trailing slashes and a trailing dot are dropped: "https://x.run.app." is a
// valid name for Chrome and Firefox, but Safari can't reach it (sign-ups
// failed on iPhone with a network error while every other browser worked).
const BACKEND_URL = (import.meta.env.REACT_APP_BACKEND_URL || "").trim().replace(/[/.]+$/, "");
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("album_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Direct links to the photos in R2, sent with the album's photos (see
// signed_urls.py on the server): kept here so every image on the page uses
// them, whichever component shows it.
const photoLinks = new Map();

export function rememberPhotoLinks(photos) {
  for (const p of photos || []) {
    if (p?.id && p.urls) photoLinks.set(p.id, p.urls);
  }
}

api.interceptors.response.use(
  (r) => {
    if (Array.isArray(r?.data?.photos)) rememberPhotoLinks(r.data.photos);
    return r;
  },
  (err) => {
    if (err?.response?.status === 401) {
      localStorage.removeItem("album_token");
      localStorage.removeItem("album_user");
    }
    return Promise.reject(err);
  }
);

export function getToken() {
  return localStorage.getItem("album_token");
}

function serverPhotoUrl(photoId, variant) {
  const t = getToken();
  return `${API}/photos/${photoId}/image?auth=${encodeURIComponent(t || "")}&variant=${variant}`;
}

// Some phones or networks can't reach R2's own address (a blocked domain,
// a content blocker, a private relay…): the photos then stayed blank —
// sometimes with an error, sometimes with a request that never ends. The
// first direct link handed out is checked (a picture that must arrive
// within PROBE_MS); if it fails or doesn't arrive, every photo on the page
// and after is loaded through our server instead.
const PROBE_MS = 8000;
const serverUrlOf = new Map(); // direct link → the same photo through our server
// Remembered on the device for a week: its next visits load the photos
// through our server at once, without the check's wait. After a week the
// direct links are tried again (the network may have changed).
const FAIL_KEY = "everbook_direct_photos_fail";
const REMEMBER_MS = 7 * 86400 * 1000;
function rememberedFail() {
  try {
    const at = Number(localStorage.getItem(FAIL_KEY));
    return at > 0 && Date.now() - at < REMEMBER_MS;
  } catch {
    return false;
  }
}
let directLinksFail = rememberedFail();
let probeStarted = false;

function switchToServerLinks() {
  if (directLinksFail) return;
  directLinksFail = true;
  try {
    localStorage.setItem(FAIL_KEY, String(Date.now()));
  } catch {
    /* not remembered: checked again next visit */
  }
  // Once per device and week, to know how often it happens (when Sentry
  // is on): a warning, the site handled it.
  reportWarning("Direct photo links fail on this device: photos now load through the server");
  if (typeof document === "undefined") return;
  for (const img of document.querySelectorAll("img")) {
    const fallback = serverUrlOf.get(img.getAttribute("src"));
    if (fallback) img.src = fallback;
  }
  // Images drawn later ask photoImageUrl again: they get our server.
}

function probeDirectLinks(url) {
  if (probeStarted || typeof Image === "undefined" || typeof document === "undefined") return;
  probeStarted = true;
  const img = new Image();
  const timer = setTimeout(switchToServerLinks, PROBE_MS);
  img.onload = () => clearTimeout(timer);
  img.onerror = () => {
    clearTimeout(timer);
    switchToServerLinks();
  };
  img.src = url;
}

export function photoImageUrl(photoId, variant = "thumb") {
  // Straight from R2 when there's a link still valid for at least an hour;
  // otherwise through our server (a size not made yet, a page left open
  // for days, R2 out of reach…).
  const links = photoLinks.get(photoId);
  if (!directLinksFail && links?.[variant] && Date.parse(links.expires_at) - Date.now() > 3600 * 1000) {
    if (!serverUrlOf.has(links[variant])) serverUrlOf.set(links[variant], serverPhotoUrl(photoId, variant));
    probeDirectLinks(links[variant]);
    return links[variant];
  }
  return serverPhotoUrl(photoId, variant);
}

/** Watches every image on the page: a photo whose direct link fails to load
 * is loaded again through our server, and the ones after it too. Installed
 * once, when the site starts. */
export function installPhotoLinkFallback() {
  if (typeof document === "undefined") return;
  document.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!img || img.tagName !== "IMG") return;
      const fallback = serverUrlOf.get(img.getAttribute("src"));
      if (!fallback) return;
      switchToServerLinks();
      img.src = fallback;
    },
    true // image errors don't bubble: caught on the way down
  );
}

/** Whether direct links failed on this device (tests). */
export function directPhotoLinksFailed() {
  return directLinksFail;
}


export function coverImageUrl(albumId, version = 0, variant = "thumb") {
  const t = getToken();
  return `${API}/albums/${albumId}/cover-image?auth=${encodeURIComponent(t || "")}&v=${version}&variant=${variant}`;
}

export function coverAssetUrl(storagePath, variant = "thumb") {
  const t = getToken();
  return `${API}/cover-assets/image?path=${encodeURIComponent(storagePath)}&auth=${encodeURIComponent(t || "")}&variant=${variant}`;
}

/**
 * Address of an image placed on the cover, built when it's displayed. The
 * address saved with the album contains the sign-in key of the day it was
 * added, which expires after 30 days (and the print page has its own key):
 * rebuild it from the file's storage path with the current key.
 */
export function coverItemImageSrc(item, variant = "original") {
  if (item?.storage_path) return coverAssetUrl(item.storage_path, variant);
  const url = item?.image_url;
  if (!url) return null;
  const query = url.split("/cover-assets/image?")[1];
  const path = query && new URLSearchParams(query).get("path");
  return path ? coverAssetUrl(path, variant) : url; // images built into templates (data: URLs) as is
}

export function adminPrinterStatementUrl() {
  return `${API}/admin/printer-statement.xlsx?auth=${encodeURIComponent(getToken() || "")}`;
}

/** The admin's test PDF of an album, in the one-sheet hardcover format. */
export function adminTestPdfUrl(albumId) {
  return `${API}/admin/albums/${albumId}/test-pdf/download?auth=${encodeURIComponent(getToken() || "")}`;
}

export function adminOrderPdfUrl(orderId) {
  const t = getToken();
  return `${API}/admin/orders/${orderId}/pdf?auth=${encodeURIComponent(t || "")}`;
}
