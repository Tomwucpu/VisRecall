import { useEffect, useState } from "react";
import {
  FALLBACK_RELEASE,
  LATEST_RELEASE_URL,
  type ReleaseDisplayData,
} from "./types";

export const GH_CACHE_KEY = "vr_gh";
export const GH_CACHE_TTL_MS = 60 * 60 * 1000;
export const GH_TIMEOUT_MS = 4000;

const REPO_API = "https://api.github.com/repos/Tomwucpu/VisRecall";
const RELEASE_API = `${REPO_API}/releases/latest`;

type CachedEntry = {
  savedAt: number;
  data: ReleaseDisplayData;
};

type GhAsset = {
  name?: string;
  size?: number;
  browser_download_url?: string;
};

type GhReleasePayload = {
  tag_name?: string;
  html_url?: string;
  assets?: GhAsset[];
};

type GhRepoPayload = {
  stargazers_count?: number;
};

export function formatStars(count: number): string {
  if (!Number.isFinite(count) || count < 0) {
    return "0";
  }
  if (count < 1000) {
    return String(Math.floor(count));
  }
  const k = count / 1000;
  const rounded = Math.round(k * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}k`;
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "";
  }
  const mb = Math.max(1, Math.round(bytes / (1024 * 1024)));
  return `${mb} MB`;
}

export function detectNonWindows(
  platformOverride?: string,
  uaOverride?: string,
): boolean {
  if (platformOverride !== undefined) {
    return platformOverride.length > 0 && !/win/i.test(platformOverride);
  }
  if (uaOverride !== undefined) {
    return uaOverride.length > 0 && !/windows/i.test(uaOverride);
  }
  if (typeof navigator === "undefined") {
    return false;
  }
  const navWithUaData = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform = navWithUaData.userAgentData?.platform;
  if (platform && platform.length > 0) {
    return !/win/i.test(platform);
  }
  const ua = navigator.userAgent || "";
  if (!ua) {
    return false;
  }
  return !/windows/i.test(ua);
}

function readCache(now = Date.now()): ReleaseDisplayData | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(GH_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedEntry>;
    if (
      typeof parsed.savedAt === "number" &&
      now - parsed.savedAt < GH_CACHE_TTL_MS &&
      parsed.data
    ) {
      return parsed.data;
    }
  } catch {
    // 忽略损坏缓存或禁用 storage
  }
  return null;
}

function writeCache(data: ReleaseDisplayData, now = Date.now()): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const entry: CachedEntry = { savedAt: now, data };
    window.sessionStorage.setItem(GH_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // ignore
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  fetcher: typeof fetch,
  timeoutMs: number,
): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetcher(url, {
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!res.ok) {
      return null;
    }
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchGithubRelease(
  fetcher: typeof fetch = fetch,
  timeoutMs = GH_TIMEOUT_MS,
): Promise<ReleaseDisplayData> {
  const [repo, rel] = await Promise.all([
    fetchJsonWithTimeout<GhRepoPayload>(REPO_API, fetcher, timeoutMs),
    fetchJsonWithTimeout<GhReleasePayload>(RELEASE_API, fetcher, timeoutMs),
  ]);

  if (!repo && !rel) {
    return FALLBACK_RELEASE;
  }

  const starsText =
    typeof repo?.stargazers_count === "number" && repo.stargazers_count > 0
      ? formatStars(repo.stargazers_count)
      : null;

  const version =
    typeof rel?.tag_name === "string" && rel.tag_name.trim()
      ? rel.tag_name.trim()
      : FALLBACK_RELEASE.version;

  const fallbackPageUrl = rel?.html_url || LATEST_RELEASE_URL;
  const assets = Array.isArray(rel?.assets) ? rel.assets : [];

  const offlineAsset = assets.find(
    (a) => typeof a.name === "string" && /offline.*\.exe$/i.test(a.name),
  );
  const liteAsset = assets.find(
    (a) =>
      typeof a.name === "string" &&
      /\.exe$/i.test(a.name) &&
      !/offline/i.test(a.name),
  );
  const sumsAsset = assets.find(
    (a) => typeof a.name === "string" && /SHA256SUMS/i.test(a.name),
  );

  const lite =
    liteAsset?.name && liteAsset.browser_download_url
      ? {
          fileName: liteAsset.name,
          sizeLabel:
            typeof liteAsset.size === "number" && liteAsset.size > 0
              ? formatMegabytes(liteAsset.size)
              : FALLBACK_RELEASE.lite.sizeLabel,
          downloadUrl: liteAsset.browser_download_url,
        }
      : {
          ...FALLBACK_RELEASE.lite,
          downloadUrl: fallbackPageUrl,
        };

  const offline =
    offlineAsset?.name && offlineAsset.browser_download_url
      ? {
          fileName: offlineAsset.name,
          sizeLabel:
            typeof offlineAsset.size === "number" && offlineAsset.size > 0
              ? formatMegabytes(offlineAsset.size)
              : FALLBACK_RELEASE.offline.sizeLabel,
          downloadUrl: offlineAsset.browser_download_url,
        }
      : {
          ...FALLBACK_RELEASE.offline,
          downloadUrl: fallbackPageUrl,
        };

  return {
    version,
    starsText,
    lite,
    offline,
    sumsUrl: sumsAsset?.browser_download_url || fallbackPageUrl,
    isLive: Boolean(liteAsset?.browser_download_url),
  };
}

export function useGithubRelease(
  fetcher?: typeof fetch,
): ReleaseDisplayData {
  // 首帧与 SSR 对齐，挂载后再读 sessionStorage 缓存或发请求，避免 hydration 不一致
  const [data, setData] = useState<ReleaseDisplayData>(FALLBACK_RELEASE);

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setData(cached);
      return;
    }

    let cancelled = false;
    const activeFetch = fetcher ?? (typeof fetch === "function" ? fetch : null);
    if (!activeFetch) {
      return;
    }

    void fetchGithubRelease(activeFetch).then((next) => {
      if (cancelled) return;
      setData(next);
      if (next !== FALLBACK_RELEASE) {
        writeCache(next);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [fetcher]);

  return data;
}

export function useIsNonWindows(): boolean {
  const [nonWindows, setNonWindows] = useState(false);

  useEffect(() => {
    setNonWindows(detectNonWindows());
  }, []);

  return nonWindows;
}
