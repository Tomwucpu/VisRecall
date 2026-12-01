export const REPO_URL = "https://github.com/Tomwucpu/VisRecall";
export const RELEASES_URL = `${REPO_URL}/releases`;
export const LATEST_RELEASE_URL = `${REPO_URL}/releases/latest`;
export const LICENSE_URL = `${REPO_URL}/blob/master/LICENSE`;
export const NOTICES_URL = `${REPO_URL}/blob/master/THIRD_PARTY_NOTICES.txt`;
export const VC_REDIST_URL =
  "https://learn.microsoft.com/cpp/windows/latest-supported-vc-redist";

export type ReleaseAssetInfo = {
  fileName: string;
  sizeLabel: string;
  downloadUrl: string;
};

export type ReleaseDisplayData = {
  version: string;
  starsText: string | null;
  lite: ReleaseAssetInfo;
  offline: ReleaseAssetInfo;
  sumsUrl: string;
  isLive: boolean;
};

export const FALLBACK_RELEASE: ReleaseDisplayData = {
  version: "v0.1.0",
  starsText: null,
  lite: {
    fileName: "VisRecall_0.1.0_x64-setup.exe",
    sizeLabel: "42 MB",
    downloadUrl: LATEST_RELEASE_URL,
  },
  offline: {
    fileName: "VisRecall_0.1.0_x64-setup-offline.exe",
    sizeLabel: "330 MB",
    downloadUrl: LATEST_RELEASE_URL,
  },
  sumsUrl: LATEST_RELEASE_URL,
  isLive: false,
};
