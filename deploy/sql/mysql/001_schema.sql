-- MySQL 8 / RDS。空库执行这一份。表在下面的 CREATE TABLE 里一次建完。
-- 只由 DBA 执行。运行账号没有 DDL。进程也不建表。
-- 先 USE 目标库。运行权限在 002_app_grants.sql：改库名、账号、主机后再执行。
-- 换引擎时另建 deploy/sql/<engine>/，不要改这份。

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    username VARCHAR(40) NOT NULL,
    company VARCHAR(120) NOT NULL,
    title VARCHAR(80) NOT NULL,
    department VARCHAR(80) NOT NULL DEFAULT '',
    industry VARCHAR(80) NOT NULL DEFAULT '',
    bio VARCHAR(200) NOT NULL DEFAULT '',
    company_size VARCHAR(32) NOT NULL DEFAULT '',
    use_case VARCHAR(120) NOT NULL DEFAULT '',
    referral_source VARCHAR(64) NOT NULL DEFAULT '',
    email VARCHAR(254) NOT NULL,
    phone CHAR(11) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'user',
    active TINYINT(1) NOT NULL DEFAULT 1,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    -- utf8mb4_unicode_ci 下，Admin 和 admin 是同一个用户名。
    UNIQUE KEY uk_users_username (username),
    CONSTRAINT chk_users_role CHECK (role IN ('user', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uk_sessions_token_hash (token_hash),
    KEY idx_sessions_user (user_id),
    KEY idx_sessions_expires (expires_at),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS apps (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    slug VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    path_prefix VARCHAR(128) NOT NULL,
    upstream_host VARCHAR(16) NOT NULL DEFAULT '127.0.0.1',
    upstream_port INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 移除原型是归档：行留着，试用记录才对得上。slug 和 path_prefix 换成 'archived <id>'，原来的名字可以再用。
    archived_at TIMESTAMP NULL DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_apps_slug (slug),
    UNIQUE KEY uk_apps_path_prefix (path_prefix)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_app_grants (
    user_id BIGINT UNSIGNED NOT NULL,
    app_id BIGINT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- NULL 表示不过期。到期后与没有授权一样拒绝。
    expires_at DATETIME NULL DEFAULT NULL,
    PRIMARY KEY (user_id, app_id),
    CONSTRAINT fk_grants_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_grants_app FOREIGN KEY (app_id) REFERENCES apps (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_id BIGINT UNSIGNED NULL,
    target_user_id BIGINT UNSIGNED NULL,
    app_id BIGINT UNSIGNED NULL,
    action VARCHAR(64) NOT NULL,
    detail VARCHAR(512) NULL,
    ip VARCHAR(45) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_events_created (created_at),
    KEY idx_events_actor (actor_id),
    KEY idx_events_app (app_id),
    KEY idx_events_action_created (action, created_at),
    KEY idx_events_actor_app_action (actor_id, app_id, action, created_at),
    CONSTRAINT fk_events_actor FOREIGN KEY (actor_id) REFERENCES users (id),
    CONSTRAINT fk_events_target FOREIGN KEY (target_user_id) REFERENCES users (id),
    CONSTRAINT fk_events_app FOREIGN KEY (app_id) REFERENCES apps (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    app_id BIGINT UNSIGNED NULL,
    category VARCHAR(24) NOT NULL DEFAULT 'feedback',
    content VARCHAR(2000) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_notes_user (user_id, id),
    KEY idx_notes_app (app_id),
    KEY idx_notes_category (category),
    CONSTRAINT chk_notes_category CHECK (category IN ('feedback', 'bug', 'feature', 'intent')),
    CONSTRAINT fk_notes_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_notes_app FOREIGN KEY (app_id) REFERENCES apps (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS app_usage (
    user_id BIGINT UNSIGNED NOT NULL,
    app_id BIGINT UNSIGNED NOT NULL,
    first_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    -- 鉴权次数，不是访问次数。看人来过几次用 visits：隔 30 分钟再来算新的一次。
    allow_hits BIGINT UNSIGNED NOT NULL DEFAULT 1,
    visits INT UNSIGNED NOT NULL DEFAULT 1,
    -- 按北京时间算有几天来过。
    active_days INT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY (user_id, app_id),
    KEY idx_usage_app (app_id, last_seen),
    CONSTRAINT fk_usage_user FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT fk_usage_app FOREIGN KEY (app_id) REFERENCES apps (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
