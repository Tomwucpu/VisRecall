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
            <div className="download-file-meta">
              <code>{release.lite.fileName}</code>
              <span>
                {release.version} · {release.lite.sizeLabel}
              </span>
            </div>
            <p className="card-body">{t.download.liteDesc}</p>
            <div className="download-card-action">
              <a
                href={release.lite.downloadUrl}
                className="btn btn-primary"
                target={release.isLive ? undefined : "_blank"}
                rel={release.isLive ? undefined : "noopener noreferrer"}
              >
                {t.download.liteCta}
              </a>
            </div>
          </article>

          <article className="download-card">
            <div className="download-card-head">
              <h3 className="card-title">{t.download.offlineTitle}</h3>
              <span className="download-pill">{t.download.offlineBadge}</span>
            </div>
            <div className="download-file-meta">
              <code>{release.offline.fileName}</code>
              <span>
                {release.version} · {release.offline.sizeLabel}
              </span>
            </div>
            <p className="card-body">{t.download.offlineDesc}</p>
            <div className="download-card-action">
              <a
                href={release.offline.downloadUrl}
                className="btn btn-outline"
                target={release.isLive ? undefined : "_blank"}
                rel={release.isLive ? undefined : "noopener noreferrer"}
              >
                {t.download.offlineCta}
              </a>
            </div>
          </article>
        </div>

        <div className={`download-foot reveal${visible ? " is-visible" : ""}`}>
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

          <div className="verify-box">
            <div className="verify-head">
              <span className="mono-label">{t.download.verifyTitle}</span>
              <div className="verify-actions">
                <a
                  href={release.sumsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-link mono-link"
                >
                  {t.download.verifySumsLink}
                </a>
                <button
                  type="button"
                  className="verify-copy-btn"
                  onClick={copyVerifyCmd}
                >
                  {copied ? t.download.verifyCopied : t.download.verifyCopy}
                </button>
              </div>
            </div>
            <pre className="verify-code">
              <code>{verifyCmd}</code>
            </pre>
          </div>

          <div className="download-all-link">
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" className="text-link">
              {t.download.allReleases}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
