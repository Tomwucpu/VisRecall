import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, test, vi } from "vitest";

import {
  api,
  type ModelConfigDto,
  type ModelConfigPatchDto,
  type SettingsDto,
} from "../../lib/api";
import { resetToasts } from "../../lib/toast";
import { ToastViewport } from "../shell/ToastViewport";
import { ModelSettingsPane } from "./ModelSettingsPane";

const EMPTY: ModelConfigDto = { entries: [], activeId: null };

/** 设置 DTO 的完整形状（新增字段时这里必须一起改，避免用例悄悄失效）。 */
function settings(cloudTextAi: boolean, cloudImageAi = false): SettingsDto {
  return {
    libraryPath: "D:\\VisRecall\\library",
    startupMode: "silent",
    captureEnabled: false,
    captureHotkey: "Ctrl+Shift+S",
    ballEnabled: true,
    ballSize: 56,
    ballEdgeHide: true,
    hideInFullscreen: true,
    capacityGb: 50,
    retentionDays: null,
    cloudImageAi,
    cloudTextAi,
  };
}

const CONFIGURED: ModelConfigDto = {
  entries: [
    {
      id: "m1",
      name: "本地 VL 模型",
      model: "qwen2.5-vl-7b",
      baseUrl: "http://localhost:11434/v1",
      protocol: "ollama",
      protocolId: "",
      hasApiKey: true,
    },
    {
      id: "m2",
      name: "自研协议接口",
      model: "my-vl-v2",
      baseUrl: "https://api.example.com/v1",
      protocol: "rest",
      protocolId: "my-proto/v1",
      hasApiKey: false,
    },
  ],
  activeId: "m1",
};

function renderPane() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ModelSettingsPane />
      <ToastViewport />
    </QueryClientProvider>,
  );
}

/** 后端视图：只回 hasApiKey，绝不回明文密钥。 */
function echoConfig(patch: ModelConfigPatchDto): ModelConfigDto {
  return {
    entries: patch.entries.map((entry) => ({
      id: entry.id,
      name: entry.name,
      model: entry.model,
      baseUrl: entry.baseUrl,
      protocol: entry.protocol,
      protocolId: entry.protocolId,
      hasApiKey: entry.apiKey !== null && entry.apiKey !== undefined && entry.apiKey !== "",
    })),
    activeId: patch.activeId ?? null,
  };
}

async function openNewForm() {
  fireEvent.click(await screen.findByText("+ 新建模型"));
  fireEvent.change(screen.getByLabelText("显示名称"), { target: { value: "我的视觉模型" } });
  fireEvent.change(screen.getByLabelText("模型 ID"), {
    target: { value: "qwen2.5-vl-72b" },
  });
  fireEvent.change(screen.getByLabelText("接口地址 / Base URL"), {
    target: { value: "https://api.example.com/v1" },
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  // 默认每个用例都有可用的设置快照（开关关闭），用例可再覆盖。
  vi.spyOn(api, "getSettings").mockResolvedValue(settings(false));
});

afterEach(() => {
  // 先卸载 Toast 订阅者，再清理共享状态和计时器。
  cleanup();
  resetToasts();
});

test("renders the model cards with only a boolean key state, never the secret", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(CONFIGURED);
  renderPane();

  expect(await screen.findByText("本地 VL 模型")).toBeInTheDocument();
  expect(screen.getByText("自研协议接口")).toBeInTheDocument();
  expect(screen.getByText("使用中")).toBeInTheDocument();
  const card = screen.getByText("本地 VL 模型").closest(".mc");
  expect(card).toHaveTextContent("密钥已配置");
  expect(document.body.textContent).not.toContain("sk-");
});

test("creating a model sends the whole list and clears the password box", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(EMPTY);
  const save = vi
    .spyOn(api, "setModelConfig")
    .mockImplementation(async (patch) => echoConfig(patch));

  renderPane();
  await openNewForm();
  const keyInput = screen.getByLabelText("API 密钥") as HTMLInputElement;
  fireEvent.change(keyInput, { target: { value: "sk-secret" } });
  fireEvent.click(screen.getByText("保存并启用"));

  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const patch = save.mock.calls[0][0];
  expect(patch.entries).toHaveLength(1);
  expect(patch.entries[0].name).toBe("我的视觉模型");
  expect(patch.entries[0].model).toBe("qwen2.5-vl-72b");
  expect(patch.entries[0].protocol).toBe("openai");
  expect(patch.entries[0].apiKey).toBe("sk-secret");
  expect(patch.activeId).toBe(patch.entries[0].id);

  expect(await screen.findByText("我的视觉模型")).toBeInTheDocument();
  expect(screen.queryByLabelText("API 密钥")).not.toBeInTheDocument();
  expect(document.body.textContent).not.toContain("sk-secret");
});

test("invalid base url shows an inline error and does not save", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(EMPTY);
  const save = vi.spyOn(api, "setModelConfig");
  renderPane();

  await openNewForm();
  fireEvent.change(screen.getByLabelText("接口地址 / Base URL"), {
    target: { value: "api.example.com" },
  });
  fireEvent.click(screen.getByText("保存并启用"));

  expect(await screen.findByRole("alert")).toHaveTextContent("http://");
  expect(save).not.toHaveBeenCalled();
});

