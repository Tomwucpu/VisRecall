import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import { SearchBar } from "./SearchBar";

/** 受控输入需要在测试里给一个会写回 value 的宿主。 */
function Harness({ onValue }: { onValue?: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SearchBar
      value={value}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
      busy={false}
      semanticReady={false}
    />
  );
}

test("types into the search box and reports each value", () => {
  const seen: string[] = [];
  render(<Harness onValue={(value) => seen.push(value)} />);
  const input = screen.getByLabelText("搜索素材");
  fireEvent.change(input, { target: { value: "发票" } });
  expect(input).toHaveValue("发票");
  expect(seen).toEqual(["发票"]);
});

test("clears with Escape and does not render redundant text clear button", () => {
  render(<Harness />);
  const input = screen.getByLabelText("搜索素材");
  fireEvent.change(input, { target: { value: "橙色 漏斗图" } });
  expect(screen.queryByRole("button", { name: "清空搜索" })).not.toBeInTheDocument();
  expect(screen.queryByText("清空")).not.toBeInTheDocument();

  fireEvent.keyDown(input, { key: "Escape" });
  expect(input).toHaveValue("");
});

test("does not bind Ctrl+K and shows the degraded hint when semantics is off", () => {
  render(<Harness />);
  const input = screen.getByLabelText("搜索素材");
  expect(input).not.toHaveFocus();
  expect(screen.queryByText("Ctrl K")).not.toBeInTheDocument();
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  expect(input).not.toHaveFocus();
  expect(screen.getByText("语义未就绪")).toBeInTheDocument();
});

test("shows search elapsed time only when query is active and not busy", () => {
  const { rerender } = render(
    <SearchBar value="发票" onChange={() => {}} busy={false} tookMs={18} />,
  );
  expect(screen.getByText("18 ms")).toBeInTheDocument();

  rerender(<SearchBar value="发票" onChange={() => {}} busy tookMs={18} />);
  expect(screen.queryByText("18 ms")).not.toBeInTheDocument();

  rerender(<SearchBar value="" onChange={() => {}} busy={false} tookMs={18} />);
  expect(screen.queryByText("18 ms")).not.toBeInTheDocument();
});
