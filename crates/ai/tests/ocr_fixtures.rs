//! OCR fixtures：带已知文本的截图 + 1 张无文字纯色图（仓库内置，`tests/fixtures/`）。
//!
//! - `#[ignore]` 用例需要模型文件（PP-OCR 主路径），本地 `cargo test -p visrecall-ai -- --ignored` 必跑；
//! - Windows.Media.Ocr 的真实识别仅在系统明确报告无语言包时跳过。

use std::path::PathBuf;

use visrecall_ai::ocr::{OcrChain, PpocrOcr, PPOCR_ID, WINDOWS_OCR_ID};
use visrecall_domain::providers::OcrProvider;
use visrecall_domain::AppError;

fn fixture(name: &str) -> Vec<u8> {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests")
        .join("fixtures")
        .join(name);
    std::fs::read(&path).unwrap_or_else(|e| panic!("读取 fixture {} 失败：{e}", path.display()))
}

fn ppocr() -> PpocrOcr {
    let dir = visrecall_ai::models::resolve_model_dir()
        .expect("模型目录缺失：先准备 models/（见 models/manifest.json）");
    PpocrOcr::load(&dir).expect("PP-OCR 模型加载失败")
}

fn assert_key_phrases(text: &str, phrases: &[&str]) {
    for phrase in phrases {
        assert!(
            text.contains(phrase),
            "OCR 文本缺少关键短语 {phrase:?}，实际文本：\n{text}"
        );
    }
}

#[test]
#[ignore = "needs real model files under models/"]
fn ppocr_reads_chinese_dialog_fixture() {
    let ocr = ppocr();
    let output = ocr.recognize(&fixture("zh_dialog.png")).unwrap();
    let text = output.text.clone().unwrap_or_default();
    assert_key_phrases(&text, &["导出文件失败", "请检查磁盘空间", "确定"]);
    assert!(!output.boxes.is_empty());
    assert!(output.confidence.unwrap() > 0.5);
}

#[test]
#[ignore = "needs real model files under models/"]
fn ppocr_reads_chinese_form_fixture() {
    let ocr = ppocr();
    let output = ocr.recognize(&fixture("zh_form.png")).unwrap();
    let text = output.text.clone().unwrap_or_default();
    assert_key_phrases(&text, &["用户名", "admin", "登录"]);
}

#[test]
#[ignore = "needs real model files under models/"]
fn ppocr_reads_english_error_fixture() {
    let ocr = ppocr();
    let output = ocr.recognize(&fixture("en_error.png")).unwrap();
    let text = output.text.clone().unwrap_or_default();
    assert_key_phrases(
        &text,
        &["502", "Bad Gateway", "database connection timeout"],
    );
}

#[test]
#[ignore = "needs real model files under models/"]
fn ppocr_reads_invoice_numbers_and_dates() {
    let ocr = ppocr();
    let output = ocr.recognize(&fixture("zh_invoice.png")).unwrap();
    let text = output.text.clone().unwrap_or_default();
    assert_key_phrases(&text, &["00329181", "2026-10-11", "1280.00"]);
}

#[test]
#[ignore = "needs real model files under models/"]
fn blank_image_is_an_empty_result_not_an_error() {
    let ocr = ppocr();
    let output = ocr
        .recognize(&fixture("blank.png"))
        .expect("无字图片必须返回 Ok");
    assert!(!output.has_text(), "text={:?}", output.text);
    assert!(output.boxes.is_empty(), "boxes={:?}", output.boxes);
    assert!(
        output.confidence.is_none(),
        "无文字时置信度必须是 None（0 会误触「置信度低」标注）"
    );
}

#[test]
#[ignore = "needs real model files under models/"]
fn boxes_are_normalized_and_confidence_in_range() {
    let ocr = ppocr();
    let output = ocr.recognize(&fixture("zh_invoice.png")).unwrap();
    assert!(!output.boxes.is_empty(), "有文字的素材应返回识别框");
    for obox in &output.boxes {
        assert!((0.0..=1.0).contains(&obox.x), "{obox:?}");
        assert!((0.0..=1.0).contains(&obox.y), "{obox:?}");
        assert!(obox.w > 0.0 && obox.x + obox.w <= 1.0 + 1e-4, "{obox:?}");
        assert!(obox.h > 0.0 && obox.y + obox.h <= 1.0 + 1e-4, "{obox:?}");
    }
    let confidence = output.confidence.unwrap();
    assert!((0.0..=1.0).contains(&confidence), "{confidence}");
}

#[test]
#[ignore = "needs real model files under models/"]
fn chain_prefers_ppocr_when_models_exist() {
    let dir = visrecall_ai::models::resolve_model_dir().expect("模型目录缺失");
    let chain = OcrChain::with_model_dir(Some(&dir));
    assert!(chain.ppocr_available());
    assert_eq!(chain.id(), PPOCR_ID);
    let (output, engine) = chain
        .recognize_with_engine(&fixture("zh_dialog.png"))
        .unwrap();
    assert_eq!(engine, PPOCR_ID);
    assert!(output.has_text());
}

#[test]
fn missing_model_routes_a_real_screenshot_to_windows_ocr_when_language_is_available() {
    let dir = tempfile::tempdir().unwrap();
    let chain = OcrChain::with_model_dir(Some(dir.path()));
    assert!(!chain.ppocr_available());

    match chain.recognize_with_engine(&fixture("zh_dialog.png")) {
        Ok((output, engine)) => {
            assert_eq!(engine, WINDOWS_OCR_ID);
            assert!(output.has_text(), "Windows OCR 应识别出文字");
            assert!(output.confidence.is_none(), "Windows OCR 不提供置信度");
        }
        Err(AppError::Internal(message))
            if message.starts_with("windows-ocr: no OCR language available") =>
        {
            eprintln!("Windows 缺少 OCR 语言包，跳过真实图片识别：{message}");
        }
        Err(err) => panic!("Windows OCR 降级识别失败：{err}"),
    }
}
