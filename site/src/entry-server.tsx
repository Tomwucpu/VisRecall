import { renderToString } from "react-dom/server";
import { App } from "./App";

export function renderZh(): string {
  return renderToString(<App initialLang="zh" />);
}
