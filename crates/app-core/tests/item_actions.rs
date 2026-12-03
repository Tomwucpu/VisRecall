//! 改名与批量删除的编排测试：事件只发一次、`NotFound` 幂等、来源标题不被覆盖。

use std::path::Path;
use std::sync::Arc;

use visrecall_app_core::events::{AppEvent, RecordingSink};
use visrecall_app_core::{AppCore, AppPaths};
use visrecall_domain::item::{ItemKind, NewItem};
use visrecall_library::AppConfig;

fn paths_in(dir: &Path) -> AppPaths {
    AppPaths {
        config_file: dir.join("config.json"),
        default_library_root: dir.join("library"),
    }
}

fn open(dir: &Path) -> (AppCore, Arc<RecordingSink>) {
    let paths = paths_in(dir);
    let mut config = AppConfig {
        library_path: paths.default_library_root.clone(),
        ..AppConfig::default()
    };
    // 默认组合键在开发机上常被截图工具占用，测试换一个几乎不会冲突的组合。
    config.hotkeys.capture = "Ctrl+Alt+Shift+F8".to_string();
    config.save_atomic(&paths.config_file).unwrap();

    let sink = Arc::new(RecordingSink::default());
    (AppCore::open(paths, sink.clone()), sink)
}

fn insert_item(core: &AppCore, n: i64) -> String {
    let item = core
        .library()
        .unwrap()
        .insert_item(NewItem {
            kind: ItemKind::Image,
            captured_at: 1_700_000_000_000 + n,
            source_app: Some("chrome.exe".into()),
            source_title: Some(format!("来源标题 {n}")),
            source_url: None,
            width: Some(100),
            height: Some(50),
            char_count: None,
            original_path: format!("originals/images/2026/11/{n}.png"),
            content_hash: format!("hash-{n}"),
        })
        .unwrap();
    item.id
}

#[test]
fn rename_item_updates_title_and_emits_once() {
    let dir = tempfile::tempdir().unwrap();
    let (core, sink) = open(dir.path());
    let id = insert_item(&core, 1);

    let renamed = core.rename_item(&id, Some("季度营收")).unwrap();
    assert_eq!(renamed.title.as_deref(), Some("季度营收"));
    assert_eq!(
        renamed.source_title.as_deref(),
        Some("来源标题 1"),
        "改名不能覆盖来源标题"
    );

    let rename_events: Vec<String> = sink
        .events()
        .into_iter()
        .filter_map(|event| match event {
            AppEvent::ItemRenamed(payload) => Some(payload.id),
            _ => None,
        })
        .collect();
    assert_eq!(rename_events, vec![id.clone()]);

    // 清空标题 = 恢复未改名。
    let cleared = core.rename_item(&id, None).unwrap();
    assert!(cleared.title.is_none());
}

#[test]
fn delete_items_is_idempotent_and_emits_one_batch_event() {
    let dir = tempfile::tempdir().unwrap();
    let (core, sink) = open(dir.path());
    let first = insert_item(&core, 1);
    let second = insert_item(&core, 2);
    let kept = insert_item(&core, 3);

    let report = core
        .delete_items(&[
            first.clone(),
            second.clone(),
            // 重复 id 与不存在的 id：都应计入「已删除」，且不阻断整批。
            second.clone(),
            "missing".to_string(),
        ])
        .unwrap();
    assert_eq!(report.deleted, 3);
    assert_eq!(report.failed, 0);

    let remaining = core.library().unwrap().list_items(None, 10).unwrap();
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0].id, kept);

    let events = sink.events();
    let batch: Vec<(u64, u64)> = events
        .iter()
        .filter_map(|event| match event {
            AppEvent::ItemsDeleted(payload) => Some((payload.deleted, payload.failed)),
            _ => None,
        })
        .collect();
    assert_eq!(batch, vec![(3, 0)], "批量删除只发一次汇总事件");
    assert!(
        !events
            .iter()
            .any(|event| matches!(event, AppEvent::ItemDeleted(_))),
        "批量路径不应逐条发 item_deleted"
    );
}

#[test]
fn delete_items_ignores_blank_ids_without_failing() {
    let dir = tempfile::tempdir().unwrap();
    let (core, _sink) = open(dir.path());
    let id = insert_item(&core, 1);

    let report = core
        .delete_items(&["".to_string(), "   ".to_string(), id.clone()])
        .unwrap();
    assert_eq!(report.deleted, 1);
    assert_eq!(report.deleted_ids, vec![id]);
    assert_eq!(core.library().unwrap().count_items().unwrap(), 0);
}

