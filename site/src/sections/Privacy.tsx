import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";

export function Privacy() {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} id="privacy" data-section="" className="section privacy-section">
      <div className={`container privacy-grid${t.privacy.vertical ? " has-inscription" : ""}`}>
        {t.privacy.vertical && (
          <div className="privacy-inscription" aria-hidden="true">
            <span className="vertical-inscription">{t.privacy.vertical}</span>
          </div>
        )}

        <div className={`privacy-copy reveal${visible ? " is-visible" : ""}`}>
          <span className="section-eyebrow">{t.privacy.eyebrow}</span>
          <h2 className="section-title">{t.privacy.title}</h2>
          <p className="section-lead">{t.privacy.body}</p>

          <dl className="privacy-points">
            {t.privacy.points.map((point) => (
              <div key={point.title} className="privacy-point">
                <dt>{point.title}</dt>
                <dd>{point.desc}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div
          className={`privacy-visual reveal${visible ? " is-visible" : ""}`}
          data-frame=""
          aria-hidden="true"
        >
          <div className="privacy-diagram-card">
            <div className="privacy-local-zone" data-frame="">
              <div className="privacy-zone-title">{t.privacy.diagram.localTitle}</div>
              <ul className="privacy-local-list">
                {t.privacy.diagram.localItems.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            </div>

            <div className="privacy-gate">
              <span className="privacy-gate-line" />
              <div className="privacy-switch-pill" data-frame="">
                <span className="privacy-switch-track">
                  <i className="privacy-switch-thumb" />
                </span>
                <span className="privacy-switch-text">
                  <strong>{t.privacy.diagram.gateLabel}</strong>
                  <span>{t.privacy.diagram.gateStatus}</span>
                </span>
              </div>
              <span className="privacy-gate-line" />
            </div>

            <div className="privacy-cloud-zone" data-frame="">
              <div className="privacy-cloud-title">{t.privacy.diagram.cloudTitle}</div>
              <div className="privacy-cloud-desc">{t.privacy.diagram.cloudDesc}</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
