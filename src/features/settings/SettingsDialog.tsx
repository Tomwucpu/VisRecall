import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type MigrationProgress, type SettingsDto, type SettingsPatch } from "../../lib/api";
import { formatBytes } from "../../lib/format";
import { queryKeys } from "../../lib/queryClient";
import { errorMessage } from "../../lib/errors";
import { pushToast } from "../../lib/toast";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { ModelSettingsPane } from "./ModelSettingsPane";
import { ImportSourcesPane } from "./ImportSourcesPane";
import { StartupSettingsPane } from "./StartupSettingsPane";

export type SettingsPaneId = "general" | "capture" | "sources" | "storage" | "models";

type Props = {
  onClose: () => void;
  initialPane?: SettingsPaneId;
};

type PaneId = SettingsPaneId;

const PANE_META: Record<PaneId, { title: string; sub: string; icon: ReactNode }> = {
  general: {
    title: "通用",
    sub: "界面外观与启动行为",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
      </svg>
    ),
  },
  capture: {
    title: "捕获",
    sub: "快捷键截屏与桌面悬浮球",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M4 8V6a2 2 0 012-2h2M16 4h2a2 2 0 012 2v2M20 16v2a2 2 0 01-2 2h-2M8 20H6a2 2 0 01-2-2v-2" strokeLinecap="round" />
        <rect x="8" y="8" width="8" height="8" rx="1.5" />
      </svg>
    ),
  },
  sources: {
    title: "导入目录",
    sub: "只读关联的本地文件夹",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
      </svg>
    ),
  },
  storage: {
    title: "存储",
    sub: "数据位置、容量上限与清理",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <ellipse cx="12" cy="6" rx="8" ry="3" />
        <path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6" />
        <path d="M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
      </svg>
    ),
  },
  models: {
    title: "模型",
    sub: "AI 模型接口与云端解析开关",
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M12 3l2.2 5.4L19.6 10.6l-5.4 2.2L12 18.2l-2.2-5.4-5.4-2.2 5.4-2.2L12 3z" strokeLinejoin="round" />
        <path d="M19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16z" strokeLinejoin="round" />
      </svg>
    ),
  },
};

/** `Ctrl+Shift+S` → `["Ctrl","Shift","S"]`，用于渲染 kbd 芯片。 */
function splitHotkey(hotkey: string): string[] {
  return hotkey
    .split("+")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

const BALL_SIZE_MIN = 50;
const BALL_SIZE_MAX = 150;
const RETENTION_PRESETS = [30, 90, 180] as const;
const CAPACITY_MIN = 1;
const CAPACITY_MAX = 4096;

const MODIFIER_CODES = new Set([
  "ControlLeft",
  "ControlRight",
  "ShiftLeft",
  "ShiftRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
]);

/** 浏览器 `KeyboardEvent.code` → 后端 `HotkeySpec` 认识的主键名。 */
function mainKeyOf(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code;
  }
  const named: Record<string, string> = {
    Space: "Space",
    Enter: "Enter",
    Tab: "Tab",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
    Insert: "Insert",
    Delete: "Delete",
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
  };
  return named[code] ?? null;
}

/** 拼一个后端能解析的组合键；只有修饰键或没有修饰键时返回 `null`。 */
function comboOf(event: React.KeyboardEvent): string | null {
  if (MODIFIER_CODES.has(event.code)) {
    return null;
  }
  const key = mainKeyOf(event.code);
  if (key === null) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Meta");
  if (parts.length === 0) {
    return null;
  }
  parts.push(key);
  return parts.join("+");
}

/**
 * 设置弹窗。
 *
 * 启动方式、快捷键和悬浮球走 `update_settings`，
 * 容量/保留走库内 `settings` 表，清空与孤儿清理是不可恢复操作，确认词判断都在 Rust 侧。
 * 写失败一律「提示 + 回滚显示值」，不留下「界面显示已保存、实际没落盘」的状态。
 */
