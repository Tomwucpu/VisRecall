import type { CSSProperties } from "react";
import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";
import { Seal } from "../ink/Seal";

export function Features() {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} id="features" data-section="" className="section features-section">
      <div className="container">
        <div className={`section-head reveal${visible ? " is-visible" : ""}`}>
          <span className="section-eyebrow">{t.features.eyebrow}</span>
          <h2 className="section-title">{t.features.title}</h2>
        </div>

        <div className="features-grid">
          {t.features.items.map((item, idx) => (
            <article
              key={item.id}
              data-frame=""
              className={`feature-card${idx < 2 ? " is-wide" : ""} reveal${visible ? " is-visible" : ""}`}
              style={{ "--reveal-delay": `${idx * 60}ms` } as CSSProperties}
            >
              <div className="feature-card-top">
                <Seal char={item.seal} size={30} variant="outline" className="feature-seal" />
                <span className="mono-label feature-meta" data-highlight="sweep">
                  {item.meta}
                </span>
              </div>
              <h3 className="card-title">{item.title}</h3>
              <p className="card-body">{item.desc}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
