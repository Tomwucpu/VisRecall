import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FALLBACK_RELEASE, LATEST_RELEASE_URL } from "./types";
import {
  detectNonWindows,
  fetchGithubRelease,
  formatMegabytes,
  formatStars,
  GH_CACHE_KEY,
  useGithubRelease,
} from "./useGithubRelease";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("github helpers", () => {
  it("formats star counts cleanly", () => {
    expect(formatStars(0)).toBe("0");
    expect(formatStars(128)).toBe("128");
    expect(formatStars(1000)).toBe("1k");
    expect(formatStars(1240)).toBe("1.2k");
  });

  it("formats megabytes cleanly", () => {
    expect(formatMegabytes(44_040_192)).toBe("42 MB");
    expect(formatMegabytes(346_030_080)).toBe("330 MB");
  });

  it("detects Windows vs non-Windows platforms", () => {
    expect(detectNonWindows("Windows")).toBe(false);
    expect(detectNonWindows("macOS")).toBe(true);
    expect(detectNonWindows(undefined, "Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
    expect(detectNonWindows(undefined, "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)")).toBe(true);
  });
});

describe("fetchGithubRelease & useGithubRelease", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it("parses live repo stars and release installer assets", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/releases/latest")) {
        return jsonResponse({
          tag_name: "v0.2.0",
          html_url: "https://github.com/Tomwucpu/VisRecall/releases/tag/v0.2.0",
          assets: [
            {
              name: "VisRecall_0.2.0_x64-setup.exe",
              size: 46_137_344,
              browser_download_url: "https://example.com/lite.exe",
            },
            {
              name: "VisRecall_0.2.0_x64-setup-offline.exe",
              size: 348_127_232,
              browser_download_url: "https://example.com/offline.exe",
            },
            {
              name: "SHA256SUMS.txt",
              size: 512,
              browser_download_url: "https://example.com/SHA256SUMS.txt",
            },
          ],
        });
      }
      return jsonResponse({ stargazers_count: 1420 });
    });

    const res = await fetchGithubRelease(mockFetch);
    expect(res.isLive).toBe(true);
    expect(res.version).toBe("v0.2.0");
    expect(res.starsText).toBe("1.4k");
    expect(res.lite.sizeLabel).toBe("44 MB");
    expect(res.lite.downloadUrl).toBe("https://example.com/lite.exe");
    expect(res.offline.sizeLabel).toBe("332 MB");
    expect(res.offline.downloadUrl).toBe("https://example.com/offline.exe");
    expect(res.sumsUrl).toBe("https://example.com/SHA256SUMS.txt");
  });

  it("degrades to fallback on 403 rate limit", async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ message: "API rate limit exceeded" }, 403));

    const res = await fetchGithubRelease(mockFetch);
    expect(res).toEqual(FALLBACK_RELEASE);
    expect(res.starsText).toBeNull();
    expect(res.lite.downloadUrl).toBe(LATEST_RELEASE_URL);
  });

  it("degrades to fallback on timeout / abort", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    const res = await fetchGithubRelease(mockFetch, 30);
    expect(res).toEqual(FALLBACK_RELEASE);
  });

  it("falls back asset links to release html_url when assets are missing", async () => {
    const mockFetch = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/releases/latest")) {
        return jsonResponse({
          tag_name: "v0.1.5",
          html_url: "https://github.com/Tomwucpu/VisRecall/releases/tag/v0.1.5",
          assets: [],
        });
      }
      return jsonResponse({ stargazers_count: 88 });
    });

    const res = await fetchGithubRelease(mockFetch);
    expect(res.isLive).toBe(false);
    expect(res.version).toBe("v0.1.5");
    expect(res.starsText).toBe("88");
    expect(res.lite.downloadUrl).toBe(
      "https://github.com/Tomwucpu/VisRecall/releases/tag/v0.1.5",
    );
  });

  it("uses fresh sessionStorage cache without calling fetch", async () => {
    const cached = { ...FALLBACK_RELEASE, version: "v0.9.0", starsText: "512" };
    window.sessionStorage.setItem(
      GH_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data: cached }),
    );
    const mockFetch = vi.fn<typeof fetch>();

    const { result } = renderHook(() => useGithubRelease(mockFetch));
    await waitFor(() => expect(result.current.version).toBe("v0.9.0"));
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
