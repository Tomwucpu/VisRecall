//! 使用临时空目录验证嵌入 Provider 的状态转移，无需真实模型。

use visrecall_ai::embedder::BgeEmbedder;
use visrecall_domain::providers::EmbeddingProvider;
use visrecall_domain::AppError;

#[test]
fn empty_batch_returns_empty_and_leaves_embedder_unloaded() {
    let dir = tempfile::tempdir().unwrap();
    let embedder = BgeEmbedder::new(dir.path());
    assert!(!embedder.ready());

    assert!(embedder.embed_sync(&[]).unwrap().is_empty());
    assert!(!embedder.ready());
}

#[test]
fn warm_up_with_missing_model_reports_file_missing_then_stays_failed() {
    let dir = tempfile::tempdir().unwrap();
    let embedder = BgeEmbedder::new(dir.path());

    let first = embedder.warm_up().expect_err("首次加载应报告模型缺失");
    assert!(matches!(first, AppError::FileMissing(_)), "{first:?}");

    // 失败为终态。再次尝试应返回已失败的错误，而非再次尝试读取模型文件。
    let second = embedder.warm_up().expect_err("失败后不应重新加载");
    assert!(matches!(second, AppError::Internal(_)), "{second:?}");
    assert!(!embedder.ready());
}

#[tokio::test]
async fn async_provider_propagates_missing_model_error_and_remains_unready() {
    let dir = tempfile::tempdir().unwrap();
    let embedder = BgeEmbedder::new(dir.path());
    let err = embedder
        .embed(&["你好".to_string()])
        .await
        .expect_err("异步入口应报告模型缺失");
    assert!(matches!(err, AppError::FileMissing(_)), "{err:?}");
    assert!(!embedder.ready());
}
