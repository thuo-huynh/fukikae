//! Offline dictionary: JMdict glosses and Hán Việt readings in one SQLite file.
//!
//! The app downloads jmdict-simplified's JSON (ADR 0015), [`build`] turns it into one SQLite
//! file, and [`Dictionary::open`] opens that read-only.
use std::collections::HashMap;
use std::fs::File;
use std::io::BufReader;
use std::path::Path;

use rusqlite::{params, Connection, OpenFlags};
use serde::{Deserialize, Serialize};

#[derive(Debug, thiserror::Error)]
pub enum DictError {
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
}
pub type Result<T> = std::result::Result<T, DictError>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sense {
    /// Human-readable part-of-speech labels.
    pub pos: Vec<String>,
    pub glosses: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entry {
    /// First kanji form, or the reading for kana-only words.
    pub headword: String,
    pub reading: String,
    pub common: bool,
    pub senses: Vec<Sense>,
}

pub struct Dictionary {
    conn: Connection,
}

impl Dictionary {
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        Ok(Dictionary { conn })
    }

    /// Entries whose written form (kanji or kana) is `lemma` and that can be read as `reading`.
    /// Senses restricted to other kanji forms are left out.
    pub fn lookup(&self, lemma: &str, reading: &str) -> Result<Vec<Entry>> {
        let mut q = self.conn.prepare(
            "SELECT DISTINCT e.json FROM form f JOIN entry e ON e.id = f.entry_id
             WHERE f.text = ?1 AND EXISTS (SELECT 1 FROM form r WHERE r.entry_id = e.id AND r.norm = ?2 AND r.kana = 1)
             ORDER BY e.common DESC, e.id",
        )?;
        let raw: Vec<String> = q.query_map(params![lemma, hiragana(reading)], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        let mut out = Vec::new();
        for json in raw {
            let stored: StoredEntry = serde_json::from_str(&json)?;
            let kana = stored.kana_forms.iter().find(|k| hiragana(k) == hiragana(reading)).cloned().unwrap_or_else(|| reading.to_string());
            let senses: Vec<Sense> = stored
                .senses
                .into_iter()
                .filter(|s| applies(&s.kanji, lemma, &stored.kanji_forms) && applies(&s.kana, &kana, &[]))
                .map(|s| Sense { pos: s.pos, glosses: s.glosses })
                .collect();
            if !senses.is_empty() {
                out.push(Entry { headword: stored.headword, reading: kana, common: stored.common, senses });
            }
        }
        Ok(out)
    }

    /// Hán Việt readings, in capitals, for each kanji in `text` that has any.
    pub fn han_viet(&self, text: &str) -> Result<Vec<(char, Vec<String>)>> {
        let mut q = self.conn.prepare("SELECT readings FROM hanviet WHERE ch = ?1")?;
        let mut out = Vec::new();
        for c in text.chars() {
            let found: Option<String> = q.query_map([c.to_string()], |r| r.get(0))?.next().transpose()?;
            if let Some(r) = found {
                out.push((c, r.split(' ').map(str::to_string).collect()));
            }
        }
        Ok(out)
    }
}

/// A sense applies to a form when its restriction list is `*` or names the form.
/// A kana lemma (no kanji in it) passes any kanji restriction.
fn applies(restriction: &[String], form: &str, kanji_forms: &[String]) -> bool {
    restriction.iter().any(|r| r == "*" || r == form) || (!kanji_forms.is_empty() && !kanji_forms.iter().any(|k| k == form))
}

#[derive(Serialize, Deserialize)]
struct StoredEntry {
    headword: String,
    common: bool,
    kanji_forms: Vec<String>,
    kana_forms: Vec<String>,
    senses: Vec<StoredSense>,
}

#[derive(Serialize, Deserialize)]
struct StoredSense {
    pos: Vec<String>,
    kanji: Vec<String>,
    kana: Vec<String>,
    glosses: Vec<String>,
}

// ---------- build ----------

#[derive(Deserialize)]
struct JmFile {
    tags: HashMap<String, String>,
    words: Vec<JmWord>,
}

#[derive(Deserialize)]
struct JmWord {
    id: String,
    kanji: Vec<JmForm>,
    kana: Vec<JmForm>,
    sense: Vec<JmSense>,
}

#[derive(Deserialize)]
struct JmForm {
    common: bool,
    text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct JmSense {
    part_of_speech: Vec<String>,
    applies_to_kanji: Vec<String>,
    applies_to_kana: Vec<String>,
    gloss: Vec<JmGloss>,
}

#[derive(Deserialize)]
struct JmGloss {
    lang: String,
    text: String,
}

/// Kanji and their Hán Việt readings, one pair a line: Unihan's kVietnamese (scripts/hanviet.py).
const HAN_VIET: &str = include_str!("../data/hanviet.tsv");

/// Builds `out` from jmdict-simplified JSON (English). `out` appears only once it is complete.
pub fn build(jmdict: &Path, out: &Path) -> Result<()> {
    let part = out.with_extension("part");
    match std::fs::remove_file(&part) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
        _ => {}
    }
    fill(jmdict, &part)?;
    Ok(std::fs::rename(&part, out)?)
}

fn fill(jmdict: &Path, out: &Path) -> Result<()> {
    let jm: JmFile = serde_json::from_reader(BufReader::new(File::open(jmdict)?))?;
    let mut conn = Connection::open(out)?;
    conn.execute_batch(
        "PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;
         CREATE TABLE entry(id INTEGER PRIMARY KEY, common INTEGER NOT NULL, json TEXT NOT NULL);
         CREATE TABLE form(text TEXT NOT NULL, norm TEXT NOT NULL, entry_id INTEGER NOT NULL, kana INTEGER NOT NULL);
         CREATE TABLE hanviet(ch TEXT PRIMARY KEY, readings TEXT NOT NULL);",
    )?;
    let tx = conn.transaction()?;
    {
        let mut ins_entry = tx.prepare("INSERT INTO entry(id, common, json) VALUES (?1, ?2, ?3)")?;
        let mut ins_form = tx.prepare("INSERT INTO form(text, norm, entry_id, kana) VALUES (?1, ?2, ?3, ?4)")?;
        for w in &jm.words {
            let id: i64 = w.id.parse().unwrap_or_default();
            let common = w.kanji.iter().chain(&w.kana).any(|f| f.common);
            let kanji_forms: Vec<String> = w.kanji.iter().map(|f| f.text.clone()).collect();
            let kana_forms: Vec<String> = w.kana.iter().map(|f| f.text.clone()).collect();
            let stored = StoredEntry {
                kana_forms,
                headword: w.kanji.first().or(w.kana.first()).map(|f| f.text.clone()).unwrap_or_default(),
                common,
                kanji_forms,
                senses: w
                    .sense
                    .iter()
                    .map(|s| StoredSense {
                        pos: s.part_of_speech.iter().map(|p| jm.tags.get(p).cloned().unwrap_or_else(|| p.clone())).collect(),
                        kanji: s.applies_to_kanji.clone(),
                        kana: s.applies_to_kana.clone(),
                        glosses: s.gloss.iter().filter(|g| g.lang == "eng").map(|g| g.text.clone()).collect(),
                    })
                    .collect(),
            };
            ins_entry.execute(params![id, common, serde_json::to_string(&stored)?])?;
            for f in &w.kanji {
                ins_form.execute(params![f.text, f.text, id, false])?;
            }
            for f in &w.kana {
                ins_form.execute(params![f.text, hiragana(&f.text), id, true])?;
            }
        }
        let mut ins_hv = tx.prepare("INSERT OR REPLACE INTO hanviet(ch, readings) VALUES (?1, ?2)")?;
        for (ch, readings) in HAN_VIET.lines().filter_map(|l| l.split_once('\t')) {
            ins_hv.execute(params![ch, readings])?;
        }
    }
    tx.commit()?;
    conn.execute_batch("CREATE INDEX form_text ON form(text); CREATE INDEX form_norm ON form(norm); ANALYZE;")?;
    Ok(())
}

/// Katakana to hiragana, so readings compare the same whichever script JMdict used.
fn hiragana(s: &str) -> String {
    s.chars()
        .map(|c| match c as u32 {
            0x30A1..=0x30F6 => char::from_u32(c as u32 - 0x60).unwrap_or(c),
            _ => c,
        })
        .collect()
}
