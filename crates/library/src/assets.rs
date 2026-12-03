//! 按素材 ID 统一解析托管文件和外部引用，调用方不接触任意绝对路径。

use std::fs;
use std::path::{Component, Path, PathBuf};

use encoding_rs::{GB18030, UTF_16BE, UTF_16LE};
use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use visrecall_domain::item::StorageMode;
use visrecall_domain::AppError;

use crate::db::{db_error, Library};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedAsset {
    pub item_id: String,
    pub storage_mode: StorageMode,
    pub path: PathBuf,
    pub source_id: Option<String>,
    pub relative_path: String,
    pub revision: i64,
}

/// 外部引用资产的实时探测快照（不暴露未校验路径）。
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReferenceProbe {
    pub source_id: String,
    pub source_path: String,
    pub relative_path: String,
    /// 当前有效状态：`available` / `missing` / `permission_denied` / `removed`。
    pub status: String,
    /// 库内原先记录的 `external_assets.source_status`。
    pub persisted_status: String,
    pub last_indexed_at: Option<i64>,
    /// 是否能打开文件所在目录（文件丢失但父目录或来源根目录仍在时为 `true`）。
    pub can_reveal_directory: bool,
}

pub struct AssetReader<'a> {
    library: &'a Library,
}

impl<'a> AssetReader<'a> {
    pub fn new(library: &'a Library) -> Self {
        Self { library }
    }

