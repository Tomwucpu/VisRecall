import { useState } from "react";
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
    <section ref={ref} id="download" data-section="" className="section download-section">
      <div className="container">
        <div className={`download-panel reveal${visible ? " is-visible" : ""}`} data-frame="">
          <div className="download-panel-head">
            <span className="download-panel-eyebrow">
              {t.download.eyebrow} {release.version}
            </span>
            <h2 className="download-panel-title">{t.download.title}</h2>
          </div>

          {isNonWindows && (
            <p className="download-platform-banner" data-frame="" role="note">
              {t.download.nonWinNotice}
            </p>
          )}

          <div className="download-panel-divider" aria-hidden="true" />

          <div className="download-cols">
            <div className="download-col">
              <div className="download-col-head">
                <h3 className="download-col-title">{t.download.liteTitle}</h3>
                <span className="download-col-tag" data-highlight="sweep">
                  {t.download.liteBadge}
                </span>
              </div>
              <p className="download-col-desc">
                {release.lite.sizeLabel} · {t.download.liteDesc}
              </p>
            </div>

            <div className="download-col">
              <div className="download-col-head">
                <h3 className="download-col-title">{t.download.offlineTitle}</h3>
                <span className="download-col-tag" data-highlight="sweep">
                  {t.download.offlineBadge}
                </span>
              </div>
              <p className="download-col-desc">
                {release.offline.sizeLabel} · {t.download.offlineDesc}
              </p>
            </div>

            <div className="download-col">
              <div className="download-col-head">
                <h3 className="download-col-title">{t.download.envTitle}</h3>
              </div>
              <p className="download-col-desc">
                {t.download.reqPrefix}
                <a
                  href={VC_REDIST_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="download-col-link"
                >
                  {t.download.reqLink}
                </a>
                {t.download.reqSuffix}
              </p>
            </div>
          </div>

          <div className="download-pill-row">
            <a
              href={release.lite.downloadUrl}
              data-frame=""
              data-slot=""
              className="dl-pill dl-pill-primary"
              target={release.isLive ? undefined : "_blank"}
              rel={release.isLive ? undefined : "noopener noreferrer"}
            >
              {t.download.liteCta}
            </a>

            <a
              href={release.offline.downloadUrl}
              data-frame=""
              data-slot=""
              className="dl-pill dl-pill-outline"
              target={release.isLive ? undefined : "_blank"}
              rel={release.isLive ? undefined : "noopener noreferrer"}
            >
              {t.download.offlineCta}
            </a>

            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-frame=""
              data-slot=""
              className="dl-pill dl-pill-outline"
            >
              {t.download.allReleases}
            </a>
          </div>

          <div className="download-verify-bar" data-frame="">
            <div className="download-verify-cmd">
              <span className="download-verify-label">{t.download.verifyTitle}</span>
              <code className="download-verify-code">{verifyCmd}</code>
            </div>
            <div className="download-verify-actions">
              <a
                href={release.sumsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="download-verify-link"
              >
                {t.download.verifySumsLink}
              </a>
              <button
                type="button"
                className={`download-verify-copy${copied ? " is-copied" : ""}`}
                onClick={copyVerifyCmd}
              >
                {copied ? t.download.verifyCopied : t.download.verifyCopy}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
