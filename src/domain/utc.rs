//! 授权到期用 UTC 墙上时间，不跟会话时区走。
//! `user_app_grants.expires_at` 是 DATETIME。写入和读出都是 `YYYY-MM-DD HH:MM:SS`。

const DAY_SECS: i64 = 86_400;

pub fn grant_expiry_utc(expires_at: Option<i64>) -> Result<Option<String>, String> {
    let Some(unix) = expires_at else {
        return Ok(None);
    };
    unix_to_utc_datetime(unix)
        .map(Some)
        .ok_or_else(|| "到期时间不合法".to_string())
}

fn unix_to_utc_datetime(unix: i64) -> Option<String> {
    if unix < 0 {
        return None;
    }
    let days = unix.div_euclid(DAY_SECS);
    let secs = unix.rem_euclid(DAY_SECS);
    let (year, month, day) = civil_from_days(days)?;
    if !(2000..=9999).contains(&year) {
        return None;
    }
    let hour = secs / 3600;
    let minute = (secs % 3600) / 60;
    let second = secs % 60;
    Some(format!(
        "{year:04}-{month:02}-{day:02} {hour:02}:{minute:02}:{second:02}"
    ))
}

/// 读不到合法的 UTC 时刻就返回 `None`。调用方应拒绝，不能当成不过期。
pub fn utc_datetime_to_unix(text: &str) -> Option<i64> {
    let bytes = text.as_bytes();
    if bytes.len() != 19
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || bytes[10] != b' '
        || bytes[13] != b':'
        || bytes[16] != b':'
    {
        return None;
    }
    let year = parse_digits(&bytes[0..4])?;
    let month = parse_digits(&bytes[5..7])?;
    let day = parse_digits(&bytes[8..10])?;
    let hour = parse_digits(&bytes[11..13])?;
    let minute = parse_digits(&bytes[14..16])?;
    let second = parse_digits(&bytes[17..19])?;
    let dim = i32::try_from(days_in_month(year, month)?).ok()?;
    if !(2000..=9999).contains(&year)
        || !(1..=12).contains(&month)
        || hour > 23
        || minute > 59
        || second > 59
        || day < 1
        || day > dim
    {
        return None;
    }
    let days = days_from_civil(year, u32::try_from(month).ok()?, u32::try_from(day).ok()?)?;
    days.checked_mul(DAY_SECS)?
        .checked_add(i64::from(hour) * 3600)?
        .checked_add(i64::from(minute) * 60)?
        .checked_add(i64::from(second))
}

fn parse_digits(bytes: &[u8]) -> Option<i32> {
    let mut value = 0i32;
    for byte in bytes {
        if !byte.is_ascii_digit() {
            return None;
        }
        value = value.checked_mul(10)?.checked_add(i32::from(byte - b'0'))?;
    }
    Some(value)
}

fn is_leap(year: i32) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

fn days_in_month(year: i32, month: i32) -> Option<u32> {
    Some(match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap(year) => 29,
        2 => 28,
        _ => return None,
    })
}

fn days_from_civil(year: i32, month: u32, day: u32) -> Option<i64> {
    let y = i64::from(year) - i64::from(u32::from(month <= 2));
    let era = y.div_euclid(400);
    let yoe = u64::try_from(y - era * 400).ok()?;
    let mp = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + u64::from(doy);
    Some(era * 146097 + i64::try_from(doe).ok()? - 719468)
}

fn civil_from_days(days: i64) -> Option<(i32, u32, u32)> {
    let z = days.checked_add(719468)?;
    let era = z.div_euclid(146097);
    let doe = u64::try_from(z - era * 146097).ok()?;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = i64::try_from(yoe).ok()? + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if month <= 2 { y + 1 } else { y };
    Some((
        i32::try_from(year).ok()?,
        u32::try_from(month).ok()?,
        u32::try_from(day).ok()?,
    ))
}

#[cfg(test)]
mod tests {
    use super::{grant_expiry_utc, unix_to_utc_datetime, utc_datetime_to_unix};

    #[test]
    fn unix_epoch_and_year_bounds() {
        assert_eq!(
            utc_datetime_to_unix("2000-01-01 00:00:00").unwrap(),
            946_684_800
        );
        assert_eq!(
            unix_to_utc_datetime(946_684_800).unwrap(),
            "2000-01-01 00:00:00"
        );
        assert_eq!(
            grant_expiry_utc(Some(946_684_800)).unwrap().as_deref(),
            Some("2000-01-01 00:00:00")
        );
        assert!(grant_expiry_utc(None).unwrap().is_none());
        assert!(grant_expiry_utc(Some(946_684_799)).is_err());
        assert!(utc_datetime_to_unix("1970-01-01 00:00:00").is_none());
        assert!(utc_datetime_to_unix("2026-02-29 00:00:00").is_none());
        assert!(utc_datetime_to_unix("2024-02-29 00:00:00").is_some());
        assert!(utc_datetime_to_unix("2024-02-30 00:00:00").is_none());
        assert!(utc_datetime_to_unix("9999-12-31 23:59:59").is_some());
        assert!(utc_datetime_to_unix("9999-12-31 23:59:60").is_none());
    }

    #[test]
    fn roundtrip_covers_a_leap_span() {
        let mut unix = 1_704_067_200; // 2024-01-01 00:00:00 UTC
        for _ in 0..400 {
            let text = unix_to_utc_datetime(unix).unwrap();
            assert_eq!(utc_datetime_to_unix(&text).unwrap(), unix);
            unix += 86_400;
        }
        let stamp = 1_704_070_861; // 2024-01-01 01:01:01 UTC
        let text = unix_to_utc_datetime(stamp).unwrap();
        assert_eq!(text, "2024-01-01 01:01:01");
        assert_eq!(utc_datetime_to_unix(&text).unwrap(), stamp);
    }
}
