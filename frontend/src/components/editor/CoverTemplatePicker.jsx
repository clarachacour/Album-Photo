import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { COVER_THEMES, findTemplate } from "@/lib/coverThemes";

/** The templates an album of this orientation can take (those drawn for a
 * portrait cover only aren't offered to a landscape album). */
export function templatesFor(orientation) {
  return COVER_THEMES.map((theme) => ({
    ...theme,
    templates: theme.templates.filter((tpl) => !(tpl.portrait_only && orientation === "landscape")),
  })).filter((theme) => theme.templates.length);
}

/**
 * The cover templates, as on the "Choose a template" page, to start the
 * cover again from one of them in the editor: the album's own first (its
 * original template), then every other. onPick(template) — null for the
 * plain cover (no template).
 */
export default function CoverTemplatePicker({ currentId, orientation, onPick, onClose }) {
  const { t } = useTranslation();
  const current = currentId && currentId !== "default" ? findTemplate(currentId) : null;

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

  const card = (tpl, label) => (
    <button key={tpl.id} type="button" onClick={() => onPick(tpl)} data-testid={`cover-template-${tpl.id}`} className="text-left group">
      <div className={`aspect-[3/4] overflow-hidden book-shadow rounded-sm group-hover:opacity-90 transition-opacity ${tpl.id === currentId ? "ring-2 ring-offset-2 ring-[color:var(--coral)]" : ""}`}>
        <img src={tpl.landingImage} alt={tpl.name} width={480} height={640} loading="lazy" decoding="async" className="w-full h-full object-cover" />
      </div>
      <p className="mt-2 text-xs text-ink/70 group-hover:text-[color:var(--ink)]">{label || tpl.name}</p>
    </button>
  );

  return createPortal(
    <div className="fixed inset-0 z-50 bg-[color:var(--paper)] flex flex-col" role="dialog" aria-modal="true" aria-labelledby="cover-template-title" data-testid="cover-template-picker">
      <div className="flex items-start justify-between gap-4 px-4 md:px-10 pt-6 pb-4 border-b border-[color:var(--border-soft)]">
        <div>
          <h2 id="cover-template-title" className="font-serif-display text-2xl md:text-3xl tracking-tight">{t("coverTemplatePicker.title")}</h2>
          <p className="text-sm text-ink/70 mt-1 max-w-2xl">{t("coverTemplatePicker.hint")}</p>
        </div>
        <button onClick={onClose} className="p-2 border border-ink/20 hover:bg-white shrink-0" aria-label={t("common.close")} data-testid="cover-template-close">
          <X size={18} />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 md:px-10 py-6">
        <div className="max-w-[1200px] mx-auto">
          <div className="mb-10">
            <h3 className="font-serif-display text-xl mb-4">{t("coverTemplatePicker.original")}</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
              {current ? (
                card(current, `${current.name} · ${t("coverTemplatePicker.originalTag")}`)
              ) : (
                <button type="button" onClick={() => onPick(null)} data-testid="cover-template-plain" className="text-left group">
                  <div className="aspect-[3/4] rounded-sm border border-ink/20 group-hover:border-[color:var(--ink)] flex items-center justify-center p-4 text-center text-sm text-ink/70 ring-2 ring-offset-2 ring-[color:var(--coral)]">
                    {t("coverTemplatePicker.plain")}
                  </div>
                  <p className="mt-2 text-xs text-ink/70">{t("coverTemplatePicker.originalTag")}</p>
                </button>
              )}
            </div>
          </div>
          {templatesFor(orientation).map((theme) => (
            <div key={theme.id} className="mb-10">
              <h3 className="font-serif-display text-xl mb-4">{t(`landing.templates.themes.${theme.id}`, { defaultValue: theme.label })}</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">{theme.templates.map((tpl) => card(tpl))}</div>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
