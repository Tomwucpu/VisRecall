import { useCallback, useState } from "react";
import { REPO_URL, type ReleaseDisplayData } from "../github/types";
import { useLang } from "../i18n";
import { MockApp } from "../mock/MockApp";
import { useHeroScript } from "../mock/useScript";
import { useWincHeroReady } from "../reveal/heroReadyContext";
import { GitHubIcon } from "./Nav";

type HeroProps = {
  release: ReleaseDisplayData;
  isNonWindows: boolean;
};

export function Hero({ release, isNonWindows }: HeroProps) {
  const { lang, t } = useLang();
  const heroReady = useWincHeroReady();

  const script = useHeroScript(lang, heroReady);
  const [manualQuery, setManualQuery] = useState<string | null>(null);
  const [manualSelectedId, setManualSelectedId] = useState<string | null | undefined>(undefined);

  const activeQuery = manualQuery !== null ? manualQuery : script.query;
  const activeSelectedId =
    manualSelectedId !== undefined ? manualSelectedId : script.selectedId;

  const handleInteract = useCallback(() => {
    script.pause();
  }, [script]);

  return (
    <section id="top" data-section="" className="hero-section">
      <img
        className="vr-splash"
        src={`${import.meta.env.BASE_URL}app-icon.png`}
        alt=""
        aria-hidden="true"
      />

      <div className="container hero-container">
        <div className="hero-header-grid">
          <div className="hero-copy">
            <span className="section-eyebrow">{t.hero.eyebrow}</span>
            <h1 className="display-title hero-title">{t.hero.title}</h1>
            <p className="hero-subtitle">{t.hero.subtitle}</p>

            <div className="hero-cta-row">
              <a
                href={release.lite.downloadUrl}
                className="btn btn-primary hero-cta-btn"
                data-frame=""
                target={release.isLive ? undefined : "_blank"}
                rel={release.isLive ? undefined : "noopener noreferrer"}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4v11m0 0l-4-4m4 4l4-4" />
                  <path d="M5 19h14" />
                </svg>
                <span className="btn-stack">
                  <span>{t.hero.ctaDownload}</span>
                  <span className="btn-sub">
                    {release.version} · {release.lite.sizeLabel}
                  </span>
                </span>
              </a>

              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline hero-cta-btn"
                data-frame=""
              >
                <GitHubIcon size={18} />
                <span className="btn-stack">
                  <span>{t.hero.ctaGithub}</span>
                  {release.starsText && (
                    <span className="btn-sub">★ {release.starsText}</span>
                  )}
                </span>
              </a>
            </div>

            <p className="hero-meta">{t.hero.meta}</p>
            {isNonWindows && (
              <p className="hero-platform-note" data-frame="">
                {t.download.nonWinNotice}
              </p>
            )}
          </div>

          {t.hero.vertical && (
            <div className="hero-inscription-col" aria-hidden="true">
              <span className="vertical-inscription">{t.hero.vertical}</span>
            </div>
          )}
        </div>

        <div className="hero-mock-wrap" data-frame="">
          <MockApp
            mode="hero"
            query={activeQuery}
            onQueryChange={(next) => {
              script.pause();
              setManualQuery(next);
            }}
            selectedId={activeSelectedId}
            onSelectId={(id) => {
              script.pause();
              setManualSelectedId(id);
            }}
            onUserInteract={handleInteract}
            ariaLabel={t.hero.mockAria}
          />
        </div>
      </div>
    </section>
  );
}
