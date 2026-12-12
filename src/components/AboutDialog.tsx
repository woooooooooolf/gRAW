import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { THIRD_PARTY_COMPONENTS } from "../generated/licenses";
import type { Translate } from "../i18n";

type AboutView = "about" | "licenses";
interface AboutDialogProps {
  onClose: () => void;
  t: Translate;
}

const version = `V${__APP_VERSION__}`;

export function AboutDialog({ open, ...props }: AboutDialogProps & { open: boolean }) {
  return open ? <AboutModal {...props} /> : null;
}

function AboutModal({ onClose, t }: AboutDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<AboutView>("about");

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.contains(document.activeElement)) {
      const selector = view === "licenses" ? ".back-button" : ".license-entry";
      dialog.querySelector<HTMLButtonElement>(selector)?.focus();
    }
  }, [view]);

  function dismiss() {
    if (view === "licenses") setView("about");
    else onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className={`about-dialog view-${view}`}
      aria-labelledby="about-title"
      onKeyDown={keepTabInDialog}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {view === "about" ? (
        <AboutOverview onClose={onClose} onOpenLicenses={() => setView("licenses")} t={t} />
      ) : (
        <LicenseView onBack={dismiss} t={t} />
      )}
    </dialog>
  );
}

// WebView2 can otherwise move focus out of the document at the tab boundaries.
function keepTabInDialog(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>("button, [tabindex='0']");
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.target === (event.shiftKey ? first : last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

function AboutOverview({
  onClose,
  onOpenLicenses,
  t,
}: {
  onClose: () => void;
  onOpenLicenses: () => void;
  t: Translate;
}) {
  return (
    <div className="about-overview">
      <button
        type="button"
        className="modal-close"
        onClick={onClose}
        aria-label={t("action.close")}
      >
        ×
      </button>
      <div className="about-heading">
        <img className="about-app-icon" src="/graw-icon.svg" alt="" />
        <div>
          <h2 id="about-title">gRAW</h2>
          <p>{t("about.product")}</p>
          <span>{version}</span>
        </div>
      </div>
      <p className="about-description">{t("about.description")}</p>
      <div className="about-facts">
        <Fact label={t("about.version")} value={version} />
        <Fact label={t("about.buildDate")} value={__BUILD_DATE__} />
        <Fact label={t("about.platform")} value={t("about.platformValue")} />
        <Fact label={t("about.designer")} value={t("about.designerValue")} />
        <Fact label={t("about.implementation")} value={t("about.implementationValue")} />
      </div>
      <button type="button" className="license-entry" onClick={onOpenLicenses}>
        <span>
          <strong>{t("about.licenses")}</strong>
          <small>
            {t("about.componentCount").replace(
              "{count}",
              String(THIRD_PARTY_COMPONENTS.length),
            )}
          </small>
        </span>
        <span className="license-entry-label">{t("about.licenseEntry")}</span>
        <i aria-hidden="true">›</i>
      </button>
    </div>
  );
}

function LicenseView({ onBack, t }: { onBack: () => void; t: Translate }) {
  return (
    <div className="license-view">
      <header className="license-view-header">
        <button type="button" className="back-button" onClick={onBack}>
          <span aria-hidden="true">‹</span>
          {t("action.back")}
        </button>
        <div>
          <h2 id="about-title">{t("about.licenses")}</h2>
          <p>
            {t("about.licenseHint")} ·{" "}
            {t("about.componentCount").replace(
              "{count}",
              String(THIRD_PARTY_COMPONENTS.length),
            )}
          </p>
        </div>
      </header>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Page Up/Down must reach this scrollable region in WebView2. */}
      <section className="license-list" aria-labelledby="about-title" tabIndex={0}>
        {THIRD_PARTY_COMPONENTS.map((component) => (
          <div
            className="license-row"
            key={`${component.ecosystem}:${component.name}@${component.version}`}
            title={component.homepage}
          >
            <strong>{component.name}</strong>
            <span>{component.version}</span>
            <small>{component.ecosystem}</small>
            <code>{component.license}</code>
          </div>
        ))}
      </section>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