    pub fn resolve(&self, item_id: &str) -> Result<ResolvedAsset, AppError> {
        let conn = self.library.conn()?;
        let row = conn
            .query_row(
                "SELECT i.original_path, i.storage_mode, i.revision,
                        s.id, s.root_path, s.status, e.relative_path
                 FROM items i
                 LEFT JOIN external_assets e ON e.item_id = i.id
                 LEFT JOIN import_sources s ON s.id = e.source_id
                 WHERE i.id = ?1",
                [item_id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, i64>(2)?,
                        row.get::<_, Option<String>>(3)?,
                        row.get::<_, Option<String>>(4)?,
                        row.get::<_, Option<String>>(5)?,
                        row.get::<_, Option<String>>(6)?,
                    ))
                },
            )
            .optional()
            .map_err(db_error)?
            .ok_or(AppError::NotFound)?;
        drop(conn);

        let mode = StorageMode::parse(&row.1)
            .ok_or_else(|| AppError::SchemaViolation(format!("未知存储模式：{}", row.1)))?;
        match mode {
            StorageMode::Managed => {
                if row.0.is_empty() {
                    return Err(AppError::FileMissing(item_id.to_string()));
                }
                Ok(ResolvedAsset {
                    item_id: item_id.to_string(),
                    storage_mode: mode,
                    path: self.library.resolve_existing_or_join(&row.0)?,
                    source_id: None,
                    relative_path: row.0,
                    revision: row.2,
                })
            }
            StorageMode::Reference => {
                let (source_id, root, status, relative) = match (row.3, row.4, row.5, row.6) {
                    (Some(id), Some(root), Some(status), Some(relative)) => {
                        (id, root, status, relative)
                    }
                    _ => {
                        return Err(AppError::SchemaViolation(format!(
                            "引用素材 {item_id} 缺少来源映射"
                        )))
                    }
                };
                if status == "removed" {
                    return Err(AppError::FileMissing(relative));
                }
                validate_relative_path(&relative)?;
                let root = PathBuf::from(root);
                let canonical_root = fs::canonicalize(&root)
                    .map_err(|_| AppError::FileMissing(root.display().to_string()))?;
                let candidate = canonical_root.join(&relative);
                reject_reparse_point(&candidate)?;
                let canonical =
                    fs::canonicalize(&candidate).map_err(|err| map_read_error(&candidate, err))?;
                if !canonical.starts_with(&canonical_root) {
                    return Err(AppError::InvalidInput("引用路径逃逸来源目录".into()));
                }
                reject_reparse_point(&canonical)?;
                Ok(ResolvedAsset {
                    item_id: item_id.to_string(),
                    storage_mode: mode,
                    path: canonical,
                    source_id: Some(source_id),
                    relative_path: relative,
                    revision: row.2,
                })
            }
        }
    }

    pub fn read_bytes(&self, item_id: &str, maximum: u64) -> Result<Vec<u8>, AppError> {
        let asset = self.resolve(item_id)?;
        let metadata = fs::metadata(&asset.path).map_err(|err| map_read_error(&asset.path, err))?;
        if metadata.len() > maximum {
            return Err(AppError::InvalidInput(format!(
                "文件超过大小限制：{} 字节",
                metadata.len()
            )));
        }
        fs::read(&asset.path).map_err(|err| map_read_error(&asset.path, err))
    }

    /// 文本引用与托管导入共用编码兼容规则，输出 UTF-8 字符串。
    pub fn read_text(&self, item_id: &str, maximum: u64) -> Result<String, AppError> {
        let bytes = self.read_bytes(item_id, maximum)?;
        Ok(decode_text(&bytes))
    }

    /// 轻量探测外部引用文件的实时状态（不读取文件内容，仅做元数据 `stat`）。
    ///
    /// - 托管素材返回 `Ok(None)`；
    /// - 来源已移除时返回 `status = "removed"` 且不可打开目录；
    /// - 文件缺失但父目录或来源根目录仍在时，`can_reveal_directory = true`。
    pub fn probe_reference(&self, item_id: &str) -> Result<Option<ReferenceProbe>, AppError> {
        let Some(asset) = self.library.external_asset_for_item(item_id)? else {
            return Ok(None);
        };
        let source = self.library.get_import_source(&asset.source_id)?;
        let (source_path, source_status) = match source {
            Some(source) => (source.root_path, source.status),
            None => (String::new(), crate::SourceStatus::Removed),
        };

        if source_status == crate::SourceStatus::Removed {
            return Ok(Some(ReferenceProbe {
                source_id: asset.source_id,
                source_path,
                relative_path: asset.relative_path,
                status: "removed".into(),
                persisted_status: asset.source_status,
                last_indexed_at: asset.indexed_at,
                can_reveal_directory: false,
            }));
        }

        if validate_relative_path(&asset.relative_path).is_err() {
            return Ok(Some(ReferenceProbe {
                source_id: asset.source_id,
                source_path,
                relative_path: asset.relative_path,
                status: "missing".into(),
                persisted_status: asset.source_status,
                last_indexed_at: asset.indexed_at,
                can_reveal_directory: false,
            }));
        }

        let root = PathBuf::from(&source_path);
        let canonical_root = match fs::canonicalize(&root) {
            Ok(dir) if dir.is_dir() => dir,
            Err(err) if err.kind() == std::io::ErrorKind::PermissionDenied => {
                return Ok(Some(ReferenceProbe {
                    source_id: asset.source_id,
                    source_path,
                    relative_path: asset.relative_path,
                    status: "permission_denied".into(),
                    persisted_status: asset.source_status,
                    last_indexed_at: asset.indexed_at,
                    can_reveal_directory: false,
                }));
            }
            _ => {
                return Ok(Some(ReferenceProbe {
                    source_id: asset.source_id,
                    source_path,
                    relative_path: asset.relative_path,
                    status: "missing".into(),
                    persisted_status: asset.source_status,
                    last_indexed_at: asset.indexed_at,
                    can_reveal_directory: false,
                }));
            }
        };

        let candidate = canonical_root.join(&asset.relative_path);
        let status = match probe_candidate_file(&canonical_root, &candidate) {
            Ok(()) => "available",
            Err(ProbeError::PermissionDenied) => "permission_denied",
            Err(ProbeError::Missing) => "missing",
        };
        let can_reveal_directory =
            nearest_existing_directory(&canonical_root, &candidate).is_some();

        Ok(Some(ReferenceProbe {
            source_id: asset.source_id,
            source_path,
            relative_path: asset.relative_path,
            status: status.into(),
            persisted_status: asset.source_status,
            last_indexed_at: asset.indexed_at,
            can_reveal_directory,
        }))
    }

    /// 探测外部引用状态并按需回写 `external_assets.source_status`，返回 `(快照, 是否变化)`。
    pub fn sync_reference_status(
        &self,
        item_id: &str,
    ) -> Result<Option<(ReferenceProbe, bool)>, AppError> {
        let Some(probe) = self.probe_reference(item_id)? else {
            return Ok(None);
        };
        let persistable = matches!(
            probe.status.as_str(),
            "available" | "missing" | "permission_denied"
        );
        let changed = persistable && probe.status != probe.persisted_status;
        if changed {
            self.library
                .set_external_asset_status(item_id, &probe.status)?;
        }
        Ok(Some((probe, changed)))
    }

    /// 解析「打开所在目录」的目标目录：文件存在时取其父目录；文件缺失时向上退回到
    /// 来源根目录内最近一个仍存在的目录，方便用户找回被移动的文件。
    pub fn resolve_reveal_directory(&self, item_id: &str) -> Result<PathBuf, AppError> {
        let Some(asset) = self.library.external_asset_for_item(item_id)? else {
            return Err(AppError::InvalidInput("该素材不是引用文件".into()));
        };
        let Some(source) = self.library.get_import_source(&asset.source_id)? else {
            return Err(AppError::FileMissing(asset.relative_path));
        };
        if source.status == crate::SourceStatus::Removed {
            return Err(AppError::FileMissing(asset.relative_path));
        }
        validate_relative_path(&asset.relative_path)?;
        let root = PathBuf::from(&source.root_path);
        let canonical_root =
            fs::canonicalize(&root).map_err(|err| map_read_error(&root, err))?;
        if !canonical_root.is_dir() {
            return Err(AppError::FileMissing(source.root_path));
        }
        let candidate = canonical_root.join(&asset.relative_path);
        nearest_existing_directory(&canonical_root, &candidate)
            .ok_or(AppError::FileMissing(source.root_path))
    }
}

