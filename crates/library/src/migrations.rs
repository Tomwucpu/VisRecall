//! 迁移清单与应用逻辑。
//!
//! DDL 以 SQL 文件内联进二进制（`include_str!`），按 `version` 升序应用；
//! 每条迁移在独立事务中执行，成功后写入 `schema_migrations`。
//! PRAGMA（journal_mode/foreign_keys/busy_timeout）在打开连接时设置，不进入迁移事务。
//!
//! 检测到待应用迁移时，先把 `visrecall.db` 复制到 `backups/visrecall.db.bak-<version>`
//! （保留最近 2 份）。备份是**最佳努力**：失败只记 `warn`，不阻断迁移——迁移本身在
//! 事务里，失败会整条回滚，备份只是多一层保险。

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use visrecall_domain::{now_millis, AppError};

use crate::db::{db_error, DB_FILE};

/// 已发布的迁移，按版本升序排列。新增迁移时追加条目。
pub const MIGRATIONS: &[(i64, &str)] = &[
    (1, include_str!("../migrations/0001_core.sql")),
    (2, include_str!("../migrations/0002_library_detail.sql")),
    (3, include_str!("../migrations/0003_ai_search.sql")),
    (4, include_str!("../migrations/0004_import_references.sql")),
    (
        5,
        include_str!("../migrations/0005_drop_import_history.sql"),
    ),
    (
        6,
        include_str!("../migrations/0006_normalize_import_paths.sql"),
    ),
    (7, include_str!("../migrations/0007_item_title.sql")),
    (8, include_str!("../migrations/0008_snippet_html.sql")),
    (9, include_str!("../migrations/0009_editable_content.sql")),
    (
        10,
        include_str!("../migrations/0010_unified_cloud_parse_policy.sql"),
    ),
    (11, include_str!("../migrations/0011_drop_ocr_boxes.sql")),
    (12, include_str!("../migrations/0012_prune_orphan_tags.sql")),
    (
        13,
        include_str!("../migrations/0013_parse_status_redesign.sql"),
    ),
];

/// 需要重建表（关闭外键后重建并在提交前核验外键完整性）的迁移版本。
fn requires_foreign_keys_off(version: i64) -> bool {
    version == 13
}

const MIGRATIONS_TABLE: &str = "CREATE TABLE IF NOT EXISTS schema_migrations (\n  version INTEGER PRIMARY KEY,\n  applied_at INTEGER NOT NULL\n)";

/// 迁移前备份目录名（库根目录下）。
const BACKUP_DIR: &str = "backups";

/// 迁移前备份的文件名前缀；完整名称为 `<前缀><目标版本>`。
const BACKUP_PREFIX: &str = "visrecall.db.bak-";

/// 保留的迁移前备份份数。
const BACKUP_KEEP: usize = 2;

/// 确保 `schema_migrations` 存在，并应用所有未执行过的迁移。
///
/// `root` 是库根目录，仅用于迁移前备份（`backups/visrecall.db.bak-<version>`）。
pub fn apply(conn: &mut Connection, root: &Path) -> Result<(), AppError> {
    conn.execute_batch(MIGRATIONS_TABLE).map_err(db_error)?;

    let applied = applied_versions(conn)?;
    let pending: Vec<&(i64, &str)> = MIGRATIONS
        .iter()
        .filter(|(version, _)| !applied.contains(version))
        .collect();

    if let Some((version, _)) = pending.last() {
        // 全新库（`schema_migrations` 为空）没有旧结构可保护，不必留一份空备份。
        if !applied.is_empty() {
            backup_before_migration(conn, root, *version);
        }
    }

    for (version, sql) in pending {
        let disable_fk = requires_foreign_keys_off(*version);
        let prev_fk: i64 = if disable_fk {
            conn.query_row("PRAGMA foreign_keys", [], |row| row.get(0))
                .unwrap_or(1)
        } else {
            1
        };
        if disable_fk && prev_fk != 0 {
            // SQLite 要求在事务外关闭外键，否则 DROP TABLE 重建会触发级联删除或报外键错误。
            conn.execute_batch("PRAGMA foreign_keys = OFF;")
                .map_err(db_error)?;
        }

        let outcome = (|| -> Result<(), AppError> {
            let tx = conn.transaction().map_err(db_error)?;
            tx.execute_batch(sql).map_err(db_error)?;
            if disable_fk {
                let mut check = tx.prepare("PRAGMA foreign_key_check").map_err(db_error)?;
                let has_violation = check
                    .query_map([], |_row| Ok(()))
                    .map_err(db_error)?
                    .next()
                    .is_some();
                if has_violation {
                    return Err(AppError::Database(format!(
                        "migration {version} violated foreign key constraints"
                    )));
                }
            }
            tx.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now_millis()],
            )
            .map_err(db_error)?;
            tx.commit().map_err(db_error)?;
            Ok(())
        })();

        if disable_fk && prev_fk != 0 {
            let _ = conn.execute_batch("PRAGMA foreign_keys = ON;");
        }
        outcome?;

        tracing::info!(version, "applied database migration");
    }

    Ok(())
}

