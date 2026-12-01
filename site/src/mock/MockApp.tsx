import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { AppIcon } from "../components/AppIcon";
import { useLang } from "../i18n";
import { isReducedMotion } from "../ink/introState";
import { getDemoTags, MOCK_ITEMS } from "./mockData";
import { matchQuery, type MockSearchHit } from "./matchQuery";
import { ThumbArt } from "./ThumbArt";

type MockAppProps = {
  mode: "hero" | "interactive";
  query: string;
  onQueryChange: (next: string) => void;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  onUserInteract?: () => void;
  ariaLabel?: string;
};

function formatCount(template: string, n: number): string {
  return template.replace("{n}", String(n));
}

function buildExplainSegments(
  hit: MockSearchHit,
  t: ReturnType<typeof useLang>["t"],
): string[] {
  const parts: string[] = [];
  if (hit.matchedTerms.length > 0) {
    parts.push(t.demo.explainFulltext.replace("{terms}", hit.matchedTerms.join(" / ")));
  }
  if (hit.semanticScore !== null) {
    parts.push(t.demo.explainSemantic.replace("{score}", hit.semanticScore.toFixed(2)));
  }
  if (hit.matchedFacets.length > 0) {
    parts.push(t.demo.explainFacet.replace("{facets}", hit.matchedFacets.join(" / ")));
  }
  if (hit.matchedFilters.length > 0) {
    parts.push(t.demo.explainFilter.replace("{filters}", hit.matchedFilters.join(" · ")));
  }
  return parts;
}

/**
 * 参照 docs/prototype/index.html 与真实 V0.1 源码重绘的可交互桌面界面模型。
 * 严格不包含未实现的 V0.5 功能（无收件箱 / 合集 / 星标）。
 */
