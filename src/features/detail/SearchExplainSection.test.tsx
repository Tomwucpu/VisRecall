import { render, screen } from "@testing-library/react";

import { parseSnippetSegments, type ExplanationDto } from "../../lib/searchTypes";
import { SearchExplainSection } from "./SearchExplainSection";

const base: ExplanationDto = {
  filters: [],
  terms: [],
  semantic: false,
  semanticScore: null,
  semanticRank: null,
  ftsRank: null,
  snippet: null,
};

test("parses snippet markers safely into plain and highlighted segments", () => {
  expect(parseSnippetSegments("季度营收«漏斗图»与«转化率»分析")).toEqual([
    { text: "季度营收", hit: false },
    { text: "漏斗图", hit: true },
    { text: "与", hit: false },
    { text: "转化率", hit: true },
    { text: "分析", hit: false },
  ]);
  expect(parseSnippetSegments("无高亮片段")).toEqual([{ text: "无高亮片段", hit: false }]);
});

test("renders dual-channel hit with semantic score, ranks, highlighted snippet and filters", () => {
  const { container } = render(
    <SearchExplainSection
      explanation={{
        filters: ["#工作", "来自 chrome"],
        terms: ["漏斗图", "转化率"],
        semantic: true,
        semanticScore: 0.842,
        semanticRank: 1,
        ftsRank: 2,
        snippet: "季度营收«漏斗图»与<script>«转化率»</script>对比",
      }}
      semanticReady
    />,
  );

  expect(screen.getByText("检索命中")).toBeInTheDocument();
  expect(screen.getByText("语义 + 字面双路")).toBeInTheDocument();
  expect(screen.getByText("84%")).toBeInTheDocument();
  expect(screen.getByText("#1")).toBeInTheDocument();
  expect(screen.getByText("#2")).toBeInTheDocument();
  expect(screen.getByText("#工作")).toBeInTheDocument();
  expect(screen.getByText("来自 chrome")).toBeInTheDocument();

  const marks = Array.from(container.querySelectorAll("mark.d-explain-mark")).map(
    (node) => node.textContent,
  );
  expect(marks).toEqual(["漏斗图", "转化率"]);
  // 原文里的 HTML 标签必须作为纯文本渲染，不能注入真实 DOM script 节点
  expect(container.querySelector("script")).toBeNull();
  expect(container.querySelector(".d-explain-snippet")?.textContent).toContain("<script>");
});

test("renders pure semantic recall clearly", () => {
  render(
    <SearchExplainSection
      explanation={{
        ...base,
        semantic: true,
        semanticScore: 0.79,
        semanticRank: 1,
      }}
      semanticReady
    />,
  );

  expect(screen.getByText("纯语义召回")).toBeInTheDocument();
  expect(screen.getByText("79%")).toBeInTheDocument();
  expect(screen.getByText("无字面直接匹配")).toBeInTheDocument();
});

test("renders semantic degraded hint when engine is not ready", () => {
  render(
    <SearchExplainSection
      explanation={{
        ...base,
        terms: ["发票"],
        ftsRank: 1,
      }}
      semanticReady={false}
    />,
  );

  expect(screen.getByText("字面匹配", { selector: ".d-sec-meta" })).toBeInTheDocument();
  expect(screen.getByText(/语义引擎未就绪/)).toBeInTheDocument();
  expect(screen.getByText("发票")).toBeInTheDocument();
});

test("renders filter-only hits including relaxed solo facet without misleading semantic miss", () => {
  render(
    <SearchExplainSection
      explanation={{
        ...base,
        filters: ["主色 红", "条件已放宽"],
      }}
      semanticReady
    />,
  );

  expect(screen.getByText("筛选条件匹配")).toBeInTheDocument();
  expect(screen.getByText("主色 红")).toBeInTheDocument();
  expect(screen.getByText("条件已放宽")).toBeInTheDocument();
  expect(screen.queryByText("未进入语义相关区间")).not.toBeInTheDocument();
});
