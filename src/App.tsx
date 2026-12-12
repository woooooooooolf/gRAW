import { type CSSProperties, useState } from "react";
import { AboutDialog } from "./components/AboutDialog";
import { GenerationStatus } from "./components/GenerationStatus";
import { HeaderToolbar } from "./components/HeaderToolbar";
import { RawSettings } from "./components/RawSettings";
import { useGeneration } from "./hooks/useGeneration";
import { usePreferences } from "./hooks/usePreferences";
import { useRawForm } from "./hooks/useRawForm";
import { useViewportScale } from "./hooks/useViewportScale";
import "./App.css";

export default function App() {
  const [aboutOpen, setAboutOpen] = useState(false);
  const viewportScale = useViewportScale();
  const preferences = usePreferences();
  const { t, language } = preferences;
  const generation = useGeneration(t);
  const form = useRawForm(t, generation.resetFeedback);

  return (
    <div
      className="viewport-stage"
      style={{ "--viewport-scale": viewportScale } as CSSProperties}
    >
      <div className="app-shell">
        <HeaderToolbar
          {...preferences}
          aboutOpen={aboutOpen}
          onAbout={() => setAboutOpen(true)}
        />
        <main
          className="workspace"
          aria-busy={generation.interactionLocked}
          inert={generation.interactionLocked}
        >
          <RawSettings form={form} t={t} language={language} />
        </main>
        <GenerationStatus
          generation={generation}
          config={form.effectiveConfig}
          layout={form.layout}
          error={form.firstErrorMessage}
          t={t}
          language={language}
        />
        <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} t={t} />
      </div>
    </div>
  );
}
