import type { ImportFileSummaryDto } from "../../lib/bindings";
import { formatBytes } from "../../lib/format";

type Props = {
  files: readonly ImportFileSummaryDto[];
  disabled?: boolean;
  onRemove: (entryId: string) => void;
};

function fileIconKind(fileName: string): "image" | "text" | "other" {
  if (/\.(png|jpe?g|webp|gif)$/i.test(fileName)) return "image";
  if (/\.(txt|md)$/i.test(fileName)) return "text";
  return "other";
}

function FileTypeIcon({ fileName }: { fileName: string }) {
  const kind = fileIconKind(fileName);
  if (kind === "image") {
    return (
      <svg className="import-file-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
        <circle cx="7" cy="8" r="1.4" />
        <path d="M3.5 14.5l4-4 3 3 2.5-2.5 3.5 3.5" />
      </svg>
    );
  }
  if (kind === "text") {
    return (
      <svg className="import-file-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M5 2.5h7l3.5 3.5V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z" />
        <path d="M7 9h6M7 12.5h6M7 15.5h3.5" />
      </svg>
    );
  }
  return (
    <svg className="import-file-icon" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <path d="M5 2.5h7l3.5 3.5V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/** 待导入文件列表：移除即消失，不支持项展示明确中文原因。 */
export function ImportFileList({ files, disabled = false, onRemove }: Props) {
  return (
    <ul className="import-file-list" aria-label="待导入文件">
      {files.map((file) => (
        <li key={file.entryId} className={file.supported ? undefined : "is-unsupported"}>
          <FileTypeIcon fileName={file.fileName} />
          <div className="import-file-copy">
            <strong title={file.fileName}>{file.fileName}</strong>
            <span className="import-file-meta">
              <span className="mono">{formatBytes(file.size)}</span>
              {!file.supported && (
                <span className="import-file-reason">· {file.reason ?? "不支持此文件类型"}</span>
              )}
            </span>
          </div>
          <button
            type="button"
            className="icon-btn"
            disabled={disabled}
            aria-label={`移除 ${file.fileName}`}
            onClick={() => onRemove(file.entryId)}
          >
            <svg width="13" height="13" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </li>
      ))}
    </ul>
  );
}
