-- 迁移 0013：重构素材解析状态机（parsing / ready / unparsed / failed）。
--
-- 1. 去掉历史状态 `pending`，新增 `unparsed`（未 AI 解析），更新 `items.status` CHECK 约束；
-- 2. 历史 `pending` 统一迁为 `failed`（解析失败）；
-- 3. 历史 `ready` 且为图片/文本、但从未跑过云端 AI（`insights.model_provider IS NULL` 或无 insights 行）
--    统一回填为 `unparsed`；链接保持 `ready`；
-- 4. 重建 `items` 表时显式保留 `rowid`（与 `items_fts` 和向量表对齐），`migrations.rs` 负责在事务外关闭
--    `PRAGMA foreign_keys` 并在提交前跑 `PRAGMA foreign_key_check`，确保子表不发生级联删除。

CREATE TABLE items_new (
  rowid INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('image','text','link')),
  status TEXT NOT NULL CHECK (status IN ('parsing','ready','unparsed','failed')),
  captured_at INTEGER NOT NULL,
  source_app TEXT,
  source_title TEXT,
  source_url TEXT,
  width INTEGER,
  height INTEGER,
  char_count INTEGER,
  original_path TEXT,
  thumb_path TEXT,
  note TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  storage_mode TEXT NOT NULL DEFAULT 'managed'
    CHECK (storage_mode IN ('managed', 'reference')),
  title TEXT
);

INSERT INTO items_new (
  rowid, id, kind, status, captured_at,
  source_app, source_title, source_url,
  width, height, char_count,
  original_path, thumb_path, note, content_hash,
  created_at, updated_at, revision, storage_mode, title
)
SELECT
  i.rowid,
  i.id,
  i.kind,
  CASE
    WHEN i.status = 'pending' THEN 'failed'
    WHEN i.status = 'ready'
      AND i.kind IN ('image', 'text')
      AND NOT EXISTS (
        SELECT 1 FROM insights ins
        WHERE ins.item_id = i.id AND ins.model_provider IS NOT NULL
      )
      THEN 'unparsed'
    ELSE i.status
  END,
  i.captured_at,
  i.source_app,
  i.source_title,
  i.source_url,
  i.width,
  i.height,
  i.char_count,
  i.original_path,
  i.thumb_path,
  i.note,
  i.content_hash,
  i.created_at,
  i.updated_at,
  i.revision,
  i.storage_mode,
  i.title
FROM items i;

DROP TABLE items;
ALTER TABLE items_new RENAME TO items;

CREATE INDEX idx_items_captured ON items(captured_at DESC);
CREATE INDEX idx_items_status ON items(status);
CREATE INDEX idx_items_hash ON items(content_hash);
