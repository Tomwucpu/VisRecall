import type { SiteMessages } from "./zh";

/** 收集所有使用衬线展示字体（Display / H2 / 竖排题字 / 印章）的字符，供子集化脚本与单测复用 */
export function collectDisplayTextFromMessages(m: SiteMessages): string {
  return [
    m.hero.title,
    m.hero.vertical,
    m.flow.title,
    ...m.flow.steps.map((s) => s.num),
    m.demo.title,
    m.features.title,
    ...m.features.items.map((i) => i.seal),
    m.privacy.title,
    m.privacy.vertical,
    m.tech.title,
    m.download.title,
    m.download.liteTitle,
    m.download.offlineTitle,
    m.download.envTitle,
    m.faq.title,
    "忆",
  ].join("");
}
