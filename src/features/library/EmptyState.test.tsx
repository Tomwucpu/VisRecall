import { fireEvent, render, screen } from "@testing-library/react";
import { EmptyState } from "./EmptyState";

test("空库显示添加素材入口，点击后打开共用导入流程", () => {
  const onAdd = vi.fn();
  render(<EmptyState onAdd={onAdd} />);

  expect(screen.getByRole("heading", { name: "还没有素材" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "＋ 添加素材" }));
  expect(onAdd).toHaveBeenCalledTimes(1);
});
