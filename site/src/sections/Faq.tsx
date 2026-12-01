import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";

export function Faq() {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();

  return (
    <section ref={ref} id="faq" data-section="" className="section faq-section">
      <div className="container">
        <div className={`section-head reveal${visible ? " is-visible" : ""}`}>
          <span className="section-eyebrow">{t.faq.eyebrow}</span>
          <h2 className="section-title">{t.faq.title}</h2>
        </div>

        <div className={`faq-list reveal${visible ? " is-visible" : ""}`}>
          {t.faq.items.map((item) => (
            <details key={item.q} className="faq-item" data-frame="">
              <summary className="faq-summary">
                <span>{item.q}</span>
                <span className="faq-plus" aria-hidden="true" />
              </summary>
              <p className="faq-answer">{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