enum ProbeError {
    Missing,
    PermissionDenied,
}

fn probe_candidate_file(canonical_root: &Path, candidate: &Path) -> Result<(), ProbeError> {
    let metadata = match fs::symlink_metadata(candidate) {
        Ok(meta) => meta,
        Err(err) if err.kind() == std::io::ErrorKind::PermissionDenied => {
            return Err(ProbeError::PermissionDenied);
        }
        Err(_) => return Err(ProbeError::Missing),
    };
    if metadata.file_type().is_symlink() || is_windows_reparse_point(&metadata) || !metadata.is_file() {
        return Err(ProbeError::Missing);
    }
    let canonical = match fs::canonicalize(candidate) {
        Ok(path) => path,
        Err(err) if err.kind() == std::io::ErrorKind::PermissionDenied => {
            return Err(ProbeError::PermissionDenied);
        }
        Err(_) => return Err(ProbeError::Missing),
    };
    if !canonical.starts_with(canonical_root) {
        return Err(ProbeError::Missing);
    }
    Ok(())
}

/// 从 `candidate` 的父目录起逐级向上查找仍位于 `canonical_root` 内的最近存在目录。
fn nearest_existing_directory(canonical_root: &Path, candidate: &Path) -> Option<PathBuf> {
    let mut current = candidate.parent();
    while let Some(dir) = current {
        if let Ok(meta) = fs::symlink_metadata(dir) {
            if !meta.file_type().is_symlink()
                && !is_windows_reparse_point(&meta)
                && meta.is_dir()
            {
                if let Ok(canonical) = fs::canonicalize(dir) {
                    if canonical.starts_with(canonical_root) {
                        return Some(canonical);
                    }
                }
            }
        }
        if dir == canonical_root {
            break;
        }
        current = dir.parent();
    }
    None
}

fn is_windows_reparse_point(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
    }
    #[cfg(not(windows))]
    {
        let _ = metadata;
        false
    }
}

fn decode_text(bytes: &[u8]) -> String {
    let (text, _) = if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        (String::from_utf8_lossy(&bytes[3..]).into_owned(), ())
    } else if bytes.starts_with(&[0xFF, 0xFE]) {
        (UTF_16LE.decode(&bytes[2..]).0.into_owned(), ())
    } else if bytes.starts_with(&[0xFE, 0xFF]) {
        (UTF_16BE.decode(&bytes[2..]).0.into_owned(), ())
    } else if std::str::from_utf8(bytes).is_ok() {
        (String::from_utf8_lossy(bytes).into_owned(), ())
    } else {
        (GB18030.decode(bytes).0.into_owned(), ())
    };
    text
}

pub fn validate_relative_path(relative: &str) -> Result<(), AppError> {
    if relative.is_empty()
        || relative.contains('\0')
        || relative.contains(':')
        || relative.starts_with('/')
        || relative.starts_with('\\')
    {
        return Err(AppError::InvalidInput("非法引用相对路径".into()));
    }
    let path = Path::new(relative);
    if path
        .components()
        .any(|part| !matches!(part, Component::Normal(_)))
        || relative
            .split(['/', '\\'])
            .any(|part| part == ".." || part.is_empty())
    {
        return Err(AppError::InvalidInput("引用路径包含逃逸片段".into()));
    }
    Ok(())
}

fn reject_reparse_point(path: &Path) -> Result<(), AppError> {
    let metadata = fs::symlink_metadata(path).map_err(|err| map_read_error(path, err))?;
    if metadata.file_type().is_symlink() {
        return Err(AppError::InvalidInput("不读取符号链接引用".into()));
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return Err(AppError::InvalidInput("不读取 Windows 重解析点".into()));
        }
    }
    Ok(())
}

fn map_read_error(path: &Path, err: std::io::Error) -> AppError {
    if err.kind() == std::io::ErrorKind::PermissionDenied {
        AppError::Io(format!("无权限读取 {}: {err}", path.display()))
    } else {
        AppError::FileMissing(path.display().to_string())
    }
}
