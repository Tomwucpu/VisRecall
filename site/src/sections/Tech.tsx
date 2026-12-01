import type { CSSProperties } from "react";
import { REPO_URL } from "../github/types";
import { useReveal } from "../hooks/useReveal";
import { useLang } from "../i18n";
import { GitHubIcon } from "./Nav";

export function Tech() {
  const { t } = useLang();
  const { ref, visible } = useReveal<HTMLElement>();
  const d = t.tech.diagram;

  return (
    <section ref={ref} id="tech" data-section="" className="section tech-section">
      <div className="container">
        <div className={`tech-head reveal${visible ? " is-visible" : ""}`}>
          <span className="section-eyebrow">{t.tech.eyebrow}</span>
          <h2 className="section-title">{t.tech.title}</h2>
          <p className="section-lead">{t.tech.body}</p>
        </div>

        <div className="tech-badges">
          {t.tech.badges.map((badge, idx) => (
            <div
              key={badge.label}
              data-frame=""
              className={`tech-badge reveal${visible ? " is-visible" : ""}`}
              style={{ "--reveal-delay": `${idx * 60}ms` } as CSSProperties}
            >
              <strong className="tech-badge-label" data-highlight="sweep">
                {badge.label}
              </strong>
              <span className="tech-badge-sub">{badge.sub}</span>
            </div>
          ))}
        </div>

        <div
          className={`tech-diagram-wrap reveal${visible ? " is-visible" : ""}`}
          data-frame=""
          role="img"
          aria-label={t.tech.diagramAria}
        >
          <svg
            className="tech-diagram-svg"
            data-draw-svg=""
            viewBox="0 0 1080 268"
            fill="none"
            focusable="false"
          >
            {/* 手绘风格连线 */}
            <path
              d="M 196 134 C 224 132, 236 136, 258 134"
              stroke="var(--ink-3)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path d="M 252 129 L 260 134 L 252 139" stroke="var(--ink-3)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

            <path
              d="M 432 134 C 460 134, 474 96, 502 92"
              stroke="var(--ink-3)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path d="M 496 87 L 504 92 L 496 97" stroke="var(--ink-3)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

            <path
              d="M 432 134 C 460 134, 474 176, 502 180"
              stroke="var(--ink-3)"
              strokeWidth="1.4"
              strokeDasharray="5 5"
              strokeLinecap="round"
            />
            <path d="M 496 175 L 504 180 L 496 185" stroke="var(--ink-3)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />

            <path
              d="M 754 92 C 788 94, 798 130, 826 134"
              stroke="var(--ink-3)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <path
              d="M 754 180 C 788 178, 798 138, 826 134"
              stroke="var(--ink-3)"
              strokeWidth="1.4"
              strokeDasharray="5 5"
              strokeLinecap="round"
            />
            <path d="M 820 129 L 828 134 L 820 139" stroke="var(--seal)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />

            {/* 节点 1：捕获 / 导入 */}
            <rect x="16" y="88" width="180" height="92" rx="10" fill="var(--frame)" stroke="var(--line-2)" strokeWidth="1.4" />
            <text x="34" y="126" fill="var(--ink)" fontSize="14.5" fontWeight="600" fontFamily="var(--sans)">
              {d.capture}
            </text>
            <text x="34" y="150" fill="var(--ink-3)" fontSize="11.5" fontFamily="var(--mono)">
              {d.captureSub}
            </text>

            {/* 节点 2：本地入库 */}
            <rect x="260" y="88" width="172" height="92" rx="10" fill="var(--frame)" stroke="var(--line-2)" strokeWidth="1.4" />
            <text x="278" y="126" fill="var(--ink)" fontSize="14.5" fontWeight="600" fontFamily="var(--sans)">
              {d.store}
            </text>
            <text x="278" y="150" fill="var(--ink-3)" fontSize="11.5" fontFamily="var(--mono)">
              {d.storeSub}
            </text>

            {/* 节点 3 外框：两阶段索引管线 */}
            <rect x="488" y="22" width="282" height="224" rx="12" fill="var(--surface-2)" fillOpacity="0.65" stroke="var(--line)" strokeWidth="1.2" />
            <text x="506" y="45" fill="var(--ink-3)" fontSize="11" fontFamily="var(--mono)" letterSpacing="0.06em">
              {d.pipeline}
            </text>

            {/* 阶段一（本地） */}
            <rect x="504" y="58" width="250" height="74" rx="9" fill="var(--frame)" stroke="var(--ink-3)" strokeWidth="1.3" />
            <text x="520" y="88" fill="var(--ink)" fontSize="13.5" fontWeight="600" fontFamily="var(--sans)">
              {d.stage1}
            </text>
            <text x="520" y="110" fill="var(--ink-2)" fontSize="11.5" fontFamily="var(--mono)">
              {d.stage1Sub}
            </text>

            {/* 阶段二（可选云端） */}
            <rect x="504" y="148" width="250" height="74" rx="9" fill="var(--frame)" stroke="var(--line-2)" strokeDasharray="5 4" strokeWidth="1.3" />
            <text x="520" y="178" fill="var(--ink-2)" fontSize="13.5" fontWeight="500" fontFamily="var(--sans)">
              {d.stage2}
            </text>
            <text x="520" y="200" fill="var(--ink-3)" fontSize="11.5" fontFamily="var(--mono)">
              {d.stage2Sub}
            </text>

            {/* 节点 4：三路召回 · RRF */}
            <rect x="830" y="80" width="234" height="108" rx="10" fill="var(--frame)" stroke="var(--seal)" strokeWidth="1.6" />
            <text x="848" y="122" fill="var(--ink)" fontSize="14.5" fontWeight="600" fontFamily="var(--sans)">
              {d.search}
            </text>
            <text x="848" y="148" fill="var(--ink-2)" fontSize="11.5" fontFamily="var(--mono)">
              {d.searchSub}
            </text>
          </svg>
        </div>

        <div className="tech-footer">
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            data-frame=""
            className="action-link-pill"
          >
            <GitHubIcon size={16} />
            <span>{t.tech.cta.replace(/\s*→$/, "")}</span>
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
    </section>
  );
}