#[test]
fn reparse_rejects_missing_external_reference_without_entering_parsing() {
    let dir = tempfile::tempdir().unwrap();
    let source_dir = tempfile::tempdir().unwrap();
    let file = source_dir.path().join("doc.txt");
    std::fs::write(&file, "原始内容").unwrap();

    let (core, sink) = open(dir.path());
    let library = core.library().unwrap();
    let source = library
        .create_import_source(visrecall_library::NewImportSource {
            root_path: source_dir.path().display().to_string(),
            include_subdirectories: true,
            include_images: true,
            include_text: true,
        })
        .unwrap();
    let item = library
        .insert_reference_item(
            &source.id,
            "doc.txt",
            12,
            1,
            NewItem {
                kind: ItemKind::Text,
                captured_at: 1_700_000_000_000,
                source_app: Some("VisRecall".into()),
                source_title: Some("doc".into()),
                source_url: None,
                width: None,
                height: None,
                char_count: Some(4),
                original_path: String::new(),
                content_hash: "hash-doc".into(),
            },
        )
        .unwrap();
    library
        .update_status(&item.id, visrecall_domain::ItemStatus::Ready, None)
        .unwrap();

    // 外部文件移走后点重新解析：应直接返回 FILE_MISSING，保持 Ready 不卡在 parsing，
    // 不入队任务，并同步把 reference_status 标为 missing 发出刷新事件。
    std::fs::remove_file(&file).unwrap();
    let err = core.reparse_item(&item.id).unwrap_err();
    assert!(matches!(err, visrecall_domain::AppError::FileMissing(_)));

    let stored = library.get_item(&item.id).unwrap().unwrap();
    assert_eq!(stored.status, visrecall_domain::ItemStatus::Ready);
    assert_eq!(stored.reference_status.as_deref(), Some("missing"));
    assert_eq!(library.job_counts().unwrap(), (0, 0));
    assert!(sink.events().iter().any(|event| matches!(
        event,
        AppEvent::ItemUpdated(payload) if payload.id == item.id && payload.fields.contains(&"referenceStatus".to_string())
    )));
}

#[test]
fn directory_relocate_recovers_status_and_remove_emits_batch_deleted() {
    let dir = tempfile::tempdir().unwrap();
    let old_dir = tempfile::tempdir().unwrap();
    let new_dir = tempfile::tempdir().unwrap();
    std::fs::write(old_dir.path().join("note.txt"), "hello world").unwrap();
    std::fs::write(new_dir.path().join("note.txt"), "hello world").unwrap();

    let (core, sink) = open(dir.path());
    let library = core.library().unwrap();
    let source = library
        .create_import_source(visrecall_library::NewImportSource {
            root_path: old_dir.path().display().to_string(),
            include_subdirectories: true,
            include_images: true,
            include_text: true,
        })
        .unwrap();
    let item = library
        .insert_reference_item(
            &source.id,
            "note.txt",
            11,
            1,
            NewItem {
                kind: ItemKind::Text,
                captured_at: 1_700_000_000_000,
                source_app: Some("VisRecall".into()),
                source_title: Some("note".into()),
                source_url: None,
                width: None,
                height: None,
                char_count: Some(11),
                original_path: String::new(),
                content_hash: "hash-note".into(),
            },
        )
        .unwrap();
    library.tag_add(&item.id, "目录标签").unwrap();
    library
        .set_external_asset_status(&item.id, "missing")
        .unwrap();

    // 重新定位后自动把新目录里存在的文件恢复为 available 并通知前端。
    core.directory_imports()
        .unwrap()
        .relocate(&source.id, new_dir.path())
        .unwrap();
    assert_eq!(
        library.get_item(&item.id).unwrap().unwrap().reference_status.as_deref(),
        Some("available")
    );
    assert!(sink.events().iter().any(|event| matches!(
        event,
        AppEvent::ItemUpdated(payload) if payload.id == item.id
    )));

    // 移除来源并删除素材：发一次批量 ItemsDeleted（含 deleted_ids），并清掉归 0 标签。
    let removed = core
        .directory_imports()
        .unwrap()
        .remove(&source.id, true)
        .unwrap();
    assert_eq!(removed, 1);
    assert!(library.tags_list().unwrap().is_empty());
    assert!(sink.events().iter().any(|event| matches!(
        event,
        AppEvent::ItemsDeleted(payload) if payload.deleted == 1 && payload.deleted_ids == vec![item.id.clone()]
    )));
    assert!(!sink
        .events()
        .iter()
        .any(|event| matches!(event, AppEvent::ItemDeleted(_))));
}
