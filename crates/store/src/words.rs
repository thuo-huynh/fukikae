//! Saved words, Examples, Cards and reviews.
use std::collections::HashMap;

use chrono::{DateTime, Duration, Utc};
use fukikae_core::review::{pick_due, CardState, Grade, Scheduler};
use rusqlite::{params, Row};

use crate::{Result, SourceKind, Store, StoreError, ViText};

/// What the learner saves from a Lookup. The lemma may have been corrected by the learner.
pub struct SaveWord {
    pub lemma: String,
    pub reading: String,
    pub meaning_vi: String,
    pub line_id: i64,
    pub at_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExampleView {
    pub line_id: i64,
    pub ja: String,
    pub at_ms: Option<i64>,
    pub source_id: i64,
    pub source_title: String,
    pub source_kind: SourceKind,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SavedWordView {
    pub id: i64,
    pub lemma: String,
    pub reading: String,
    pub meaning_vi: String,
    pub due_at: DateTime<Utc>,
    /// Most recent first.
    pub examples: Vec<ExampleView>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReviewItem {
    pub saved_word_id: i64,
    pub lemma: String,
    pub reading: String,
    pub meaning_vi: String,
    /// The most recent Example, if its Source still exists.
    pub example: Option<ExampleView>,
}

const EXAMPLE_COLS: &str = "e.saved_word_id, l.id, l.text, e.at_ms, s.id, s.title, s.kind
     FROM example e JOIN line l ON l.id = e.ja_line_id
     JOIN track t ON t.id = l.track_id JOIN source s ON s.id = t.source_id";

fn example(r: &Row) -> rusqlite::Result<(i64, ExampleView)> {
    Ok((r.get(0)?, ExampleView { line_id: r.get(1)?, ja: r.get(2)?, at_ms: r.get(3)?, source_id: r.get(4)?, source_title: r.get(5)?, source_kind: SourceKind::parse(&r.get::<_, String>(6)?) }))
}

impl Store {
    /// Upserts the Saved word by (lemma, reading), adds the Example, and creates its Card once.
    pub fn save_word(&self, w: &SaveWord, now: DateTime<Utc>) -> Result<i64> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute(
            "INSERT INTO saved_word(lemma, reading, meaning_vi, created_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(lemma, reading) DO UPDATE SET
               meaning_vi = CASE WHEN excluded.meaning_vi = '' THEN saved_word.meaning_vi ELSE excluded.meaning_vi END",
            params![w.lemma, w.reading, w.meaning_vi, now],
        )?;
        let id: i64 = tx.query_row("SELECT id FROM saved_word WHERE lemma = ?1 AND reading = ?2", params![w.lemma, w.reading], |r| r.get(0))?;
        tx.execute(
            "INSERT INTO example(saved_word_id, ja_line_id, at_ms, created_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(saved_word_id, ja_line_id) DO UPDATE SET created_at = excluded.created_at",
            params![id, w.line_id, w.at_ms.map(|m| m as i64), now],
        )?;
        let state = CardState::new(now);
        tx.execute(
            "INSERT OR IGNORE INTO card(saved_word_id, state, due_at) VALUES (?1, ?2, ?3)",
            params![id, serde_json::to_string(&state)?, state.due],
        )?;
        tx.commit()?;
        Ok(id)
    }

    pub fn saved_words(&self) -> Result<Vec<SavedWordView>> {
        let mut q = self.conn.prepare("SELECT id, lemma, reading, meaning_vi, due_at FROM saved_word JOIN card ON card.saved_word_id = id ORDER BY created_at DESC, id DESC")?;
        let mut words: Vec<SavedWordView> = q
            .query_map([], |r| Ok(SavedWordView { id: r.get(0)?, lemma: r.get(1)?, reading: r.get(2)?, meaning_vi: r.get(3)?, due_at: r.get(4)?, examples: vec![] }))?
            .collect::<rusqlite::Result<_>>()?;
        let at: HashMap<i64, usize> = words.iter().enumerate().map(|(i, w)| (w.id, i)).collect();
        let mut q = self.conn.prepare(&format!("SELECT {EXAMPLE_COLS} ORDER BY e.created_at DESC, e.id DESC"))?;
        for row in q.query_map([], example)? {
            let (word_id, ex) = row?;
            if let Some(&i) = at.get(&word_id) {
                words[i].examples.push(ex);
            }
        }
        Ok(words)
    }

    /// The Vietnamese a Line shows: the learner's own, else its pair.
    pub fn vietnamese(&self, line_id: i64) -> Result<Option<ViText>> {
        let mut q = self.conn.prepare(
            "SELECT coalesce(lt.text, v.text), lt.text IS NULL AND t.origin = 'machine' FROM line l
             LEFT JOIN learner_translation lt ON lt.ja_line_id = l.id
             LEFT JOIN line_pair p ON p.ja_line_id = l.id
             LEFT JOIN line v ON v.id = p.vi_line_id LEFT JOIN track t ON t.id = v.track_id
             WHERE l.id = ?1",
        )?;
        let row = q.query_map([line_id], |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<bool>>(1)?)))?.next().transpose()?;
        Ok(row.and_then(|(text, machine)| text.map(|text| ViText { text, machine: machine.unwrap_or(false) })))
    }

