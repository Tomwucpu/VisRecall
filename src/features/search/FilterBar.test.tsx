import { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { SortOption } from "../../lib/filters";
import { FilterBar } from "./FilterBar";
import { useItemFilters } from "./useItemFilters";

/** 用一个真实 controller 包住筛选条，断言「用户操作 → 条件与交互状态」。 */
function Harness({
  tagOptions = ["工作", "财务", "品牌视觉"],
  withChrome = false,
}: {
  tagOptions?: string[];
  withChrome?: boolean;
}) {
  const controller = useItemFilters();
  const [sort, setSort] = useState<SortOption>("latest");
  const [selectionMode, setSelectionMode] = useState(false);

  return (
    <>
      <FilterBar
        controller={controller}
        tagOptions={tagOptions}
        title={withChrome ? "全部素材" : undefined}
        countLabel={withChrome ? " 24 项" : undefined}
        sort={withChrome ? sort : undefined}
        onSortChange={withChrome ? setSort : undefined}
        selectionMode={withChrome ? selectionMode : undefined}
        onToggleSelectionMode={withChrome ? () => setSelectionMode((v) => !v) : undefined}
      />
      <output data-testid="chips">
        {controller.chips.map((chip) => `${chip.category}:${chip.label}`).join("|")}
      </output>
      <output data-testid="time-bounds">
        {`${controller.apiFilters.timeFrom ?? "null"},${controller.apiFilters.timeTo ?? "null"}`}
      </output>
      <output data-testid="sort-value">{sort}</output>
    </>
  );
}

test("kind pill toggles a value, shows count badge, and clears via header button", () => {
  render(<Harness />);

  const trigger = screen.getByRole("button", { name: /^类型/ });
  fireEvent.click(trigger);
  const panel = screen.getByRole("dialog", { name: "类型筛选" });
  fireEvent.click(within(panel).getByLabelText("图片"));

  expect(screen.getByTestId("chips")).toHaveTextContent("kinds:图片");
  expect(trigger).toHaveTextContent("1");

  // 面板保持打开，点击清空立即清除。
  expect(panel).toBeInTheDocument();
  fireEvent.click(within(panel).getByRole("button", { name: "清空" }));
  expect(screen.getByTestId("chips")).toHaveTextContent("");
});

test("time preset uses draft preview until confirmed and discards on cancel", () => {
  render(<Harness />);

  // 选中近 7 天后点取消：不生效。
  fireEvent.click(screen.getByRole("button", { name: /时间/ }));
  const dialog1 = screen.getByRole("dialog", { name: "时间筛选" });
  fireEvent.click(within(dialog1).getByRole("button", { name: "近 7 天" }));
  fireEvent.click(within(dialog1).getByRole("button", { name: "取消" }));
  expect(screen.queryByRole("dialog", { name: "时间筛选" })).not.toBeInTheDocument();
  expect(screen.getByTestId("chips")).toHaveTextContent("");

  // 重新打开选中近 7 天后点确定：生效并更新触发按钮文字与 chip。
  fireEvent.click(screen.getByRole("button", { name: /时间/ }));
  const dialog2 = screen.getByRole("dialog", { name: "时间筛选" });
  fireEvent.click(within(dialog2).getByRole("button", { name: "近 7 天" }));
  fireEvent.click(within(dialog2).getByRole("button", { name: "确定" }));

  expect(screen.queryByRole("dialog", { name: "时间筛选" })).not.toBeInTheDocument();
  expect(screen.getByTestId("chips")).toHaveTextContent("time:近 7 天");
  expect(screen.getByRole("button", { name: "近 7 天" })).toBeInTheDocument();
});

test("time panel supports calendar date selection, time input, and follow-now toggle", () => {
  render(<Harness />);

  fireEvent.click(screen.getByRole("button", { name: /时间/ }));
  const dialog = screen.getByRole("dialog", { name: "时间筛选" });

  // 先选「当天」，再修改开始时间并勾选「结束时间跟随当前时刻」。
  fireEvent.click(within(dialog).getByRole("button", { name: "当天" }));
  fireEvent.change(within(dialog).getByLabelText("开始时间"), { target: { value: "09:30" } });

  const followCheckbox = within(dialog).getByRole("checkbox", { name: "结束时间跟随当前时刻" });
  fireEvent.click(followCheckbox);
  expect(followCheckbox).toHaveAttribute("aria-checked", "true");
  expect(within(dialog).getByLabelText("结束时间")).toBeDisabled();

  fireEvent.click(within(dialog).getByRole("button", { name: "确定" }));

  // 跟随当前时刻时，timeTo 应为 null，且文案以「~ 现在」结尾。
  expect(screen.getByTestId("chips").textContent).toMatch(/09:30 ~ 现在$/);
  expect(screen.getByTestId("time-bounds").textContent).toMatch(/^\d+,null$/);
});

test("tag panel supports live search, multi-select, count info, and clear selected", () => {
  render(<Harness />);

  fireEvent.click(screen.getByRole("button", { name: /标签/ }));
  const dialog = screen.getByRole("dialog", { name: "标签筛选" });

  // 搜索过滤
  const search = within(dialog).getByLabelText("搜索标签");
  fireEvent.change(search, { target: { value: "品牌" } });
  expect(within(dialog).getByLabelText("品牌视觉")).toBeInTheDocument();
  expect(within(dialog).queryByLabelText("工作")).not.toBeInTheDocument();

  // 无匹配提示
  fireEvent.change(search, { target: { value: "不存在的标签" } });
  expect(within(dialog).getByText("未找到匹配「不存在的标签」的标签")).toBeInTheDocument();

  // 清空搜索并多选
  fireEvent.click(within(dialog).getByRole("button", { name: "清空搜索" }));
  fireEvent.click(within(dialog).getByLabelText("工作"));
  fireEvent.click(within(dialog).getByLabelText("财务"));
  expect(within(dialog).getByText("已选 2 项")).toBeInTheDocument();
  expect(screen.getByTestId("chips")).toHaveTextContent("tags:工作|tags:财务");

  // 清空已选
  fireEvent.click(within(dialog).getByRole("button", { name: "清空已选" }));
  expect(within(dialog).getByText("已选 0 项")).toBeInTheDocument();
  expect(screen.getByTestId("chips")).toHaveTextContent("");
});

test("Escape closes the panel and returns focus to the trigger button", () => {
  render(<Harness />);

  const pill = screen.getByRole("button", { name: /状态/ });
  fireEvent.click(pill);
  expect(screen.getByRole("dialog", { name: "状态筛选" })).toBeInTheDocument();

  fireEvent.keyDown(screen.getByRole("dialog", { name: "状态筛选" }), { key: "Escape" });
  expect(screen.queryByRole("dialog", { name: "状态筛选" })).not.toBeInTheDocument();
  expect(pill).toHaveFocus();
});

test("empty tag list shows a placeholder instead of an empty panel", () => {
  render(<Harness tagOptions={[]} />);

  fireEvent.click(screen.getByRole("button", { name: /标签/ }));
  expect(screen.getByText("还没有标签")).toBeInTheDocument();
});

test("active bar removes single chip and resets all filters, and chrome supports sort & select mode", () => {
  render(<Harness withChrome />);

  expect(screen.getByRole("heading", { name: "全部素材" })).toBeInTheDocument();
  expect(screen.getByText(" 24 项")).toBeInTheDocument();

  // 选择排序方式
  fireEvent.click(screen.getByRole("button", { name: "排序：最新添加" }));
  fireEvent.click(screen.getByRole("button", { name: "最早添加" }));
  expect(screen.getByTestId("sort-value")).toHaveTextContent("oldest");
  expect(screen.getByRole("button", { name: "排序：最早添加" })).toBeInTheDocument();

  // 切换选择模式
  const selectBtn = screen.getByRole("button", { name: "选择" });
  fireEvent.click(selectBtn);
  expect(selectBtn).toHaveTextContent("退出选择");
  expect(selectBtn).toHaveAttribute("aria-pressed", "true");

  // 勾选类型与状态后通过底部条单删与全部重置
  fireEvent.click(screen.getByRole("button", { name: /类型/ }));
  fireEvent.click(screen.getByLabelText("图片"));
  fireEvent.click(screen.getByRole("button", { name: /状态/ }));
  fireEvent.click(screen.getByLabelText("正常"));

  expect(screen.getByText("已筛选：")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "移除 类型：图片" }));
  expect(screen.getByTestId("chips")).toHaveTextContent("statuses:正常");

  fireEvent.click(screen.getByRole("button", { name: "重置筛选" }));
  expect(screen.getByTestId("chips")).toHaveTextContent("");
  expect(screen.queryByText("已筛选：")).not.toBeInTheDocument();
});
