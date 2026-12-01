import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LangProvider } from "../i18n/LangProvider";
import { matchQuery } from "./matchQuery";
import { MockApp } from "./MockApp";
import { useHeroScript } from "./useScript";

describe("matchQuery preset queries (zh & en)", () => {
  it("matches time + orange + chart preset in zh and en", () => {
    const zhRes = matchQuery("上周那个橙色图表", "zh");
    expect(zhRes.hits[0]?.item.id).toBe("item-chart-orange");
    expect(zhRes.activeFilters).toContain("上周");
    expect(zhRes.activeFacets).toEqual(expect.arrayContaining(["橙色", "图表"]));

    const enRes = matchQuery("the orange chart from last week", "en");
    expect(enRes.hits[0]?.item.id).toBe("item-chart-orange");
    expect(enRes.activeFilters).toContain("last week");
    expect(enRes.activeFacets).toEqual(expect.arrayContaining(["orange", "chart"]));
  });

  it("matches app filter + fulltext preset in zh and en", () => {
    const zhRes = matchQuery("app:微信 报销", "zh");
    expect(zhRes.hits.length).toBeGreaterThanOrEqual(2);
    expect(zhRes.hits.every((h) => h.item.zh.sourceApp === "微信")).toBe(true);
    expect(zhRes.hits[0]?.matchedTerms).toContain("报销");

    const enRes = matchQuery("app:WeChat reimbursement", "en");
    expect(enRes.hits.length).toBeGreaterThanOrEqual(2);
    expect(enRes.hits.every((h) => h.item.en.sourceApp === "WeChat")).toBe(true);
  });

  it("matches #tag + exact phrase preset in zh and en", () => {
    const zhRes = matchQuery('#设计 "登录页"', "zh");
    expect(zhRes.hits.length).toBeGreaterThanOrEqual(2);
    expect(zhRes.hits[0]?.item.id).toBe("item-design-login");
    expect(zhRes.hits[0]?.matchedTerms).toContain("登录页");

    const enRes = matchQuery('#design "login page"', "en");
    expect(enRes.hits.length).toBeGreaterThanOrEqual(2);
    expect(enRes.hits[0]?.item.id).toBe("item-design-login");
  });

  it("matches pure semantic recall preset in zh and en", () => {
    const zhRes = matchQuery("白板上的公式推导", "zh");
    expect(zhRes.hits[0]?.item.id).toBe("item-whiteboard-formula");
    expect(zhRes.hits[0]?.semanticScore).toBeGreaterThan(0.7);

    const enRes = matchQuery("formula derivation on a whiteboard", "en");
    expect(enRes.hits[0]?.item.id).toBe("item-whiteboard-formula");
    expect(enRes.hits[0]?.semanticScore).toBeGreaterThan(0.7);
  });

  it("returns empty hits when nothing matches", () => {
    const res = matchQuery("不存在的火星火箭蓝图xyz", "zh");
    expect(res.hits).toHaveLength(0);
  });
});

describe("MockApp", () => {
  it("never renders unimplemented V0.5 features (inbox / collections / starred)", () => {
    render(
      <LangProvider initialLang="zh">
        <MockApp
          mode="interactive"
          query=""
          onQueryChange={vi.fn()}
          selectedId={null}
          onSelectId={vi.fn()}
        />
      </LangProvider>,
    );

    expect(screen.queryByText("收件箱")).not.toBeInTheDocument();
    expect(screen.queryByText("合集")).not.toBeInTheDocument();
    expect(screen.queryByText("星标")).not.toBeInTheDocument();
  });

  it("opens detail without OCR overlay boxes, shows demo toast on action, and closes on Escape", () => {
    const onSelectId = vi.fn();
    const { container } = render(
      <LangProvider initialLang="zh">
        <MockApp
          mode="interactive"
          query="上周那个橙色图表"
          onQueryChange={vi.fn()}
          selectedId="item-chart-orange"
          onSelectId={onSelectId}
        />
      </LangProvider>,
    );

    expect(screen.getByText("VR-0142")).toBeInTheDocument();
    expect(container.querySelector(".mock-ocr-box")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "复制原图" }));
    expect(screen.getByText("演示模式下不可用")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSelectId).toHaveBeenCalledWith(null);
  });

  it("shows empty state message when query has no hits", () => {
    render(
      <LangProvider initialLang="zh">
        <MockApp
          mode="interactive"
          query="完全不匹配的词条zzz"
          onQueryChange={vi.fn()}
          selectedId={null}
          onSelectId={vi.fn()}
        />
      </LangProvider>,
    );
    expect(screen.getByText("演示库里没有找到，装上试试你自己的素材。")).toBeInTheDocument();
  });
});

describe("useHeroScript", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation(() => ({ matches: false })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("types query and pauses immediately when pause() is called", () => {
    const { result } = renderHook(() => useHeroScript("zh", true));
    expect(result.current.query).toBe("");

    act(() => {
      vi.advanceTimersByTime(500);
    });
    const partial = result.current.query;
    expect(partial.length).toBeGreaterThan(0);

    act(() => {
      result.current.pause();
      vi.advanceTimersByTime(5000);
    });
    expect(result.current.paused).toBe(true);
    expect(result.current.query).toBe(partial);
    expect(result.current.selectedId).toBeNull();
  });
});
