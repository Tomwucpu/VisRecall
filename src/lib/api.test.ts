import { api } from "./api";

const invoke = vi.hoisted(() => vi.fn<(
  command: string, args?: Record<string, unknown>,
) => Promise<unknown>>());

// 在 WebView 边界替换传输，保留生成绑定的命令名和参数序列化。
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

beforeEach(() => {
  invoke.mockReset();
  invoke.mockResolvedValue(null);
});

test("读取素材列表和详情时，IPC 收到分页参数和素材 ID", async () => {
  await api.listItems(123, 50);
  await api.loadDetail("abc");

  expect(invoke.mock.calls).toEqual([
    ["list_items", { cursor: 123, limit: 50 }],
    ["get_item_ext", { id: "abc" }],
  ]);
});

test("写入备注和标签时，IPC 收到对应的素材、标签和文本", async () => {
  await api.saveNote("abc", "备注内容");
  await api.addTag("abc", "work");
  await api.removeTag("abc", "t1");
  await api.renameTag("t1", "job");
  await api.deleteTag("t1");

  expect(invoke.mock.calls).toEqual([
    ["note_set", { id: "abc", text: "备注内容" }],
    ["tag_add", { itemId: "abc", name: "work" }],
    ["tag_detach", { itemId: "abc", tagId: "t1" }],
    ["tag_rename", { tagId: "t1", name: "job" }],
    ["tag_delete", { tagId: "t1" }],
  ]);
});

test("复制和删除原件时，只把素材 ID 交给 IPC", async () => {
  // 后端按库里的素材类型执行，前端兼容参数不进入 IPC。
  await api.copyOriginal("abc", "image");
  await api.deleteItem("abc");

  expect(invoke.mock.calls).toEqual([
    ["copy_item_original", { itemId: "abc" }],
    ["item_delete", { id: "abc" }],
  ]);
});

test("修改与预览保留策略时，保留天数与永久保留值进入 IPC", async () => {
  await api.setCapacity(50);
  await api.setRetention(90);
  await api.setRetention(null);
  await api.getRetentionPreview(null);
  await api.applyRetention();

  expect(invoke.mock.calls).toEqual([
    ["storage_capacity_set", { gigabytes: 50 }],
    ["retention_set", { days: 90 }],
    ["retention_set", { days: null }],
    ["retention_preview", { days: null }],
    ["retention_apply"],
  ]);
});

test("清库确认词与迁移目标原样传给相应的 IPC 命令", async () => {
  const target = "E:/新素材库";
  await api.getPurgePreview();
  await api.purgeLibrary("删除全部");
  await api.getOrphans();
  await api.cleanupOrphans();
  await api.relocateStorage(target);

  expect(invoke.mock.calls).toEqual([
    ["library_purge_preview"],
    ["library_purge", { confirm: "删除全部" }],
    ["storage_orphans_get"],
    ["storage_orphans_cleanup"],
    ["storage_relocate", { path: target }],
  ]);
});

test("读取列表失败时，IPC 错误码和消息直接传给调用方", async () => {
  const error = { code: "DATABASE", message: "数据库繁忙" };
  invoke.mockRejectedValueOnce(error);

  await expect(api.listItems(null, 50)).rejects.toEqual(error);
  expect(invoke).toHaveBeenCalledWith("list_items", { cursor: null, limit: 50 });
});