    pub fn set_meaning(&self, saved_word_id: i64, meaning_vi: &str) -> Result<()> {
        self.conn.execute("UPDATE saved_word SET meaning_vi = ?2 WHERE id = ?1", params![saved_word_id, meaning_vi])?;
        Ok(())
    }

    /// Removes the Saved word with its Examples and Card. Review history stays.
    pub fn unsave(&self, saved_word_id: i64) -> Result<()> {
        self.conn.execute("DELETE FROM saved_word WHERE id = ?1", [saved_word_id])?;
        Ok(())
    }

    /// Cards to review now, oldest due first, within what is left of the daily cap.
    pub fn due_cards(&self, now: DateTime<Utc>, daily_cap: usize) -> Result<Vec<ReviewItem>> {
        let mut q = self.conn.prepare("SELECT saved_word_id, due_at FROM card WHERE due_at <= ?1")?;
        let cards: Vec<(i64, DateTime<Utc>)> = q.query_map([now], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let ids = pick_due(&cards, now, self.reviews_in_last_day(now)?, daily_cap);
        ids.into_iter().map(|id| self.review_item(id)).collect()
    }

    fn review_item(&self, id: i64) -> Result<ReviewItem> {
        let (lemma, reading, meaning_vi) = self.conn.query_row(
            "SELECT lemma, reading, meaning_vi FROM saved_word WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        let mut q = self.conn.prepare(&format!("SELECT {EXAMPLE_COLS} WHERE e.saved_word_id = ?1 ORDER BY e.created_at DESC, e.id DESC LIMIT 1"))?;
        let example = q.query_map([id], example)?.next().transpose()?.map(|(_, e)| e);
        Ok(ReviewItem { saved_word_id: id, lemma, reading, meaning_vi, example })
    }

    fn card_state(&self, saved_word_id: i64) -> Result<CardState> {
        let raw: String = self
            .conn
            .query_row("SELECT state FROM card WHERE saved_word_id = ?1", [saved_word_id], |r| r.get(0))
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => StoreError::NotFound,
                e => e.into(),
            })?;
        Ok(serde_json::from_str(&raw)?)
    }

    /// When the Card would next be due for each grade, Again to Easy.
    pub fn grade_preview(&self, saved_word_id: i64, now: DateTime<Utc>) -> Result<[DateTime<Utc>; 4]> {
        let state = self.card_state(saved_word_id)?;
        let s = Scheduler::new();
        Ok([Grade::Again, Grade::Hard, Grade::Good, Grade::Easy].map(|g| s.grade(&state, g, now).due))
    }

    pub fn record_review(&self, saved_word_id: i64, grade: Grade, now: DateTime<Utc>) -> Result<()> {
        let state = self.card_state(saved_word_id)?;
        let tx = self.conn.unchecked_transaction()?;
        let next = Scheduler::new().grade(&state, grade, now);
        tx.execute(
            "UPDATE card SET state = ?2, due_at = ?3, last_review_at = ?4 WHERE saved_word_id = ?1",
            params![saved_word_id, serde_json::to_string(&next)?, next.due, now],
        )?;
        tx.execute(
            "INSERT INTO review_log(saved_word_id, grade, reviewed_at) VALUES (?1, ?2, ?3)",
            params![saved_word_id, format!("{grade:?}"), now],
        )?;
        tx.commit()?;
        Ok(())
    }

    /// Reviews done in the 24 hours before `now`; feeds the daily cap.
    pub fn reviews_in_last_day(&self, now: DateTime<Utc>) -> Result<usize> {
        let n: i64 = self.conn.query_row(
            "SELECT count(*) FROM review_log WHERE reviewed_at > ?1 AND reviewed_at <= ?2",
            params![now - Duration::days(1), now],
            |r| r.get(0),
        )?;
        Ok(n as usize)
    }
}
