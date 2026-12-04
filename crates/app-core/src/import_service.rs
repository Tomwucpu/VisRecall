//! 主窗口单文件导入的预检与批次结果。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use visrecall_domain::{AppError, Item};

use crate::import_flow::{
    decode_imported_text, is_inside_library, is_reparse_or_cloud, ImportFlow, MAX_IMAGE_BYTES,
    MAX_IMPORT_FILES, MAX_TEXT_BYTES,
};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFileSummary {
    pub entry_id: String,
    pub file_name: String,
    pub size: u64,
    pub supported: bool,
    pub reason: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct FileImportReport {
    pub items: Vec<Item>,
    pub failures: Vec<(String, String)>,
}

pub struct ImportService {
    flow: Arc<ImportFlow>,
}

impl ImportService {
    pub fn new(flow: Arc<ImportFlow>) -> Self {
        Self { flow }
    }

    pub fn inspect(paths: &[PathBuf]) -> Vec<ImportFileSummary> {
        Self::inspect_with_root(paths, None)
    }

    pub fn inspect_with_root(
        paths: &[PathBuf],
        library_root: Option<&Path>,
    ) -> Vec<ImportFileSummary> {
        paths
            .iter()
            .enumerate()
            .map(|(index, path)| inspect_entry(&format!("file-{index}"), path, library_root))
            .collect()
    }

    /// 复用稳定 `entry_id` 预检文件批次，确保追加或移除单项后其余条目 ID 不漂移。
    pub fn inspect_entries(
        entries: &[(String, PathBuf)],
        library_root: Option<&Path>,
    ) -> Vec<ImportFileSummary> {
        entries
            .iter()
            .map(|(entry_id, path)| inspect_entry(entry_id, path, library_root))
            .collect()
    }

    pub fn import_files(&self, paths: &[PathBuf]) -> Result<FileImportReport, AppError> {
        if paths.is_empty() {
            return Err(AppError::InvalidInput("请选择要导入的文件".into()));
        }
        if paths.len() > MAX_IMPORT_FILES {
            return Err(AppError::InvalidInput(format!(
                "每批最多导入 {MAX_IMPORT_FILES} 个文件"
            )));
        }
        let mut report = FileImportReport::default();
        for path in paths {
            match self.flow.import_manual_file(path) {
                Ok(item) => {
                    self.flow.emit_item_created(&item);
                    report.items.push(item);
                }
                Err(err) => report
                    .failures
                    .push((path.display().to_string(), err.to_string())),
            }
        }
        Ok(report)
    }
}

fn inspect_entry(entry_id: &str, path: &Path, library_root: Option<&Path>) -> ImportFileSummary {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.display().to_string());
    let mut summary = ImportFileSummary {
        entry_id: entry_id.to_string(),
        file_name,
        size: 0,
        supported: false,
        reason: None,
    };

    let metadata = match fs::symlink_metadata(path) {
        Ok(metadata) => metadata,
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
            summary.reason = Some("文件不存在或已被移除".into());
            return summary;
        }
        Err(err) => {
            summary.reason = Some(format!("无法读取文件：{err}"));
            return summary;
        }
    };

    if is_reparse_or_cloud(&metadata) {
        summary.reason = Some("不支持符号链接或云端占位文件".into());
        return summary;
    }

    if metadata.is_dir() {
        summary.reason = Some("目录请切换至“目录”页导入".into());
        return summary;
    }

    if !metadata.is_file() {
        summary.reason = Some("不是普通文件，无法导入".into());
        return summary;
    }

    if library_root.is_some_and(|root| is_inside_library(path, root)) {
        summary.reason = Some("不能导入素材库内的文件".into());
        return summary;
    }

    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let (is_text, limit) = match extension.as_str() {
        "png" | "jpg" | "jpeg" | "webp" | "gif" => (false, MAX_IMAGE_BYTES),
        "txt" | "md" => (true, MAX_TEXT_BYTES),
        _ => {
            summary.size = metadata.len();
            summary.reason = Some("仅支持图片、TXT 和 Markdown".into());
            return summary;
        }
    };

    summary.size = metadata.len();
    if metadata.len() == 0 {
        summary.reason = Some("文件内容为空".into());
        return summary;
    }
    if metadata.len() > limit {
        summary.reason = Some(if is_text {
            "文本文件超过 500 KB".into()
        } else {
            "图片超过 20 MB".into()
        });
        return summary;
    }

    if is_text {
        match fs::read(path) {
            Ok(bytes) => {
                if decode_imported_text(&bytes).trim().is_empty() {
                    summary.reason = Some("文本内容为空白".into());
                    return summary;
                }
            }
            Err(err) => {
                summary.reason = Some(format!("无法读取文件：{err}"));
                return summary;
            }
        }
    }

    summary.supported = true;
    summary
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inspect_entries_checks_boundaries_and_preserves_entry_ids() {
        let dir = tempfile::tempdir().unwrap();
        let lib_dir = dir.path().join("library");
        fs::create_dir_all(&lib_dir).unwrap();

        let valid_txt = dir.path().join("ok.txt");
        fs::write(&valid_txt, "有内容").unwrap();

        let empty_txt = dir.path().join("empty.txt");
        fs::write(&empty_txt, b"").unwrap();

        let blank_md = dir.path().join("blank.md");
        fs::write(&blank_md, "  \n\t  ").unwrap();

        let inside_lib = lib_dir.join("self.txt");
        fs::write(&inside_lib, "库内文件").unwrap();

        let subdir = dir.path().join("folder");
        fs::create_dir(&subdir).unwrap();

        let entries = vec![
            ("e-10".into(), valid_txt),
            ("e-11".into(), empty_txt),
            ("e-12".into(), blank_md),
            ("e-13".into(), inside_lib),
            ("e-14".into(), subdir),
        ];

        let summaries = ImportService::inspect_entries(&entries, Some(&lib_dir));
        assert_eq!(summaries.len(), 5);
        assert_eq!(summaries[0].entry_id, "e-10");
        assert!(summaries[0].supported);
        assert_eq!(summaries[1].entry_id, "e-11");
        assert!(!summaries[1].supported);
        assert_eq!(summaries[1].reason.as_deref(), Some("文件内容为空"));
        assert!(!summaries[2].supported);
        assert_eq!(summaries[2].reason.as_deref(), Some("文本内容为空白"));
        assert!(!summaries[3].supported);
        assert_eq!(
            summaries[3].reason.as_deref(),
            Some("不能导入素材库内的文件")
        );
        assert!(!summaries[4].supported);
        assert!(summaries[4].reason.as_deref().unwrap().contains("目录"));
    }
}
