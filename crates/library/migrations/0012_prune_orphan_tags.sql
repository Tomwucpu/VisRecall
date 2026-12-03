-- 迁移 0012：清理历史残留的 0 关联标签。
-- 之后删除素材、移除引用来源或解除最后一条关联时都会在同一事务内自动清理归 0 标签。
DELETE FROM tags
WHERE NOT EXISTS (SELECT 1 FROM item_tags it WHERE it.tag_id = tags.id);
