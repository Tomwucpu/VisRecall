import { useCallback, useEffect, useState } from "react";
import { REPO_URL, type ReleaseDisplayData } from "../github/types";
import { useLang } from "../i18n";
import { InkIntro } from "../ink/InkIntro";
import { shouldPlayIntro, type IntroPhase } from "../ink/introState";
import { MockApp } from "../mock/MockApp";
import { useHeroScript } from "../mock/useScript";
import { GitHubIcon } from "./Nav";

type HeroProps = {
  release: ReleaseDisplayData;
  isNonWindows: boolean;
};

export function Hero({ release, isNonWindows }: HeroProps) {
  const { lang, t } = useLang();
  // 首帧与 SSR 预渲染保持一致（done），避免 hydration #418；客户端挂载后再按会话状态触发开场动画
  const [introPhase, setIntroPhase] = useState<IntroPhase>("done");
  const [scriptReady, setScriptReady] = useState(false);

  useEffect(() => {
    if (shouldPlayIntro()) {
      setIntroPhase("playing");
    } else {
      setScriptReady(true);
    }
  }, []);

  const script = useHeroScript(lang, scriptReady && introPhase === "done");
  const [manualQuery, setManualQuery] = useState<string | null>(null);
  const [manualSelectedId, setManualSelectedId] = useState<string | null | undefined>(undefined);

  const activeQuery = manualQuery !== null ? manualQuery : script.query;
  const activeSelectedId =
    manualSelectedId !== undefined ? manualSelectedId : script.selectedId;

  const handleIntroComplete = useCallback(() => {
    setIntroPhase("done");
    setScriptReady(true);
  }, []);

  const handleInteract = useCallback(() => {
    script.pause();
  }, [script]);

  const titleUnits =
    lang === "zh" ? Array.from(t.hero.title) : t.hero.title.split(" ");

  return (
    <section
      id="top"
      data-section=""
      className={`hero-section${introPhase === "playing" ? " hero-is-playing" : ""}`}
    >
      <InkIntro
        phase={introPhase}
        onComplete={handleIntroComplete}
        skipLabel={t.hero.skip}
        skipAria={t.hero.skipAria}
      />

      <div className="container hero-container">
        <div className="hero-header-grid">
          <div className="hero-copy">
            <span className="section-eyebrow hero-copy-reveal">{t.hero.eyebrow}</span>
            <h1 className="display-title hero-title">
              {titleUnits.map((unit, idx) => (
                <span
                  key={`${lang}-${idx}`}
                  className="hero-title-unit"
                  style={
                    introPhase === "playing"
                      ? { animationDelay: `${1350 + idx * 42}ms` }
                      : undefined
                  }
                >
                  {unit}
                  {lang === "en" && idx < titleUnits.length - 1 ? " " : ""}
                </span>
              ))}
            </h1>
            <p className="hero-subtitle hero-copy-reveal">{t.hero.subtitle}</p>

            <div className="hero-cta-row hero-cta-reveal">
              <a
                href={release.lite.downloadUrl}
                className="btn btn-primary hero-cta-btn"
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

            <p className="hero-meta hero-cta-reveal">{t.hero.meta}</p>
            {isNonWindows && (
              <p className="hero-platform-note hero-cta-reveal">{t.download.nonWinNotice}</p>
            )}
          </div>

          {t.hero.vertical && (
            <div className="hero-inscription-col" aria-hidden="true">
              <span className="vertical-inscription">{t.hero.vertical}</span>
            </div>
          )}
        </div>

        <div className="hero-mock-wrap hero-mock-reveal">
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