fn applied_versions(conn: &Connection) -> Result<Vec<i64>, AppError> {
    let mut stmt = conn
        .prepare("SELECT version FROM schema_migrations ORDER BY version")
        .map_err(db_error)?;
    let rows = stmt
        .query_map([], |row| row.get::<_, i64>(0))
        .map_err(db_error)?;

    let mut versions = Vec::new();
    for row in rows {
        versions.push(row.map_err(db_error)?);
    }
    Ok(versions)
}

/// 把 `visrecall.db` 复制到 `backups/visrecall.db.bak-<version>`，返回备份路径。
///
/// 这里的 `wal_checkpoint(TRUNCATE)` 是**最佳努力**：迁移发生在开库流程中，此时还没有
/// 其他连接持有快照，备份失败也不会阻断迁移，所以不判定 `busy`。严格判定（`busy != 0`
/// 即失败）只用于存储位置迁移（见 `Library::checkpoint`）。
///
/// 库文件不存在（新库首次迁移）时直接返回 `None`。
fn backup_before_migration(conn: &Connection, root: &Path, version: i64) -> Option<PathBuf> {
    let source = root.join(DB_FILE);
    if !source.exists() {
        return None;
    }

    if let Err(err) = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);") {
        tracing::warn!(%err, "checkpoint before migration backup failed");
    }

    let backups = root.join(BACKUP_DIR);
    if let Err(err) = fs::create_dir_all(&backups) {
        tracing::warn!(path = %backups.display(), %err, "create backup dir failed");
        return None;
    }

    let target = backups.join(format!("{BACKUP_PREFIX}{version}"));
    if let Err(err) = fs::copy(&source, &target) {
        tracing::warn!(
            from = %source.display(),
            to = %target.display(),
            %err,
            "migration backup failed"
        );
        return None;
    }

    prune_backups(&backups, BACKUP_KEEP);
    tracing::info!(
        version,
        path = %target.display(),
        "backed up library before migration"
    );
    Some(target)
}

