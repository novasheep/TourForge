-- Author opt-in; existing posts remain unconsented.
ALTER TABLE community_posts ADD COLUMN knowledge_consent TINYINT(1) NOT NULL DEFAULT 0 COMMENT '作者单独授权知识参考';
