import { useState } from "react";
import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";
import { matchQuery } from "../mock/matchQuery";
import { MockApp } from "../mock/MockApp";

export function Demo() {
  const { lang, t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();
  const [query, setQuery] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectPreset = (presetQuery: string) => {
    setQuery(presetQuery);
    const res = matchQuery(presetQuery, lang);
    setSelectedId(res.hits[0]?.item.id ?? null);
  };

  return (
    <section ref={ref} id="demo" data-section="" className="section demo-section">
      <div className="container">
        <div className={`demo-head reveal${visible ? " is-visible" : ""}`}>
          <div>
            <span className="section-eyebrow">{t.demo.eyebrow}</span>
            <h2 className="section-title">{t.demo.title}</h2>
            <p className="section-lead">{t.demo.subtitle}</p>
          </div>
          <span className="demo-badge" data-frame="">
            {t.demo.hint}
          </span>
        </div>

        <div className={`demo-presets reveal${visible ? " is-visible" : ""}`}>
          <span className="demo-presets-label">{t.demo.presetsLabel}</span>
          <div className="demo-preset-list">
            {t.demo.presets.map((preset) => {
              const active = query.trim() === preset.query;
              return (
                <button
                  key={preset.query}
                  type="button"
                  data-frame=""
                  data-slot=""
                  className={`demo-preset-chip${active ? " is-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => selectPreset(preset.query)}
                >
                  <span className="demo-preset-query">{preset.query}</span>
                  <span className="demo-preset-note">{preset.note}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className={`demo-mock-wrap reveal${visible ? " is-visible" : ""}`} data-frame="">
          <MockApp
            mode="interactive"
            query={query}
            onQueryChange={setQuery}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            ariaLabel={t.demo.searchAria}
          />
        </div>
      </div>
    </section>
  );
}