/// 只保留版本号最大的 `keep` 份备份，其余删除（失败只记 warn）。
fn prune_backups(dir: &Path, keep: usize) {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(err) => {
            tracing::warn!(path = %dir.display(), %err, "read backup dir failed");
            return;
        }
    };

    let mut backups: Vec<(i64, PathBuf)> = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(version) = path
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| name.strip_prefix(BACKUP_PREFIX))
            .and_then(|suffix| suffix.parse::<i64>().ok())
        else {
            continue;
        };
        backups.push((version, path));
    }

    backups.sort_by(|a, b| b.0.cmp(&a.0));
    for (version, path) in backups.into_iter().skip(keep) {
        match fs::remove_file(&path) {
            Ok(()) => {
                tracing::info!(version, path = %path.display(), "pruned old migration backup")
            }
            Err(err) => {
                tracing::warn!(path = %path.display(), %err, "prune backup failed");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn open_file_db(dir: &Path) -> Connection {
        let conn = Connection::open(dir.join(DB_FILE)).unwrap();
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .unwrap();
        conn
    }

    /// 造一个只应用过 0001 的库，用于验证 0002 的增量迁移与迁移前备份。
    fn open_v1_db(dir: &Path) -> Connection {
        let conn = open_file_db(dir);
        conn.execute_batch(MIGRATIONS_TABLE).unwrap();
        conn.execute_batch(MIGRATIONS[0].1).unwrap();
        conn.execute(
            "INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)",
            [now_millis()],
        )
        .unwrap();
        conn
    }

    fn insert_item(conn: &Connection, id: &str) {
        conn.execute(
            "INSERT INTO items (id, kind, status, captured_at, original_path, content_hash, created_at, updated_at)
             VALUES (?1, 'image', 'ready', 0, 'originals/images/a.png', 'hash', 0, 0)",
            [id],
        )
        .unwrap();
    }

    #[test]
    fn migrations_are_ordered_and_non_empty() {
        assert!(!MIGRATIONS.is_empty());
        assert!(MIGRATIONS.iter().all(|(_, sql)| !sql.trim().is_empty()));
        assert!(MIGRATIONS.windows(2).all(|pair| pair[0].0 < pair[1].0));
        assert_eq!(MIGRATIONS[0].0, 1);
    }

    #[test]
    fn applying_twice_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        apply(&mut conn, dir.path()).unwrap();
        apply(&mut conn, dir.path()).unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM schema_migrations", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count as usize, MIGRATIONS.len());
    }

    #[test]
    fn migration_0002_is_writable_and_cascades_from_items() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_v1_db(dir.path());
        apply(&mut conn, dir.path()).unwrap();

        insert_item(&conn, "item-1");
        conn.execute(
            "INSERT INTO tags (id, name, source, created_at) VALUES ('tag-1', 'work', 'manual', 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO item_tags (item_id, tag_id, origin, created_at) VALUES ('item-1', 'tag-1', 'manual', 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO tag_suppressions (item_id, tag_name, created_at) VALUES ('item-1', 'auto', 0)",
            [],
        )
        .unwrap();

        // 外键已由 open_file_db 打开：删除 items 行会级联清空 item_tags 与 tag_suppressions。
        conn.execute("DELETE FROM items WHERE id='item-1'", [])
            .unwrap();
        let links: i64 = conn
            .query_row("SELECT COUNT(*) FROM item_tags", [], |row| row.get(0))
            .unwrap();
        let suppressions: i64 = conn
            .query_row("SELECT COUNT(*) FROM tag_suppressions", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(links, 0);
        assert_eq!(suppressions, 0);
    }

    #[test]
    fn ncase_index_rejects_duplicate_tag_names() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        apply(&mut conn, dir.path()).unwrap();

        conn.execute(
            "INSERT INTO tags (id, name, source, created_at) VALUES ('a', 'Work', 'manual', 0)",
            [],
        )
        .unwrap();
        assert!(conn
            .execute(
                "INSERT INTO tags (id, name, source, created_at) VALUES ('b', 'work', 'manual', 0)",
                [],
            )
            .is_err());
    }

    /// 0006：旧来源路径去掉 `\\?\` 前缀，并清掉旧删除流程留下的排除记录。
    #[test]
    fn migration_0006_normalizes_source_paths_and_clears_exclusions() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        conn.execute_batch(MIGRATIONS_TABLE).unwrap();
        for (version, sql) in MIGRATIONS.iter().take(5) {
            conn.execute_batch(sql).unwrap();
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now_millis()],
            )
            .unwrap();
        }
        conn.execute(
            r"INSERT INTO import_sources
               (id, root_path, path_key, include_subdirectories, include_images,
                include_text, ai_allowed, status, last_scanned_at, created_at, updated_at)
             VALUES ('s1', '\\?\C:\pics', '\\?\c:\pics', 1, 1, 1, 0, 'available', NULL, 0, 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO source_exclusions (source_id, relative_path, path_key, created_at)
             VALUES ('s1', 'a.webp', 'a.webp', 0)",
            [],
        )
        .unwrap();

        apply(&mut conn, dir.path()).unwrap();

        let (root, key): (String, String) = conn
            .query_row(
                "SELECT root_path, path_key FROM import_sources WHERE id = 's1'",
                [],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(root, r"C:\pics");
        assert_eq!(key, r"c:\pics");
        let exclusions: i64 = conn
            .query_row("SELECT COUNT(*) FROM source_exclusions", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(exclusions, 0);
    }

    /// 0010：旧的来源级 `ai_allowed=false` 归一为 1，不再具有任何效果。
    #[test]
    fn migration_0010_normalizes_legacy_ai_allowed() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        conn.execute_batch(MIGRATIONS_TABLE).unwrap();
        for (version, sql) in MIGRATIONS.iter().take(9) {
            conn.execute_batch(sql).unwrap();
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now_millis()],
            )
            .unwrap();
        }
        conn.execute(
            "INSERT INTO import_sources
               (id, root_path, path_key, include_subdirectories, include_images,
                include_text, ai_allowed, status, created_at, updated_at)
             VALUES ('s1', '/tmp/pics', '/tmp/pics', 1, 1, 1, 0, 'available', 0, 0)",
            [],
        )
        .unwrap();

        apply(&mut conn, dir.path()).unwrap();

        let ai_allowed: i64 = conn
            .query_row(
                "SELECT ai_allowed FROM import_sources WHERE id = 's1'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(ai_allowed, 1);
    }

    /// 0012：一次性清理存量 0 关联标签（手动与自动），保留仍有关联的标签。
    #[test]
    fn migration_0012_prunes_existing_orphan_tags() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        conn.execute_batch(MIGRATIONS_TABLE).unwrap();
        for (version, sql) in MIGRATIONS.iter().take(11) {
            conn.execute_batch(sql).unwrap();
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now_millis()],
            )
            .unwrap();
        }
        insert_item(&conn, "item-1");
        conn.execute(
            "INSERT INTO tags (id, name, source, created_at) VALUES
               ('t-keep', 'keep', 'manual', 0),
               ('t-orphan-manual', 'zero-manual', 'manual', 0),
               ('t-orphan-auto', 'zero-auto', 'auto', 0)",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO item_tags (item_id, tag_id, origin, created_at)
             VALUES ('item-1', 't-keep', 'manual', 0)",
            [],
        )
        .unwrap();

        apply(&mut conn, dir.path()).unwrap();

        let mut stmt = conn.prepare("SELECT id FROM tags ORDER BY id").unwrap();
        let remaining: Vec<String> = stmt
            .query_map([], |row| row.get(0))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(remaining, vec!["t-keep".to_string()]);
    }

    /// 0013：重建 items 约束并迁移状态；保留 rowid、AUTOINCREMENT 序列与全部外键子表行。
    #[test]
    fn migration_0013_redesigns_parse_status_and_preserves_relations() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        conn.execute_batch(MIGRATIONS_TABLE).unwrap();
        for (version, sql) in MIGRATIONS.iter().take(12) {
            conn.execute_batch(sql).unwrap();
            conn.execute(
                "INSERT INTO schema_migrations (version, applied_at) VALUES (?1, ?2)",
                params![version, now_millis()],
            )
            .unwrap();
        }

        // 造带间隙的 rowid 与多种状态组合：
        conn.execute_batch(
            "INSERT INTO items (rowid, id, kind, status, captured_at, original_path, content_hash, created_at, updated_at) VALUES
               (5,  'img-pending', 'image', 'pending', 1, 'a.png', 'h1', 0, 0),
               (8,  'img-ready-no-ai', 'image', 'ready', 2, 'b.png', 'h2', 0, 0),
               (12, 'img-ready-vlm', 'image', 'ready', 3, 'c.png', 'h3', 0, 0),
               (15, 'txt-ready-no-insight', 'text', 'ready', 4, 'd.txt', 'h4', 0, 0),
               (18, 'lnk-ready', 'link', 'ready', 5, '', 'h5', 0, 0),
               (20, 'img-parsing', 'image', 'parsing', 6, 'e.png', 'h6', 0, 0),
               (25, 'img-failed', 'image', 'failed', 7, 'f.png', 'h7', 0, 0);
             INSERT INTO insights (item_id, summary, summary_source, model_provider, updated_at) VALUES
               ('img-ready-no-ai', 'ocr text', 'ocr', NULL, 0),
               ('img-ready-vlm', 'ai desc', 'vlm', 'vlm-primary', 0);
             INSERT INTO tags (id, name, source, created_at) VALUES ('t1', 'work', 'manual', 0);
             INSERT INTO item_tags (item_id, tag_id, origin, created_at) VALUES ('img-ready-vlm', 't1', 'manual', 0);
             INSERT INTO snippet_html (item_id, html, created_at) VALUES ('txt-ready-no-insight', '<p>hi</p>', 0);",
        )
        .unwrap();

        apply(&mut conn, dir.path()).unwrap();

        // 外键开关必须已恢复为 ON
        let fk: i64 = conn
            .query_row("PRAGMA foreign_keys", [], |row| row.get(0))
            .unwrap();
        assert_eq!(fk, 1);

        // 状态转换与 rowid 完整保留
        let mut stmt = conn
            .prepare("SELECT rowid, id, status FROM items ORDER BY rowid")
            .unwrap();
        let rows: Vec<(i64, String, String)> = stmt
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect();
        assert_eq!(
            rows,
            vec![
                (5, "img-pending".into(), "failed".into()),
                (8, "img-ready-no-ai".into(), "unparsed".into()),
                (12, "img-ready-vlm".into(), "ready".into()),
                (15, "txt-ready-no-insight".into(), "unparsed".into()),
                (18, "lnk-ready".into(), "ready".into()),
                (20, "img-parsing".into(), "parsing".into()),
                (25, "img-failed".into(), "failed".into()),
            ]
        );

        // 子表记录未被级联删除
        let tag_links: i64 = conn
            .query_row("SELECT COUNT(*) FROM item_tags", [], |row| row.get(0))
            .unwrap();
        let insights: i64 = conn
            .query_row("SELECT COUNT(*) FROM insights", [], |row| row.get(0))
            .unwrap();
        let htmls: i64 = conn
            .query_row("SELECT COUNT(*) FROM snippet_html", [], |row| row.get(0))
            .unwrap();
        assert_eq!(tag_links, 1);
        assert_eq!(insights, 2);
        assert_eq!(htmls, 1);

        // CHECK 约束已更新：pending 被拒，unparsed 可写，且 AUTOINCREMENT 续接 > 25
        assert!(conn
            .execute(
                "INSERT INTO items (id, kind, status, captured_at, original_path, content_hash, created_at, updated_at)
                 VALUES ('bad', 'image', 'pending', 8, 'x.png', 'hx', 0, 0)",
                [],
            )
            .is_err());
        conn.execute(
            "INSERT INTO items (id, kind, status, captured_at, original_path, content_hash, created_at, updated_at)
             VALUES ('good', 'image', 'unparsed', 9, 'y.png', 'hy', 0, 0)",
            [],
        )
        .unwrap();
        let new_rowid: i64 = conn
            .query_row("SELECT rowid FROM items WHERE id = 'good'", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert!(new_rowid > 25);
    }

    #[test]
    fn migration_creates_one_backup_for_pending_version() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_v1_db(dir.path());
        apply(&mut conn, dir.path()).unwrap();

        let backups = dir.path().join(BACKUP_DIR);
        let names: Vec<String> = fs::read_dir(&backups)
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        // 备份名用「本次待应用迁移里的最高版本」：从 v1 库升级时是最后一条迁移的版本。
        let latest = MIGRATIONS.last().unwrap().0;
        assert_eq!(names, vec![format!("{BACKUP_PREFIX}{latest}")]);
        assert!(
            backups
                .join(format!("{BACKUP_PREFIX}{latest}"))
                .metadata()
                .unwrap()
                .len()
                > 0
        );
    }

    #[test]
    fn fresh_library_has_no_backup() {
        let dir = tempfile::tempdir().unwrap();
        let mut conn = open_file_db(dir.path());
        apply(&mut conn, dir.path()).unwrap();

        // 全新库没有旧结构，不产生备份（`backups/` 也不会被创建）。
        let backups = dir.path().join(BACKUP_DIR);
        assert!(!backups.exists());
    }

    #[test]
    fn prune_keeps_newest_backups_only() {
        let dir = tempfile::tempdir().unwrap();
        for version in 1..=4 {
            fs::write(dir.path().join(format!("{BACKUP_PREFIX}{version}")), b"bak").unwrap();
        }
        prune_backups(dir.path(), 2);

        let mut remaining: Vec<String> = fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .collect();
        remaining.sort();
        assert_eq!(
            remaining,
            vec![
                "visrecall.db.bak-3".to_string(),
                "visrecall.db.bak-4".to_string()
            ]
        );
    }
}
