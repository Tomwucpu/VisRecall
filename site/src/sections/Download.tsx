import { useState } from "react";
import { AppIcon } from "../components/AppIcon";
import {
  RELEASES_URL,
  VC_REDIST_URL,
  type ReleaseDisplayData,
} from "../github/types";
import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";

type DownloadProps = {
  release: ReleaseDisplayData;
  isNonWindows: boolean;
};

export function Download({ release, isNonWindows }: DownloadProps) {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();
  const [copied, setCopied] = useState(false);

  const verifyCmd = `Get-FileHash -Algorithm SHA256 -LiteralPath .\\${release.lite.fileName}`;

  const copyVerifyCmd = async () => {
    try {
      await navigator.clipboard.writeText(verifyCmd);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // 忽略剪贴板权限拒绝
    }
  };

  return (
    <section ref={ref} id="download" className="section download-section">
      <div className="container">
        <div className={`download-head reveal${visible ? " is-visible" : ""}`}>
          <div className="download-head-row">
            <div>
              <span className="section-eyebrow">{t.download.eyebrow}</span>
              <h2 className="section-title">{t.download.title}</h2>
              <p className="section-lead">{t.download.subtitle}</p>
            </div>
            <AppIcon size={44} className="download-app-icon" />
          </div>
        </div>

        {isNonWindows && (
          <div className="download-platform-banner" role="note">
            {t.download.nonWinNotice}
          </div>
        )}

        <div className={`download-cards reveal${visible ? " is-visible" : ""}`}>
          <article className="download-card is-primary">
            <div className="download-card-head">
              <h3 className="card-title">{t.download.liteTitle}</h3>
              <span className="download-pill is-seal">{t.download.liteBadge}</span>
            </div>

            <div className="download-stat">
              <span className="download-stat-size">{release.lite.sizeLabel}</span>
              <span className="download-stat-ver">{release.version} · Windows x64</span>
            </div>

            <p className="card-body download-card-desc">{t.download.liteDesc}</p>

            <div className="download-filename" title={release.lite.fileName}>
              <code>{release.lite.fileName}</code>
            </div>

            <div className="download-card-action">
              <a
                href={release.lite.downloadUrl}
                className="btn btn-primary download-card-btn"
                target={release.isLive ? undefined : "_blank"}
                rel={release.isLive ? undefined : "noopener noreferrer"}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 4v11m0 0l-4-4m4 4l4-4" />
                  <path d="M5 19h14" />
                </svg>
                <span>{t.download.liteCta}</span>
              </a>
            </div>
          </article>

          <article className="download-card">
            <div className="download-card-head">
              <h3 className="card-title">{t.download.offlineTitle}</h3>
              <span className="download-pill">{t.download.offlineBadge}</span>
            </div>

            <div className="download-stat">
              <span className="download-stat-size">{release.offline.sizeLabel}</span>
              <span className="download-stat-ver">{release.version} · Windows x64</span>
            </div>

            <p className="card-body download-card-desc">{t.download.offlineDesc}</p>

            <div className="download-filename" title={release.offline.fileName}>
              <code>{release.offline.fileName}</code>
            </div>

            <div className="download-card-action">
              <a
                href={release.offline.downloadUrl}
                className="btn btn-outline download-card-btn"
                target={release.isLive ? undefined : "_blank"}
                rel={release.isLive ? undefined : "noopener noreferrer"}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 4v11m0 0l-4-4m4 4l4-4" />
                  <path d="M5 19h14" />
                </svg>
                <span>{t.download.offlineCta}</span>
              </a>
            </div>
          </article>
        </div>

        <div className={`download-foot reveal${visible ? " is-visible" : ""}`}>
          <div className="verify-box">
            <div className="verify-head">
              <span className="verify-title">
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" />
                  <path d="M9.5 12l1.8 1.8 3.4-3.6" />
                </svg>
                <span>{t.download.verifyTitle}</span>
              </span>
              <div className="verify-actions">
                <a
                  href={release.sumsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="verify-sums-link"
                >
                  <span>{t.download.verifySumsLink}</span>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M7 17L17 7M9 7h8v8" />
                  </svg>
                </a>
                <button
                  type="button"
                  className={`verify-copy-btn${copied ? " is-copied" : ""}`}
                  onClick={copyVerifyCmd}
                >
                  {copied ? (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M5 12.5l4.5 4.5L19 7" />
                    </svg>
                  ) : (
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="9" y="9" width="11" height="11" rx="2" />
                      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                    </svg>
                  )}
                  <span>{copied ? t.download.verifyCopied : t.download.verifyCopy}</span>
                </button>
              </div>
            </div>
            <div className="verify-body">
              <span className="verify-prompt" aria-hidden="true">
                PS&gt;
              </span>
              <pre className="verify-code">
                <code>{verifyCmd}</code>
              </pre>
            </div>
          </div>

          <div className="download-meta-row">
            <p className="download-req">
              {t.download.reqPrefix}
              <a
                href={VC_REDIST_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-link"
              >
                {t.download.reqLink}
              </a>
              {t.download.reqSuffix}
            </p>

            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="action-link-pill"
            >
              <span>{t.download.allReleases.replace(/\s*→$/, "")}</span>
              <svg
                className="action-link-arrow"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
