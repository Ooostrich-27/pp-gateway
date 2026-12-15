-- 已有 0.1.0 实例升级商业洞察与反馈归因字段时，由 DBA 执行。
-- 新库直接执行 001_schema.sql 即可，无需再跑这份脚本。

ALTER TABLE users
    ADD COLUMN company_size VARCHAR(32) NOT NULL DEFAULT '' AFTER bio,
    ADD COLUMN use_case VARCHAR(120) NOT NULL DEFAULT '' AFTER company_size,
    ADD COLUMN referral_source VARCHAR(64) NOT NULL DEFAULT '' AFTER use_case;

ALTER TABLE notes
    ADD COLUMN category VARCHAR(24) NOT NULL DEFAULT 'feedback' AFTER app_id,
    ADD KEY idx_notes_category (category),
    ADD CONSTRAINT chk_notes_category CHECK (category IN ('feedback', 'bug', 'feature', 'intent'));

ALTER TABLE events
    ADD KEY idx_events_action_created (action, created_at),
    ADD KEY idx_events_actor_app_action (actor_id, app_id, action, created_at);
