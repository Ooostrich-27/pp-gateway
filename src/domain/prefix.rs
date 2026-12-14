//! 试用路径只有一层，段名只允许字母、数字、下划线和连字符，且互不包含。
//!
//! `/notes/` 覆盖 `/notes` 和 `/notes/api`，不覆盖 `/notes-b/`。
//! 冲突检测：按去掉尾斜杠后的前缀排序，只比较相邻两项。

const RESERVED: &[&str] = &[
    "api",
    "admin",
    "login",
    "logout",
    "register",
    "internal",
    "_pp",
    "workspace",
    "health",
    "ready",
    "gateway",
];

/// `/app-a/` 是一层。段名只允许 `[A-Za-z0-9_-]`。`/app-a/users/` 属于原型自己。
pub fn one_segment_prefix(prefix: &str) -> bool {
    single_segment(prefix).is_some_and(prefix_segment_token)
}

fn single_segment(prefix: &str) -> Option<&str> {
    let segment = prefix.strip_prefix('/')?.strip_suffix('/')?;
    if segment.is_empty() || segment.contains('/') {
        None
    } else {
        Some(segment)
    }
}

fn prefix_segment_token(segment: &str) -> bool {
    !segment.is_empty()
        && segment
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

pub fn reserved_segment(segment: &str) -> bool {
    RESERVED.contains(&segment)
}

pub fn normalize_prefix(raw: &str) -> Result<String, String> {
    let value = raw.trim();
    if !value.starts_with('/')
        || value.starts_with("//")
        || value == "/"
        || value.contains("..")
        || value.contains('\\')
        || value.contains('?')
        || value.contains('#')
    {
        return Err("path_prefix 必须是以 / 开头的路径，例如 /notes/".to_string());
    }
    let with_slash = if value.ends_with('/') {
        value.to_string()
    } else {
        format!("{value}/")
    };
    let Some(segment) = single_segment(&with_slash) else {
        return Err("path_prefix 只能是一层路径，例如 /notes/".to_string());
    };
    if !prefix_segment_token(segment) {
        return Err("path_prefix 只能包含字母、数字、下划线和连字符".to_string());
    }
    if reserved_segment(segment) {
        return Err(format!("/{segment}/ 是网关自己的路径，不能登记成原型"));
    }
    if with_slash.chars().count() > 128 {
        return Err("path_prefix 最长 128 个字符".to_string());
    }
    Ok(with_slash)
}

/// `/app-a` 覆盖 `/app-a` 和 `/app-a/...`，不覆盖 `/app-ab`。
pub fn prefix_covers(prefix: &str, path: &str) -> bool {
    let boundary = prefix.trim_end_matches('/');
    if boundary.is_empty() {
        return false;
    }
    path == boundary
        || path
            .strip_prefix(boundary)
            .is_some_and(|rest| rest.starts_with('/'))
}

/// 一条前缀落在另一条里面时为真。`/app-a/` 和 `/app-ab/` 不冲突。
pub fn prefixes_conflict(left: &str, right: &str) -> bool {
    let left = left.trim_end_matches('/');
    let right = right.trim_end_matches('/');
    if left.is_empty() || right.is_empty() {
        return true;
    }
    if left == right {
        return true;
    }
    let (shorter, longer) = if left.len() <= right.len() {
        (left, right)
    } else {
        (right, left)
    };
    longer.starts_with(shorter) && longer[shorter.len()..].starts_with('/')
}

/// 排序后扫相邻。相同前缀或一层包含都会被抓到。
pub fn first_conflicting_pair(prefixes: &[String]) -> Option<(String, String)> {
    let mut ordered: Vec<&str> = prefixes.iter().map(String::as_str).collect();
    ordered.sort_by(|left, right| left.trim_end_matches('/').cmp(right.trim_end_matches('/')));
    for window in ordered.windows(2) {
        if prefixes_conflict(window[0], window[1]) {
            return Some((window[0].to_string(), window[1].to_string()));
        }
    }
    None
}

/// 接受 Nginx 已经规范化的路径。仍含 `.`、`..`、反斜杠、连续斜杠时拒绝。
pub fn request_path(original: &str) -> Option<&str> {
    let path = original.split(['?', '#']).next().unwrap_or(original);
    if path.is_empty() || !path.starts_with('/') || path.contains('\\') || path.contains("//") {
        return None;
    }
    let encoded = path.to_ascii_lowercase();
    if encoded.contains("%2e")
        || encoded.contains("%2f")
        || encoded.contains("%5c")
        || encoded.contains("%00")
    {
        return None;
    }
    if path
        .split('/')
        .any(|segment| segment == "." || segment == "..")
    {
        return None;
    }
    Some(path)
}

pub fn is_safe_path(original: &str) -> bool {
    request_path(original).is_some()
}

pub fn same_prefix(registered: &str, header: &str) -> bool {
    registered.trim_end_matches('/') == header.trim_end_matches('/')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefix_cases() {
        let cases = [
            ("/notes/", true),
            ("/notes", true),
            ("/app-a/", true),
            ("/a1/", true),
            ("/App_A/", true),
            ("/a_b-c/", true),
            ("/", false),
            ("//notes/", false),
            ("/notes/api/", false),
            ("/api/", false),
            ("/login", false),
            ("/register/", false),
            ("/admin/", false),
            ("/internal/", false),
            ("/health/", false),
            ("/ready/", false),
            ("..", false),
            ("/notes/../x/", false),
            ("/notes?", false),
            ("notes/", false),
            ("/notes\\x/", false),
            ("/a$b/", false),
            ("/a\"/", false),
            ("/a#b/", false),
            ("/a;b/", false),
            ("/a{b/", false),
            ("/a}b/", false),
            ("/a%b/", false),
            ("/a b/", false),
            ("/a.b/", false),
            ("/a+b/", false),
            ("/a@b/", false),
            ("/a~b/", false),
            ("/笔记/", false),
            ("/a\nb/", false),
        ];
        for (raw, ok) in cases {
            assert_eq!(normalize_prefix(raw).is_ok(), ok, "{raw}");
        }
    }

    #[test]
    fn segment_allowlist_rejects_nginx_metacharacters() {
        let cases = [
            ("/notes/", true),
            ("/App_1-a/", true),
            ("/a$b/", false),
            ("/a\"/", false),
            ("/a#b/", false),
            ("/a;b/", false),
            ("/a{b}/", false),
            ("/a}b/", false),
            ("/a%2e/", false),
            ("//notes/", false),
            ("/notes", false),
            ("/notes/api/", false),
            ("/a b/", false),
        ];
        for (prefix, ok) in cases {
            assert_eq!(one_segment_prefix(prefix), ok, "{prefix}");
        }
    }

    #[test]
    fn conflict_pairs() {
        let cases = [
            ("/app-a/", "/app-ab/", false),
            ("/app-a/", "/app-a/", true),
            ("/app-a/", "/app-a/secret/", true),
            ("/", "/app-a/", true),
            ("/notes/", "/notes/x/", true),
            ("/zeta/", "/notes/", false),
        ];
        for (left, right, expect) in cases {
            assert_eq!(prefixes_conflict(left, right), expect, "{left} vs {right}");
        }
    }

    #[test]
    fn adjacent_scan_finds_nesting() {
        let prefixes = vec![
            "/zeta/".to_string(),
            "/notes/".to_string(),
            "/notes/hidden/".to_string(),
        ];
        let pair = first_conflicting_pair(&prefixes).expect("nested");
        assert!(pair.0.contains("notes"));
        assert!(pair.1.contains("notes"));
        assert!(
            first_conflicting_pair(&["/app-a/".into(), "/app-ab/".into(), "/board/".into()])
                .is_none()
        );
    }

    #[test]
    fn match_and_reject_before_cover() {
        assert!(prefix_covers("/app-a/", "/app-a"));
        assert!(prefix_covers("/app-a/", "/app-a/index"));
        assert!(!prefix_covers("/app-a/", "/app-ab"));
        let reject = [
            "/app-a/../app-b/secret",
            "/app-a/%2e%2e/app-b",
            "/app-a/%2fsecret",
            "/app-a//x",
            "/app-a/./x",
            "app-a",
        ];
        for item in reject {
            assert!(request_path(item).is_none(), "should reject {item}");
        }
        assert_eq!(request_path("/notes/api?x=1"), Some("/notes/api"));
    }
}
