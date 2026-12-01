import { useEffect, useState } from "react";
import { AppIcon } from "../components/AppIcon";
import { REPO_URL } from "../github/types";
import { useLang } from "../i18n";
import type { ThemeMode } from "../theme/useTheme";

type NavProps = {
  themeMode: ThemeMode;
  onCycleTheme: () => void;
  starsText: string | null;
};

function ThemeIcon({ mode }: { mode: ThemeMode }) {
  if (mode === "light") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2.5v2.2M12 19.3v2.2M4.7 4.7l1.6 1.6M17.7 17.7l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.7 19.3l1.6-1.6M17.7 6.3l1.6-1.6" />
      </svg>
    );
  }
  if (mode === "dark") {
    return (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20.2 14.6A8.2 8.2 0 019.4 3.8a8.4 8.4 0 1010.8 10.8z" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4v16" />
      <path d="M12 4a8 8 0 010 16" fill="currentColor" fillOpacity="0.22" />
    </svg>
  );
}

export function GitHubIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-.88-.01-1.73-2.78.62-3.37-1.37-3.37-1.37-.45-1.18-1.11-1.49-1.11-1.49-.91-.64.07-.63.07-.63 1 .07 1.53 1.06 1.53 1.06.9 1.57 2.36 1.12 2.94.86.09-.66.35-1.12.63-1.38-2.22-.26-4.55-1.14-4.55-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.35 9.35 0 0112 6.84c.85 0 1.71.12 2.51.35 1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.94.68 1.9 0 1.37-.01 2.48-.01 2.82 0 .27.18.6.69.49A10.22 10.22 0 0022 12.23C22 6.58 17.52 2 12 2z" />
    </svg>
  );
}

export function Nav({ themeMode, onCycleTheme, starsText }: NavProps) {
  const { lang, t, setLang } = useLang();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      if (y <= 80 || menuOpen) {
        setHidden(false);
      } else if (y > lastY + 6) {
        setHidden(true);
      } else if (y < lastY - 6) {
        setHidden(false);
      }
      lastY = y;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [menuOpen]);

  const themeAria =
    themeMode === "light"
      ? t.nav.themeLight
      : themeMode === "dark"
        ? t.nav.themeDark
        : t.nav.themeSystem;

  const links = [
    { href: "#features", label: t.nav.features },
    { href: "#privacy", label: t.nav.privacy },
    { href: "#tech", label: t.nav.tech },
    { href: "#download", label: t.nav.download },
    { href: "#faq", label: t.nav.faq },
  ];

  return (
    <header className={`site-nav${scrolled ? " is-scrolled" : ""}${hidden ? " is-hidden" : ""}`}>
      <div className="container nav-inner">
        <a href="#top" className="nav-brand">
          <AppIcon size={26} />
          <span className="nav-wordmark">VisRecall</span>
        </a>

        <nav className="nav-links" aria-label="Primary">
          {links.map((item) => (
            <a key={item.href} href={item.href} className="nav-link">
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <div className="lang-switch" role="group" aria-label={t.nav.langLabel}>
            <button
              type="button"
              className={`lang-btn${lang === "zh" ? " is-active" : ""}`}
              aria-pressed={lang === "zh"}
              onClick={() => setLang("zh")}
            >
              中
            </button>
            <span className="lang-sep" aria-hidden="true">/</span>
            <button
              type="button"
              className={`lang-btn${lang === "en" ? " is-active" : ""}`}
              aria-pressed={lang === "en"}
              onClick={() => setLang("en")}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            className="nav-icon-btn"
            onClick={onCycleTheme}
            aria-label={themeAria}
            title={themeAria}
          >
            <ThemeIcon mode={themeMode} />
          </button>

          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="nav-github"
            aria-label={starsText ? `${t.nav.githubAria} (★ ${starsText})` : t.nav.githubAria}
            title={starsText ? `${t.nav.githubAria} · ★ ${starsText}` : t.nav.githubAria}
          >
            <GitHubIcon size={16} />
          </a>

          <button
            type="button"
            className="nav-menu-btn"
            aria-label={menuOpen ? t.nav.menuClose : t.nav.menuOpen}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              {menuOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="nav-drawer">
          <nav className="container nav-drawer-links" aria-label="Mobile">
            {links.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="nav-drawer-link"
                onClick={() => setMenuOpen(false)}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
}
