import type { CSSProperties } from "react";
import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";

function StepIcon({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 15V9h6M25 9h6v6M31 25v6h-6M15 31H9v-6" />
        <rect x="14" y="14" width="12" height="12" rx="2" strokeDasharray="3 2.5" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="20" cy="20" r="11" />
        <path d="M14.5 20h11M20 14.5v11" />
        <circle cx="20" cy="20" r="3" fill="var(--seal)" stroke="none" />
      </svg>
    );
  }
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="18" r="9.5" />
      <path d="M25.2 25.2L32 32" />
      <path d="M14.5 18h7" />
    </svg>
  );
}

export function Flow() {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} data-section="" className="section flow-section">
      <div className="container">
        <div className={`section-head reveal${visible ? " is-visible" : ""}`}>
          <span className="section-eyebrow">{t.flow.eyebrow}</span>
          <h2 className="section-title">{t.flow.title}</h2>
        </div>

        <div className="flow-track-wrap">
          <svg
            className="flow-brush-line"
            data-draw-svg=""
            viewBox="0 0 1100 28"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M 24 14 C 240 6, 460 22, 680 12 C 860 6, 980 18, 1076 14"
              fill="none"
              stroke="var(--ink)"
              strokeOpacity="0.16"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeDasharray="6 5 28 4"
            />
          </svg>

          <ol className="flow-grid">
            {t.flow.steps.map((step, idx) => (
              <li
                key={step.num}
                data-frame=""
                className={`flow-step reveal${visible ? " is-visible" : ""}`}
                style={{ "--reveal-delay": `${idx * 70}ms` } as CSSProperties}
              >
                <div className="flow-step-top">
                  <div className="flow-step-lead">
                    <span className="flow-step-icon">
                      <StepIcon index={idx} />
                    </span>
                    <h3 className="card-title">{step.title}</h3>
                  </div>
                  <span className="flow-step-num" data-highlight="sweep" aria-hidden="true">
                    {step.num}
                  </span>
                </div>
                <p className="card-body">{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
