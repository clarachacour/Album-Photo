// Error monitoring with Sentry — only when REACT_APP_SENTRY_DSN is set
// (Vercel → Settings → Environment Variables). Loaded on demand so the
// site doesn't carry Sentry's code when it isn't configured.
const DSN = import.meta.env.REACT_APP_SENTRY_DSN;
let sentry = null;

export async function initMonitoring() {
  if (!DSN) return;
  try {
    const Sentry = await import("@sentry/react");
    Sentry.init({
      dsn: DSN,
      environment: import.meta.env.REACT_APP_SENTRY_ENVIRONMENT || import.meta.env.MODE,
      // Errors only: no performance tracing or session replay.
      tracesSampleRate: 0,
      // Errors thrown by scripts that aren't ours: the Vercel toolbar on
      // preview deployments (vercel.live) and browser extensions.
      denyUrls: [/vercel\.live/i, /^(chrome|moz|safari|safari-web)-extension:\/\//i],
      // The script Instagram's (and Facebook's) in-app browser adds to every
      // page on iPhone: it fails when it calls the app (sendDataToNative,
      // sendPageHideMessage), not ours, and harmless for the visitor.
      ignoreErrors: [/window\.webkit\.messageHandlers/, /sendDataToNative|sendPageHideMessage/],
      // The print page's address carries a login token.
      beforeSend(event) {
        if (event.request?.url) event.request.url = event.request.url.split("?")[0];
        return event;
      },
    });
    sentry = Sentry;
  } catch (e) {
    console.warn("Sentry could not start", e);
  }
}

export function reportError(error, extra) {
  if (sentry) return sentry.captureException(error, extra ? { extra } : undefined);
  return null;
}

/** Something worth knowing that the site handled itself: a warning, not an error. */
export function reportWarning(message) {
  if (sentry) return sentry.captureMessage(message, "warning");
  return null;
}

/** Sends a deliberate error (admin "Test Sentry" button); null when Sentry isn't configured. */
export async function sendTestError() {
  if (!sentry) return null;
  const id = reportError(new Error("Sentry test from the admin page (frontend) — safe to ignore"));
  await sentry.flush(5000);
  return id;
}