export function SettingsDialog({ onClose, initialPane = "capture" }: Props) {
  const [pane, setPane] = useState<PaneId>(initialPane);
  useEffect(() => {
    setPane(initialPane);
  }, [initialPane]);
  const [savingStartupMode, setSavingStartupMode] = useState(false);
  const [savingCapture, setSavingCapture] = useState(false);
  const captureHintId = useId();
  const [opening, setOpening] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [hotkeyError, setHotkeyError] = useState<string | null>(null);
  const [capacityDraft, setCapacityDraft] = useState<string | null>(null);
  const [capacityError, setCapacityError] = useState<string | null>(null);
  const [retentionPick, setRetentionPick] = useState<
    { days: number | null; itemCount: number; bytes: number } | null
  >(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [customDays, setCustomDays] = useState("90");
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeWord, setPurgeWord] = useState("");
  const [orphanConfirm, setOrphanConfirm] = useState(false);
  const [migration, setMigration] = useState<MigrationProgress | null>(null);
  const [ballSizeDraft, setBallSizeDraft] = useState<number | null>(null);
  const ballSizeTimer = useRef<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => api.getSettings(),
  });
  const usage = useQuery({
    queryKey: queryKeys.usage,
    queryFn: () => api.getStorageUsage(),
    staleTime: 30_000,
  });
  const orphans = useQuery({
    queryKey: queryKeys.orphans,
    queryFn: () => api.getOrphans(),
    staleTime: 30_000,
  });
  const purgePreview = useQuery({
    queryKey: queryKeys.purgePreview,
    queryFn: () => api.getPurgePreview(),
    enabled: pane === "storage",
    staleTime: 0,
  });

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  const loading = settings.isPending;
  const captureEnabled = settings.data?.captureEnabled ?? false;
  const hotkey = settings.data?.captureHotkey ?? "";
  const ballSize = settings.data?.ballSize ?? null;
  const displayedBallSize = ballSizeDraft ?? ballSize ?? 56;
  const ballEnabled = settings.data?.ballEnabled ?? false;
  const edgeHide = settings.data?.ballEdgeHide ?? false;
  const hideInFullscreen = settings.data?.hideInFullscreen ?? false;
  const libraryPath = settings.data?.libraryPath ?? "—";
  const capacityGb = settings.data?.capacityGb ?? null;
  const retentionDays = settings.data?.retentionDays ?? null;
  const isCustomRetention =
    retentionDays !== null && !RETENTION_PRESETS.some((preset) => preset === retentionDays);

  const refreshUsage = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.usage });
  };

  const { mutateAsync: saveSettings } = useMutation({
    scope: { id: "settings" },
    mutationFn: (patch: SettingsPatch) => api.updateSettings(patch),
    onSuccess: async (next) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.settings });
      queryClient.setQueryData(queryKeys.settings, next);
    },
  });

  /** 统一的设置写入口：失败时提示并保持旧显示值（不做乐观更新）。 */
  const patchSettings = async (patch: SettingsPatch, what: string): Promise<boolean> => {
    try {
      await saveSettings(patch);
      return true;
    } catch (error) {
      pushToast(`${what}失败：${errorMessage(error)}`, "error");
      void queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      return false;
    }
  };

  const changeStartupMode = async (startupMode: SettingsDto["startupMode"]) => {
    setSavingStartupMode(true);
    try {
      await patchSettings({ startupMode }, "修改启动方式");
    } finally {
      setSavingStartupMode(false);
    }
  };

  const changeCaptureEnabled = async () => {
    setSavingCapture(true);
    try {
      await patchSettings(
        { captureEnabled: !captureEnabled },
        captureEnabled ? "关闭截图" : "启用截图",
      );
    } finally {
      setSavingCapture(false);
    }
  };

  /** 拖动时即时显示数值，150ms 防抖后落盘并热更新球体。 */
  const commitBallSize = (value: number) => {
    setBallSizeDraft(value);
    if (ballSizeTimer.current !== null) {
      window.clearTimeout(ballSizeTimer.current);
    }
    ballSizeTimer.current = window.setTimeout(() => {
      ballSizeTimer.current = null;
      void patchSettings({ ballSize: value }, "修改尺寸").finally(() => {
        setBallSizeDraft(null);
      });
    }, 150);
  };

  useEffect(
    () => () => {
      if (ballSizeTimer.current !== null) {
        window.clearTimeout(ballSizeTimer.current);
      }
    },
    [],
  );

  const openLibrary = async () => {
    setOpening(true);
    try {
      await api.openLibraryFolder();
      pushToast("已在资源管理器中打开");
    } catch (error) {
      pushToast(errorMessage(error), "error");
    } finally {
      setOpening(false);
    }
  };

  const submitHotkey = async (combo: string) => {
    setHotkeyError(null);
    try {
      await saveSettings({ captureHotkey: combo });
      setCapturing(false);
      pushToast("快捷键已更新");
    } catch (error) {
      setHotkeyError(errorMessage(error));
    }
  };

  const submitCapacity = async () => {
    if (capacityDraft === null) {
      return;
    }
    const gigabytes = Number(capacityDraft.trim());
    if (!Number.isInteger(gigabytes) || gigabytes < CAPACITY_MIN || gigabytes > CAPACITY_MAX) {
      setCapacityError(`容量需为 ${CAPACITY_MIN}–${CAPACITY_MAX} GB 的整数`);
      return;
    }
    setCapacityError(null);
    try {
      await api.setCapacity(gigabytes);
      setCapacityDraft(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      refreshUsage();
      pushToast(`容量已设为 ${gigabytes} GB`);
    } catch (error) {
      setCapacityError(errorMessage(error));
    }
  };

  const pickRetention = async (days: number | null) => {
    try {
      const preview = await api.getRetentionPreview(days);
      setRetentionPick({ days, ...preview });
    } catch (error) {
      pushToast(errorMessage(error), "error");
    }
  };

  const confirmRetention = async () => {
    if (retentionPick === null) {
      return;
    }
    const days = retentionPick.days;
    setRetentionPick(null);
    try {
      await api.setRetention(days);
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      pushToast(days === null ? "已设为永久保留" : `已设置保留 ${days} 天`);
    } catch (error) {
      pushToast(errorMessage(error), "error");
    }
  };

  const applyRetention = async () => {
    try {
      const report = await api.applyRetention();
      refreshUsage();
      void queryClient.invalidateQueries({ queryKey: queryKeys.items });
      void queryClient.invalidateQueries({ queryKey: ["items-filtered"] });
      pushToast(`清理完成：成功 ${report.deleted} 条，失败 ${report.failed} 条`);
    } catch (error) {
      pushToast(errorMessage(error), "error");
    }
  };

  const relocate = async () => {
    const picked = await api.pickDirectory();
    if (picked === null) {
      return;
    }
    setMigration({ phase: "prepare", done: 0, total: 0 });
    const unsubscribe = api.subscribeMigration(setMigration);
    try {
      const result = await api.relocateStorage(picked);
      pushToast(`已迁移到 ${result.newRoot}，重启后生效`);
      await queryClient.invalidateQueries({ queryKey: queryKeys.status });
    } catch (error) {
      pushToast(`迁移失败：${errorMessage(error)}`, "error");
    } finally {
      unsubscribe();
      setMigration(null);
    }
  };

  const purge = async () => {
    const word = purgePreview.data?.confirmationWord ?? "";
    if (purgeWord !== word) {
      return;
    }
    try {
      await api.purgeLibrary(purgeWord);
      setPurgeOpen(false);
      setPurgeWord("");
      refreshUsage();
      void queryClient.invalidateQueries({ queryKey: queryKeys.items });
      void queryClient.invalidateQueries({ queryKey: ["items-filtered"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tags });
      pushToast("素材库已清空");
    } catch (error) {
      pushToast(errorMessage(error), "error");
    }
  };

  const cleanupOrphans = async () => {
    setOrphanConfirm(false);
    try {
      const stats = await api.cleanupOrphans();
      refreshUsage();
      void queryClient.invalidateQueries({ queryKey: queryKeys.orphans });
      pushToast(`已清理 ${stats.files} 个文件，释放 ${formatBytes(stats.bytes)}`);
    } catch (error) {
      pushToast(errorMessage(error), "error");
    }
  };

  const usedText =
    usage.data === undefined
      ? "—"
      : `${formatBytes(usage.data.usedBytes)} / ${formatBytes(usage.data.capacityBytes)}`;
  const usagePct =
    usage.data && usage.data.capacityBytes > 0
      ? Math.min(100, Math.max(0, (usage.data.usedBytes / usage.data.capacityBytes) * 100))
      : 0;
  const hotkeys = splitHotkey(hotkey);

  return (
    <div className="modal" onMouseDown={onClose}>
      <div
        ref={panelRef}
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            event.preventDefault();
            onClose();
          }
        }}
      >
        <nav className="modal-nav" aria-label="设置分类">
          <div className="modal-nav-title">设置</div>
          <div className="modal-nav-list">
            {(Object.keys(PANE_META) as PaneId[]).map((id) => (
              <button
                key={id}
                type="button"
                className={`mnav${pane === id ? " on" : ""}`}
                aria-current={pane === id ? "page" : undefined}
                onClick={() => setPane(id)}
              >
                <span className="mnav-ico">{PANE_META[id].icon}</span>
                <span>{PANE_META[id].title}</span>
              </button>
            ))}
          </div>
          <div className="grow" />
          <div className="modal-nav-foot">
            <kbd>Esc</kbd>
            <span>关闭设置</span>
          </div>
        </nav>

        <div className="modal-body">
          <div className="modal-head">
            <div className="modal-head-copy">
              <h2 id="settings-title">{PANE_META[pane].title}</h2>
              <p className="modal-head-sub">{PANE_META[pane].sub}</p>
            </div>
            <button type="button" className="icon-btn" aria-label="关闭设置" onClick={onClose}>
              <svg width="13" height="13" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>

          <div className="modal-content">
            {pane === "general" ? (
              <StartupSettingsPane
                mode={settings.data?.startupMode}
                reading={settings.isFetching}
                saving={savingStartupMode}
                onChange={(mode) => void changeStartupMode(mode)}
                onRetry={() => void settings.refetch()}
              />
            ) : pane === "models" ? (
              <ModelSettingsPane />
            ) : pane === "sources" ? (
              <ImportSourcesPane />
            ) : pane === "capture" ? (
              <div className="pane">
                {settings.isError && settings.data === undefined && (
                  <div className="alert" role="alert">
                    <span>无法读取截图设置，请检查连接后重试。</span>
                    <button type="button" className="mini-btn" onClick={() => void settings.refetch()}>
                      重试
                    </button>
                  </div>
                )}

                <section className="settings-section" aria-label="快捷截屏">
                  <h3 className="settings-section-title">快捷截屏</h3>
                  <div className="settings-card">
                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">启用截图</div>
                        <div className="row-d" id={captureHintId}>
                          开启后，可通过全局快捷键或点击悬浮球快速截屏。
                        </div>
                      </div>
                      <div className="row-r">
                        <button
                          type="button"
                          className={`switch${captureEnabled ? " on" : ""}`}
                          role="switch"
                          aria-checked={captureEnabled}
                          aria-label="启用截图"
                          aria-describedby={captureHintId}
                          disabled={settings.data === undefined || savingCapture}
                          onClick={() => void changeCaptureEnabled()}
                        >
                          <i />
                        </button>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">区域截屏快捷键</div>
                        <div className="row-d">
                          {captureEnabled
                            ? "点击「修改」后直接按下新组合键；若与其他软件冲突会自动保留原按键。"
                            : "可提前设置组合键，开启截图功能后立即生效。"}
                        </div>
                        {hotkeyError !== null && (
                          <p className="row-error" role="alert">
                            {hotkeyError}
                          </p>
                        )}
                      </div>
                      <div className="row-r">
                        <div className={`kbd-set${capturing ? " is-capturing" : ""}`}>
                          {loading ? (
                            <span className="mono row-meta">读取中…</span>
                          ) : capturing ? (
                            <span className="capturing-pill">请按下组合键…</span>
                          ) : (
                            hotkeys.map((key) => <kbd key={key}>{key}</kbd>)
                          )}
                        </div>
                        <button
                          type="button"
                          className="mini-btn"
                          onClick={() => {
                            setHotkeyError(null);
                            setCapturing((value) => !value);
                          }}
                          onKeyDown={(event) => {
                            if (!capturing) {
                              return;
                            }
                            const combo = comboOf(event);
                            if (combo === null) {
                              return;
                            }
                            event.preventDefault();
                            void submitHotkey(combo);
                          }}
                          autoFocus={capturing}
                        >
                          {capturing ? "取消" : "修改"}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="settings-section" aria-label="桌面悬浮球">
                  <h3 className="settings-section-title">桌面悬浮球</h3>
                  <div className="settings-card">
                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">显示悬浮球</div>
                        <div className="row-d">在桌面保留轻巧的快捷入口，单击即可发起区域截屏。</div>
                      </div>
                      <div className="row-r">
                        <button
                          type="button"
                          className={`switch${ballEnabled ? " on" : ""}`}
                          role="switch"
                          aria-checked={ballEnabled}
                          aria-label="悬浮球显示"
                          onClick={() =>
                            void patchSettings({ ballEnabled: !ballEnabled }, "切换悬浮球")
                          }
                        >
                          <i />
                        </button>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">悬浮球大小</div>
                        <div className="row-d">拖动右侧滑块即可实时调整直径（50–150 像素）。</div>
                      </div>
                      <div className="row-r">
                        <div className="ball-size">
                          <input
                            type="range"
                            className="mono-slider"
                            min={BALL_SIZE_MIN}
                            max={BALL_SIZE_MAX}
                            step={1}
                            value={displayedBallSize}
                            disabled={ballSize === null}
                            aria-label="悬浮球直径"
                            onChange={(event) => commitBallSize(Number(event.target.value))}
                          />
                          <span className="ball-size-value">{displayedBallSize} px</span>
                        </div>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">贴边自动收起</div>
                        <div className="row-d">拖到屏幕边缘松手后收成细条，鼠标靠近时自动展开。</div>
                      </div>
                      <div className="row-r">
                        <button
                          type="button"
                          className={`switch${edgeHide ? " on" : ""}`}
                          role="switch"
                          aria-checked={edgeHide}
                          aria-label="贴边收起"
                          onClick={() =>
                            void patchSettings({ ballEdgeHide: !edgeHide }, "切换贴边收起")
                          }
                        >
                          <i />
                        </button>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">全屏时自动隐藏</div>
                        <div className="row-d">看视频、演示或运行全屏应用时自动隐藏，退出后恢复。</div>
                      </div>
                      <div className="row-r">
                        <button
                          type="button"
                          className={`switch${hideInFullscreen ? " on" : ""}`}
                          role="switch"
                          aria-checked={hideInFullscreen}
                          aria-label="全屏时隐藏"
                          onClick={() =>
                            void patchSettings(
                              { hideInFullscreen: !hideInFullscreen },
                              "切换全屏隐藏",
                            )
                          }
                        >
                          <i />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            ) : (
              <div className="pane">
                <section className="settings-section" aria-label="数据目录与容量">
                  <h3 className="settings-section-title">数据目录与空间</h3>
                  <div className="settings-card">
                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">存储位置</div>
                        <div className="row-d mono path-value" title={libraryPath}>
                          {libraryPath}
                        </div>
                        {migration !== null && (
                          <p className="row-d" role="status">
                            迁移中（{migration.phase}）：{migration.done} / {migration.total || "—"}
                          </p>
                        )}
                      </div>
                      <div className="row-r">
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={opening}
                          onClick={() => void openLibrary()}
                        >
                          {opening ? "打开中…" : "打开"}
                        </button>
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={migration !== null}
                          title="复制到新位置并校验；迁移后需要重启应用"
                          onClick={() => void relocate()}
                        >
                          {migration === null ? "更换" : "迁移中…"}
                        </button>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="usage-head">
                          <div className="row-t">已用空间</div>
                          <span className="mono usage-readout">{usedText}</span>
                        </div>
                        <div className="usage-meter" aria-hidden="true">
                          <i style={{ width: `${usagePct}%` }} />
                        </div>
                        <div className="row-d">
                          共收录 {usage.data?.itemCount ?? "—"} 条素材（包含原图、文本、缩略图与索引库）。
                        </div>
                      </div>
                    </div>

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">空间容量</div>
                        <div className="row-d">
                          达到上限后将暂停新截图，不会自动删图（范围 {CAPACITY_MIN}–{CAPACITY_MAX} GB）。
                        </div>
                        {capacityError !== null && (
                          <p className="row-error" role="alert">
                            {capacityError}
                          </p>
                        )}
                      </div>
                      <div className="row-r">
                        <input
                          className="field field-compact"
                          type="number"
                          min={CAPACITY_MIN}
                          max={CAPACITY_MAX}
                          value={capacityDraft ?? (capacityGb === null ? "" : String(capacityGb))}
                          aria-label="空间容量（GB）"
                          onChange={(event) => setCapacityDraft(event.target.value)}
                          onBlur={() => void submitCapacity()}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.currentTarget.blur();
                            }
                          }}
                        />
                        <span className="mono row-unit">GB</span>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="settings-section" aria-label="保留与清理">
                  <h3 className="settings-section-title">保留与清理</h3>
                  <div className="settings-card">
                    <div className="row row-stack-controls">
                      <div className="row-main">
                        <div className="row-t">保留策略</div>
                        <div className="row-d">
                          仅保存清理规则，不会立刻删图；点击「立即清理」才按天数移除旧素材。
                        </div>
                      </div>
                      <div className="row-r row-r-wrap">
                        <div className="seg" role="group" aria-label="保留策略">
                          <button
                            type="button"
                            className={retentionDays === null ? "on" : undefined}
                            aria-pressed={retentionDays === null}
                            onClick={() => void pickRetention(null)}
                          >
                            永久
                          </button>
                          {RETENTION_PRESETS.map((days) => (
                            <button
                              key={days}
                              type="button"
                              className={retentionDays === days ? "on" : undefined}
                              aria-pressed={retentionDays === days}
                              onClick={() => void pickRetention(days)}
                            >
                              {days} 天
                            </button>
                          ))}
                          <button
                            type="button"
                            className={customOpen || isCustomRetention ? "on" : undefined}
                            onClick={() => setCustomOpen((value) => !value)}
                          >
                            {isCustomRetention ? `自定义 (${retentionDays}天)` : "自定义"}
                          </button>
                        </div>
                        <button type="button" className="mini-btn" onClick={() => void applyRetention()}>
                          立即清理
                        </button>
                      </div>
                    </div>

                    {customOpen && (
                      <div className="row">
                        <div className="row-main">
                          <div className="row-t">自定义保留天数</div>
                          <div className="row-d">可输入 1 – 3650 天，确认后生效。</div>
                        </div>
                        <div className="row-r">
                          <input
                            className="field field-compact"
                            type="number"
                            min={1}
                            max={3650}
                            value={customDays}
                            aria-label="自定义保留天数"
                            onChange={(event) => setCustomDays(event.target.value)}
                          />
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              const days = Number(customDays.trim());
                              if (!Number.isInteger(days) || days < 1 || days > 3650) {
                                pushToast("保留天数需为 1–3650 的整数", "error");
                                return;
                              }
                              void pickRetention(days);
                            }}
                          >
                            应用
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="row">
                      <div className="row-main">
                        <div className="row-t">冗余文件清理</div>
                        <div className="row-d">
                          清理已删除素材残留的未引用原图或文本（不影响现有内容）。缺失缩略图{" "}
                          {orphans.data?.missingThumbs ?? "—"} 条。
                        </div>
                      </div>
                      <div className="row-r">
                        <span className="mono row-meta">
                          {orphans.data === undefined
                            ? "—"
                            : `${orphans.data.files} 个 / ${formatBytes(orphans.data.bytes)}`}
                        </span>
                        <button
                          type="button"
                          className="mini-btn"
                          disabled={(orphans.data?.files ?? 0) === 0}
                          onClick={() => setOrphanConfirm(true)}
                        >
                          清理孤儿文件
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <div className="settings-callout">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 11v5M12 8h.01" strokeLinecap="round" />
                  </svg>
                  <span>
                    visrecall.db / visrecall.db-wal / visrecall.db-shm 属于同一个数据库，请勿单独删除或移动；原图与文本位于 originals/ 与 texts/，可直接用系统工具查看。
                  </span>
                </div>

                <details
                  className="danger-zone"
                  open={purgeOpen}
                  onToggle={(event) => setPurgeOpen((event.target as HTMLDetailsElement).open)}
                >
                  <summary>危险操作：清空素材库（不可恢复）</summary>
                  <p className="danger-desc">
                    将永久删除全部 {purgePreview.data?.itemCount ?? "—"} 条素材及其原图、缩略图、标签与解析记录；存储容量与保留策略会保留。
                  </p>
                  <div className="danger-actions">
                    <input
                      className="field"
                      placeholder={`输入「${purgePreview.data?.confirmationWord ?? "删除全部"}」以确认`}
                      aria-label="输入确认词"
                      value={purgeWord}
                      onChange={(event) => setPurgeWord(event.target.value)}
                    />
                    <button
                      type="button"
                      className="btn danger"
                      disabled={
                        purgePreview.data === undefined ||
                        purgeWord !== purgePreview.data.confirmationWord
                      }
                      onClick={() => void purge()}
                    >
                      清空素材库
                    </button>
                  </div>
                </details>
              </div>
            )}
          </div>
        </div>
      </div>

      {retentionPick !== null && (
        <ConfirmDialog
          title={retentionPick.days === null ? "改为永久保留？" : `保留最近 ${retentionPick.days} 天？`}
          description={
            retentionPick.days === null
              ? "之后不会自动清理任何素材。"
              : `将移除 ${retentionPick.itemCount} 条 / 释放 ${formatBytes(retentionPick.bytes)}；本次只保存策略，不会立即删除。`
          }
          confirmLabel="保存策略"
          onConfirm={() => void confirmRetention()}
          onCancel={() => setRetentionPick(null)}
        />
      )}

      {orphanConfirm && (
        <ConfirmDialog
          title="清理孤儿文件？"
          description={`将删除 ${orphans.data?.files ?? 0} 个未被引用的文件（${formatBytes(
            orphans.data?.bytes ?? 0,
          )}）。数据库与 library.json 不会被触碰。`}
          confirmLabel="清理"
          danger
          onConfirm={() => void cleanupOrphans()}
          onCancel={() => setOrphanConfirm(false)}
        />
      )}
    </div>
  );
}
