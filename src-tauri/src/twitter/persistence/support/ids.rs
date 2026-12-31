//! X post ids are 64-bit snowflakes that exceed JSON's safe integer range, so
//! they travel as strings everywhere and are compared numerically here.

use std::cmp::Ordering;

pub fn cmp_id(a: &str, b: &str) -> Ordering {
    let a = a.trim().trim_start_matches('0');
    let b = b.trim().trim_start_matches('0');
    a.len().cmp(&b.len()).then_with(|| a.cmp(b))
}

pub fn id_lt(a: &str, b: &str) -> bool {
    cmp_id(a, b) == Ordering::Less
}

pub fn id_gt(a: &str, b: &str) -> bool {
    cmp_id(a, b) == Ordering::Greater
}

pub fn max_id<'a>(ids: impl IntoIterator<Item = &'a str>) -> Option<String> {
    let mut best: Option<&str> = None;
    for id in ids {
        if id.trim().is_empty() {
            continue;
        }
        best = match best {
            None => Some(id),
            Some(cur) => Some(if id_gt(id, cur) { id } else { cur }),
        };
    }
    best.map(|s| s.to_string())
}

pub fn min_id<'a>(ids: impl IntoIterator<Item = &'a str>) -> Option<String> {
    let mut best: Option<&str> = None;
    for id in ids {
        if id.trim().is_empty() {
            continue;
        }
        best = match best {
            None => Some(id),
            Some(cur) => Some(if id_lt(id, cur) { id } else { cur }),
        };
    }
    best.map(|s| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_by_magnitude_not_lexically() {
        assert!(id_lt("999", "1000"));
        assert!(id_gt("1800000000000000000", "999999999999999999"));
        assert_eq!(cmp_id("0042", "42"), Ordering::Equal);
    }

    #[test]
    fn min_max_skip_blanks() {
        let ids = ["1700000000000000001", "", "1700000000000000009", "1699999999999999999"];
        assert_eq!(max_id(ids).as_deref(), Some("1700000000000000009"));
        assert_eq!(min_id(ids).as_deref(), Some("1699999999999999999"));
        assert_eq!(max_id([""; 0]), None);
    }
}