export function MockApp({
  mode,
  query,
  onQueryChange,
  selectedId,
  onSelectId,
  onUserInteract,
  ariaLabel,
}: MockAppProps) {
  const { lang, t } = useLang();
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const searchResult = useMemo(() => matchQuery(query, lang), [query, lang]);
  const tags = useMemo(() => getDemoTags(lang), [lang]);

  // FLIP 网格重排动画
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const orderKey = searchResult.hits.map((h) => h.item.id).join(",");

  useLayoutEffect(() => {
    if (isReducedMotion()) {
      return;
    }
    const nextRects = new Map<string, DOMRect>();
    cardRefs.current.forEach((el, id) => {
      nextRects.set(id, el.getBoundingClientRect());
    });

    if (prevRectsRef.current.size > 0) {
      nextRects.forEach((next, id) => {
        const prev = prevRectsRef.current.get(id);
        const el = cardRefs.current.get(id);
        if (!prev || !el || typeof el.animate !== "function") return;
        const dx = prev.left - next.left;
        const dy = prev.top - next.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          el.animate(
            [
              { transform: `translate(${dx}px, ${dy}px)` },
              { transform: "translate(0, 0)" },
            ],
            { duration: 360, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
          );
        }
      });
    }
    prevRectsRef.current = nextRects;
  }, [orderKey]);

  // Esc 关闭详情面板
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onSelectId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId, onSelectId]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showDemoToast = useCallback(() => {
    onUserInteract?.();
    setToast(t.demo.toast);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, [onUserInteract, t.demo.toast]);

  const toggleTag = (tagName: string) => {
    onUserInteract?.();
    const token = `#${tagName}`;
    if (query.includes(token)) {
      onQueryChange(query.replace(token, "").replace(/\s+/g, " ").trim());
    } else {
      onQueryChange(query ? `${query} ${token}` : token);
    }
  };

  const selectedHit =
    searchResult.hits.find((h) => h.item.id === selectedId) ??
    (selectedId
      ? {
          item: MOCK_ITEMS.find((i) => i.id === selectedId) ?? MOCK_ITEMS[0],
          score: 1,
          hitKind: "filter" as const,
          matchedTerms: [],
          matchedFacets: [],
          matchedFilters: [],
          semanticScore: null,
          highlightCount: 0,
        }
      : null);

  const topHit = query.trim() && searchResult.hits.length > 0 ? searchResult.hits[0] : null;
  const explainSegments = topHit ? buildExplainSegments(topHit, t) : [];

  const hitBadgeText = (kind: MockSearchHit["hitKind"]) => {
    switch (kind) {
      case "fts":
        return t.demo.hitFts;
      case "semantic":
        return t.demo.hitSemantic;
      case "hybrid":
        return t.demo.hitHybrid;
      case "filter":
        return t.demo.hitFilter;
    }
  };

  const visibleHits = mode === "hero" ? searchResult.hits.slice(0, 8) : searchResult.hits;

  return (
    <div
      className={`mock-window mock-mode-${mode}${selectedId ? " has-detail" : ""}`}
      role={mode === "hero" ? "img" : "region"}
      aria-label={ariaLabel ?? t.hero.mockAria}
      onMouseEnter={onUserInteract}
      onFocus={onUserInteract}
    >
      {/* 模拟无边框标题栏 */}
      <div className="mock-titlebar" data-frame="" aria-hidden="true">
        <div className="mock-brand">
          <AppIcon size={18} />
          <span>VisRecall</span>
        </div>
        <div className="mock-win-controls">
          <span />
          <span />
          <span />
        </div>
      </div>

      <div className="mock-workspace">
        {/* 侧栏：严格只放 V0.1 已实现的「全部素材」+ 常用标签 + 存储条 */}
        <aside className="mock-sidebar" data-frame="">
          <div className="mock-side-scroll">
            <div className="mock-side-head">{t.demo.library}</div>
            <div className="mock-side-item is-active" data-frame="" aria-current="page">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M12 3.6l8.4 4.6L12 12.8 3.6 8.2 12 3.6z" />
                <path d="M3.6 13L12 17.6 20.4 13" strokeLinecap="round" />
              </svg>
              <span>{t.demo.allItems}</span>
              <span className="mock-count">{MOCK_ITEMS.length}</span>
            </div>

            <div className="mock-side-head mock-side-head-tags">{t.demo.tagsTitle}</div>
            <div className="mock-tag-cloud">
              {tags.slice(0, 8).map((tag) => {
                const active = query.includes(`#${tag.name}`);
                return (
                  <button
                    key={tag.name}
                    type="button"
                    data-frame=""
                    className={`mock-tag-chip${active ? " is-active" : ""}`}
                    onClick={() => toggleTag(tag.name)}
                    tabIndex={mode === "hero" ? -1 : 0}
                  >
                    <span>#{tag.name}</span>
                    <span className="mock-tag-n">{tag.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mock-side-foot" data-frame="">
            <div className="mock-storage-line">
              <span>{t.demo.storageUsed}</span>
              <span>{t.demo.storageCap}</span>
            </div>
            <div className="mock-storage-bar">
              <i style={{ width: "26%" }} />
            </div>
          </div>
        </aside>

        {/* 主栏 */}
        <div className="mock-main" data-frame="">
          <div className="mock-main-head">
            <div className="mock-crumbs">
              <span>{t.demo.library}</span>
              <span>/</span>
              <strong>{t.demo.allItems}</strong>
            </div>

            <div className="mock-search-bar" data-frame="">
              <svg
                className="mock-search-ico"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="6.2" />
                <path d="M16 16l4 4" />
              </svg>
              <input
                type="text"
                className="mock-search-input"
                value={query}
                onChange={(e) => {
                  onUserInteract?.();
                  onQueryChange(e.target.value);
                }}
                placeholder={t.demo.placeholder}
                aria-label={t.demo.searchAria}
                tabIndex={mode === "hero" ? -1 : 0}
                autoComplete="off"
                spellCheck={false}
              />
              {query ? (
                <button
                  type="button"
                  className="mock-clear-btn"
                  aria-label={t.demo.clearAria}
                  onClick={() => {
                    onUserInteract?.();
                    onQueryChange("");
                    onSelectId(null);
                  }}
                  tabIndex={mode === "hero" ? -1 : 0}
                >
                  ×
                </button>
              ) : (
                <span className="mock-kbd" aria-hidden="true">
                  Ctrl K
                </span>
              )}
            </div>

            {/* 命中解释栏 ExplainBar */}
            {query.trim() && topHit && explainSegments.length > 0 && (
              <div className="mock-explain" role="status" aria-live="polite">
                <span className="mock-explain-dot" aria-hidden="true" />
                <span className="mock-explain-text">{explainSegments.join(" · ")}</span>
                {topHit.highlightCount > 0 && (
                  <span className="mock-explain-badge">
                    {formatCount(t.demo.ocrHighlightBadge, topHit.highlightCount)}
                  </span>
                )}
              </div>
            )}

            <div className="mock-result-bar">
              <div className="mock-result-title">
                <span>{t.demo.allItems}</span>
                <span className="mock-result-count">
                  {formatCount(t.demo.foundCount, searchResult.hits.length)}
                </span>
              </div>
              <span className="mock-sort-label">{t.demo.sortRelevance}</span>
            </div>
          </div>

          <div className="mock-grid-scroll">
            {visibleHits.length === 0 ? (
              <div className="mock-empty">
                <p>{t.demo.empty}</p>
                <button
                  type="button"
                  className="mock-empty-reset"
                  onClick={() => {
                    onUserInteract?.();
                    onQueryChange("");
                  }}
                >
                  {t.demo.resetQuery}
                </button>
              </div>
            ) : (
              <div className="mock-grid">
                {visibleHits.map((hit, idx) => {
                  const loc = hit.item[lang];
                  const isSelected = selectedId === hit.item.id;
                  const isTopHit = Boolean(query.trim()) && idx === 0;
                  return (
                    <button
                      key={hit.item.id}
                      ref={(el) => {
                        if (el) cardRefs.current.set(hit.item.id, el);
                        else cardRefs.current.delete(hit.item.id);
                      }}
                      type="button"
                      data-frame=""
                      className={`mock-card${isSelected ? " is-selected" : ""}${isTopHit ? " is-top-hit" : ""}`}
                      onClick={() => {
                        onUserInteract?.();
                        onSelectId(isSelected ? null : hit.item.id);
                      }}
                      aria-pressed={isSelected}
                      tabIndex={mode === "hero" ? -1 : 0}
                    >
                      <div className="mock-card-thumb">
                        <ThumbArt art={hit.item.art} />
                        {query.trim() && (
                          <span className="mock-hit-pill">{hitBadgeText(hit.hitKind)}</span>
                        )}
                      </div>
                      <div className="mock-card-meta">
                        <div className="mock-card-title-row">
                          <span
                            className="mock-hue-dot"
                            style={{ "--hue": hit.item.hue } as CSSProperties}
                            aria-hidden="true"
                          />
                          <span className="mock-card-title">{loc.title}</span>
                        </div>
                        <div className="mock-card-sub">
                          <span>{loc.sourceApp}</span>
                          <span>·</span>
                          <span>{loc.timeLabel}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* 右侧详情面板 */}
        {selectedHit && (
          <aside className="mock-detail" aria-label={t.demo.detailTitle}>
            <div className="mock-detail-head">
              <span className="mock-detail-label">{t.demo.detailTitle}</span>
              <div className="mock-detail-head-right">
                <span className="mock-detail-code">{selectedHit.item.code}</span>
                <button
                  type="button"
                  className="mock-detail-close"
                  aria-label={t.demo.detailClose}
                  onClick={() => {
                    onUserInteract?.();
                    onSelectId(null);
                  }}
                  tabIndex={mode === "hero" ? -1 : 0}
                >
                  ×
                </button>
              </div>
            </div>
            <div className="mock-detail-body">
              <div className="mock-detail-preview">
                <ThumbArt art={selectedHit.item.art} />
              </div>
              <h4 className="mock-detail-title">{selectedHit.item[lang].title}</h4>
              <div className="mock-detail-meta">
                <span>{selectedHit.item[lang].sourceApp}</span>
                <span>·</span>
                <span>{selectedHit.item[lang].timeLabel}</span>
              </div>

              <div className="mock-detail-actions">
                <button
                  type="button"
                  className="mock-action-btn"
                  onClick={showDemoToast}
                  tabIndex={mode === "hero" ? -1 : 0}
                >
                  {t.demo.detailCopyOriginal}
                </button>
                <button
                  type="button"
                  className="mock-action-btn"
                  onClick={showDemoToast}
                  tabIndex={mode === "hero" ? -1 : 0}
                >
                  {t.demo.detailCopyText}
                </button>
                <button
                  type="button"
                  className="mock-action-btn"
                  onClick={showDemoToast}
                  tabIndex={mode === "hero" ? -1 : 0}
                >
                  {t.demo.detailReparse}
                </button>
              </div>

              <div className="mock-detail-block">
                <div className="mock-block-label">{t.demo.detailTags}</div>
                <div className="mock-detail-tags">
                  {selectedHit.item[lang].tags.map((tag) => (
                    <span key={tag} className="mock-detail-tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mock-detail-block">
                <div className="mock-block-label">{t.demo.detailAiSummary}</div>
                <p className="mock-block-text">{selectedHit.item[lang].summary}</p>
              </div>

              <div className="mock-detail-block">
                <div className="mock-block-label">{t.demo.detailOcr}</div>
                <p className="mock-block-text mock-ocr-text">{selectedHit.item[lang].ocr}</p>
              </div>
            </div>
          </aside>
        )}
      </div>

      {toast && (
        <div className="mock-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
