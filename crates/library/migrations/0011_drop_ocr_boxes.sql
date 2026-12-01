-- 去除图片 OCR 位置高亮功能：删除 insights.ocr_boxes_json 列。
ALTER TABLE insights DROP COLUMN ocr_boxes_json;
