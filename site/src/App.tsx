import { useGithubRelease, useIsNonWindows } from "./github/useGithubRelease";
import type { Lang } from "./i18n";
import { LangProvider } from "./i18n/LangProvider";
import { BrushDivider } from "./ink/BrushDivider";
import { InkFilterDefs } from "./ink/InkFilter";
import { Demo } from "./sections/Demo";
import { Download } from "./sections/Download";
import { Faq } from "./sections/Faq";
import { Features } from "./sections/Features";
import { Flow } from "./sections/Flow";
import { Footer } from "./sections/Footer";
import { Hero } from "./sections/Hero";
import { Nav } from "./sections/Nav";
import { Privacy } from "./sections/Privacy";
import { Tech } from "./sections/Tech";
import { useTheme } from "./theme/useTheme";

type AppProps = {
  initialLang?: Lang;
};

export function App({ initialLang }: AppProps = {}) {
  const { mode, cycleTheme } = useTheme();
  const release = useGithubRelease();
  const isNonWindows = useIsNonWindows();

  return (
    <LangProvider initialLang={initialLang}>
      <InkFilterDefs />
      <Nav themeMode={mode} onCycleTheme={cycleTheme} starsText={release.starsText} />
      <main>
        <Hero release={release} isNonWindows={isNonWindows} />
        <Flow />
        <BrushDivider />
        <Demo />
        <BrushDivider />
        <Features />
        <BrushDivider />
        <Privacy />
        <BrushDivider />
        <Tech />
        <BrushDivider />
        <Download release={release} isNonWindows={isNonWindows} />
        <BrushDivider />
        <Faq />
      </main>
      <Footer />
    </LangProvider>
  );
}
