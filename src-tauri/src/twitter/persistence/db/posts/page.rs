use super::{upsert_media, upsert_post, MediaRecord, PostRecord};
use rusqlite::{Result, Transaction};

#[derive(Default)]
pub struct PageWrites {
    pub posts_new: i64,
    pub posts_updated: i64,
    pub media_new: i64,
}

/// The caller commits these writes together with any associated sync state.
pub fn upsert_page(tx: &Transaction<'_>, rows: &[(PostRecord, Vec<MediaRecord>)]) -> Result<PageWrites> {
    let mut writes = PageWrites::default();
    for (post, media) in rows {
        if upsert_post(tx, post)? {
            writes.posts_new += 1;
        } else {
            writes.posts_updated += 1;
        }
        for item in media {
            if upsert_media(tx, item)? {
                writes.media_new += 1;
            }
        }
    }
    Ok(writes)
}
