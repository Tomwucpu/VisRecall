import { AppIcon } from "../components/AppIcon";
import {
  LICENSE_URL,
  NOTICES_URL,
  RELEASES_URL,
  REPO_URL,
} from "../github/types";
import { useLang } from "../i18n";

export function Footer() {
  const { t } = useLang();

  return (
    <footer className="site-footer" data-section="">
      <div className="container footer-inner">
        <div className="footer-brand">
          <AppIcon size={28} />
          <div>
            <div className="footer-name">VisRecall</div>
            <div className="footer-tagline">{t.footer.tagline}</div>
          </div>
        </div>

        <nav className="footer-links" aria-label="Footer">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            {t.footer.github}
          </a>
          <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">
            {t.footer.releases}
          </a>
          <a href={LICENSE_URL} target="_blank" rel="noopener noreferrer">
            {t.footer.license}
          </a>
          <a href={NOTICES_URL} target="_blank" rel="noopener noreferrer">
            {t.footer.notices}
          </a>
        </nav>

        <div className="footer-copy">{t.footer.copyright}</div>
      </div>
    </footer>
  );
}
