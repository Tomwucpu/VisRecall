import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./styles/landing.css";
import { App } from "./App";
import { detectInitialLang } from "./i18n";

const rootEl = document.getElementById("root")!;
const initialLang = detectInitialLang();

const tree = (
  <StrictMode>
    <App initialLang={initialLang} />
  </StrictMode>
);

// 静态预渲染内容为中文版：中文访客走 hydrateRoot；英文访客或 dev 空容器直接 createRoot，避免 hydration 不一致
if (rootEl.hasChildNodes() && initialLang === "zh") {
  hydrateRoot(rootEl, tree);
} else {
  rootEl.innerHTML = "";
  createRoot(rootEl).render(tree);
}
