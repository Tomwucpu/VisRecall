import { parseSnippetSegments, type ExplanationDto } from "../../lib/searchTypes";

type Props = {
  explanation: ExplanationDto;
  /** 语义引擎是否就绪（未就绪时在语义行给出明确提示）。 */
  semanticReady?: boolean;
};

/**
 * 详情页白盒检索命中区块（仅搜索态选中素材时展示）。
 *
 * 采用与详情元信息一致的水墨编排：细线分隔的左对齐索引清单，无嵌套卡片、无彩点装饰；
 * 严格对应后端双路召回（语义向量 + 字面 FTS）与生效筛选条件。
 */
export function SearchExplainSection({ explanation, semanticReady = true }: Props) {
  const semanticScore =
    typeof explanation.semanticScore === "number" && Number.isFinite(explanation.semanticScore)
      ? explanation.semanticScore
      : null;
  const semanticPercent =
    semanticScore !== null ? Math.max(0, Math.min(100, Math.round(semanticScore * 100))) : null;
  const hasSemantic = explanation.semantic;
  const hasFts = explanation.terms.length > 0 || explanation.ftsRank != null;
  const hasFilters = explanation.filters.length > 0;
  const filterOnly = !hasSemantic && !hasFts && hasFilters;
  const snippetText = explanation.snippet?.trim() ?? "";
  const snippetSegments = snippetText.length > 0 ? parseSnippetSegments(snippetText) : [];

  const summaryMode =
    hasSemantic && hasFts
      ? "语义 + 字面双路"
      : hasSemantic
        ? "纯语义召回"
        : hasFts
          ? "字面匹配"
          : hasFilters
            ? "筛选条件匹配"
            : "检索结果";

  return (
    <section className="d-sec d-explain-sec" aria-label="检索命中解释">
      <div className="d-sec-head">
        <span className="label">检索命中</span>
        <span className="mono d-sec-meta">{summaryMode}</span>
      </div>

      <dl className="d-explain-list">
        {!filterOnly && (
          <>
            <div className="d-explain-row">
              <dt className="d-explain-key">语义</dt>
              <dd className="d-explain-val">
                {hasSemantic ? (
                  <div className="d-explain-line">
                    {semanticPercent !== null ? (
                      <>
                        <span
                          className="mono d-explain-pct"
                          title={`原始余弦相似度 ${semanticScore?.toFixed(3)}`}
                        >
                          {semanticPercent}%
                        </span>
                        <span className="d-explain-meter" aria-hidden="true">
                          <i style={{ width: `${semanticPercent}%` }} />
                        </span>
                      </>
                    ) : (
                      <span className="d-explain-text">已召回</span>
                    )}
                    {explanation.semanticRank != null && (
                      <span className="mono d-explain-rank" title="语义通道排名">
                        #{explanation.semanticRank}
                      </span>
                    )}
                  </div>
                ) : !semanticReady ? (
                  <span className="d-explain-warn">语义引擎未就绪，本次仅走字面/条件检索</span>
                ) : (
                  <span className="d-explain-muted">未进入语义相关区间</span>
                )}
              </dd>
            </div>

            <div className="d-explain-row">
              <dt className="d-explain-key">字面</dt>
              <dd className="d-explain-val">
                {hasFts ? (
                  <>
                    <div className="d-explain-line">
                      <div className="d-explain-terms">
                        {explanation.terms.length > 0 ? (
                          explanation.terms.map((term) => (
                            <span key={term} className="d-explain-term">
                              {term}
                            </span>
                          ))
                        ) : (
                          <span className="d-explain-muted">已匹配索引词</span>
                        )}
                      </div>
                      {explanation.ftsRank != null && (
                        <span className="mono d-explain-rank" title="字面通道排名">
                          #{explanation.ftsRank}
                        </span>
                      )}
                    </div>

                    {snippetSegments.length > 0 && (
                      <p className="d-explain-snippet">
                        {snippetSegments.map((segment, index) =>
                          segment.hit ? (
                            <mark key={index} className="d-explain-mark">
                              {segment.text}
                            </mark>
                          ) : (
                            <span key={index}>{segment.text}</span>
                          ),
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <span className="d-explain-muted">无字面直接匹配</span>
                )}
              </dd>
            </div>
          </>
        )}

        {hasFilters && (
          <div className="d-explain-row">
            <dt className="d-explain-key">筛选</dt>
            <dd className="d-explain-val">
              <div className="d-explain-filters">
                {explanation.filters.map((filter) => (
                  <span
                    key={filter}
                    className={`d-explain-filter${filter === "条件已放宽" ? " is-relaxed" : ""}`}
                  >
                    {filter}
                  </span>
                ))}
              </div>
              {filterOnly && !semanticReady && (
                <p className="d-explain-note">语义引擎未就绪，本次按筛选条件匹配。</p>
              )}
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
