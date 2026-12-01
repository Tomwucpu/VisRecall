import { useEffect, useState, type ReactNode } from "react";
import { useLang } from "../i18n";
import { isReducedMotion } from "../ink/introState";
import { HeroReadyContext } from "./heroReadyContext";
import { WincOrchestrator } from "./orchestrator";

/**
 * 挂载于 App 根部：管理 winc.si 协同光标建造入场与鼠标跟随光环。
 * - 首帧与 SSR 预渲染保持一致（不破坏 hydrateRoot）
 * - 客户端挂载后检测 reduced-motion，按会话立即触发并通知 Hero 启动实时演示脚本
 * - 语言切换时自动重建/清理残留 Range 与隐藏态，防止文字被剪裁卡住
 */
export function WincRevealProvider({ children }: { children: ReactNode }) {
  const { lang } = useLang();
  const [heroReady, setHeroReady] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (isReducedMotion()) {
      document.documentElement.classList.remove("is-preparing");
      setHeroReady(true);
      return;
    }

    const orchestrator = new WincOrchestrator({
      onHeroReady: () => setHeroReady(true),
    });

    void orchestrator.start();

    return () => {
      orchestrator.destroy();
    };
  }, [lang]);

  return (
    <HeroReadyContext.Provider value={heroReady}>{children}</HeroReadyContext.Provider>
  );
}