test("protocol menu writes the protocol and custom REST requires an id", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(EMPTY);
  const save = vi
    .spyOn(api, "setModelConfig")
    .mockImplementation(async (patch) => echoConfig(patch));
  renderPane();

  await openNewForm();
  fireEvent.click(screen.getByRole("button", { name: /OpenAI 兼容/ }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: /自定义 REST/ }));
  expect(screen.getByLabelText("协议标识")).toBeInTheDocument();

  fireEvent.click(screen.getByText("保存并启用"));
  expect(await screen.findByRole("alert")).toHaveTextContent("协议标识");
  expect(save).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("协议标识"), {
    target: { value: "my-proto/v1" },
  });
  fireEvent.click(screen.getByText("保存并启用"));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].entries[0].protocol).toBe("rest");
  expect(save.mock.calls[0][0].entries[0].protocolId).toBe("my-proto/v1");
});

test("clearing a saved key sends an empty string, not plaintext", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(CONFIGURED);
  const save = vi
    .spyOn(api, "setModelConfig")
    .mockImplementation(async (patch) => echoConfig(patch));
  renderPane();

  expect(await screen.findByText("本地 VL 模型")).toBeInTheDocument();
  fireEvent.click(screen.getAllByText("修改")[0]);
  fireEvent.click(screen.getByText("清除已保存密钥"));
  fireEvent.click(screen.getByText("保存修改"));

  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].entries[0].apiKey).toBe("");
  expect(save.mock.calls[0][0].entries[1].apiKey).toBeNull();
});

test("selecting and deleting a model persists the whole list", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(CONFIGURED);
  const save = vi
    .spyOn(api, "setModelConfig")
    .mockImplementation(async (patch) => echoConfig(patch));
  renderPane();

  expect(await screen.findByText("本地 VL 模型")).toBeInTheDocument();
  fireEvent.click(screen.getByText("自研协议接口"));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(save.mock.calls[0][0].activeId).toBe("m2");

  fireEvent.click(screen.getAllByText("删除")[0]);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls[1][0].entries.map((entry) => entry.id)).toEqual(["m2"]);
});

test("test connection reports success and failure states", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(CONFIGURED);
  const probe = vi
    .spyOn(api, "probeModel")
    .mockResolvedValueOnce({ ok: true, latencyMs: 42, vision: true, message: null })
    .mockRejectedValueOnce({ code: "PROVIDER_CONFIG", message: "HTTP 401" });
  renderPane();

  expect(await screen.findByText("本地 VL 模型")).toBeInTheDocument();
  fireEvent.click(screen.getByText("测试连接"));
  expect(await screen.findByText(/连通 42ms · 视觉可用/)).toBeInTheDocument();
  expect(probe).toHaveBeenCalledWith("m1");

  fireEvent.click(screen.getByText("测试连接"));
  expect(await screen.findByText("测试失败：HTTP 401")).toBeInTheDocument();
});

const cloudToggles = [
  {
    label: "图片上传云端解析",
    setter: "setCloudImageAi",
    savedSettings: (enabled: boolean) => settings(false, enabled),
  },
  {
    label: "文本上传云端解析",
    setter: "setCloudTextAi",
    savedSettings: (enabled: boolean) => settings(enabled),
  },
] as const;

test.each(cloudToggles)("$label 默认关闭，保存后显示持久化状态", async ({
  label, setter, savedSettings,
}) => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(EMPTY);
  let enabled = false;
  vi.mocked(api.getSettings).mockImplementation(async () => savedSettings(enabled));
  const save = vi.spyOn(api, setter).mockImplementation(async (next) => {
    enabled = next;
  });
  renderPane();

  const toggle = await screen.findByRole("switch", { name: label });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();

  fireEvent.click(toggle);
  await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith(true));
  // 重新读取设置后，界面以持久化结果为准。
  await waitFor(() => expect(toggle).toBeChecked());
});

test.each(cloudToggles)("$label 保存失败时保持关闭并提示错误", async ({ label, setter }) => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(EMPTY);
  const save = vi.spyOn(api, setter).mockRejectedValue({
    code: "DATABASE",
    message: "database is locked",
  });
  renderPane();

  const toggle = await screen.findByRole("switch", { name: label });
  await waitFor(() => expect(toggle).toBeEnabled());
  fireEvent.click(toggle);

  expect(await screen.findByText(/保存失败/)).toBeInTheDocument();
  expect(save).toHaveBeenCalledExactlyOnceWith(true);
  expect(toggle).not.toBeChecked();
});

test("prompts to retry failed items after model test succeeds and queues on confirm", async () => {
  vi.spyOn(api, "getModelConfig").mockResolvedValue(CONFIGURED);
  vi.spyOn(api, "probeModel").mockResolvedValueOnce({
    ok: true,
    latencyMs: 38,
    vision: true,
    message: null,
  });
  vi.spyOn(api, "countFailedItems").mockResolvedValueOnce(3);
  const reparseFailed = vi.spyOn(api, "reparseFailedItems").mockResolvedValueOnce({
    queued: 3,
    skipped: 0,
    failed: 0,
    queuedIds: ["a", "b", "c"],
  });
  renderPane();

  expect(await screen.findByText("本地 VL 模型")).toBeInTheDocument();
  fireEvent.click(screen.getByText("测试连接"));

  expect(await screen.findByText("当前有 3 项素材解析失败，是否立即重新解析？")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "立即重试" }));
  await waitFor(() => expect(reparseFailed).toHaveBeenCalledTimes(1));
  expect(await screen.findByText("已将 3 项失败素材加入解析队列")).toBeInTheDocument();
});
