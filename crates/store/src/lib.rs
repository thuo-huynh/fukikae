//! Learner data in one SQLite file. All reads and writes go through [`Store`].
use std::path::Path;

use chrono::{DateTime, Utc};
use fukikae_core::language::Lang;
use fukikae_core::subtitle::Cue;
use rusqlite::{params, Connection, OptionalExtension};

mod words;
pub use words::{ExampleView, ReviewItem, SaveWord, SavedWordView};


#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error(transparent)]
    Sql(#[from] rusqlite::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error("not found")]
    NotFound,
    #[error("file: {0}")]
    Io(String),
}
pub type Result<T> = std::result::Result<T, StoreError>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SourceKind {
    LocalVideo,
    Youtube,
    Pdf,
    Text,
}

impl SourceKind {
    pub(crate) fn parse(s: &str) -> SourceKind {
        match s {
            "youtube" => SourceKind::Youtube,
            "pdf" => SourceKind::Pdf,
            "text" => SourceKind::Text,
            _ => SourceKind::LocalVideo,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            SourceKind::LocalVideo => "local_video",
            SourceKind::Youtube => "youtube",
            SourceKind::Pdf => "pdf",
            SourceKind::Text => "text",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrackOrigin {
    Embedded,
    File,
    Youtube,
    Whisper,
    Machine,
}

impl TrackOrigin {
    fn parse(s: &str) -> Option<TrackOrigin> {
        Some(match s {
            "embedded" => TrackOrigin::Embedded,
            "file" => TrackOrigin::File,
            "youtube" => TrackOrigin::Youtube,
            "whisper" => TrackOrigin::Whisper,
            "machine" => TrackOrigin::Machine,
            _ => return None,
        })
    }

    fn as_str(self) -> &'static str {
        match self {
            TrackOrigin::Embedded => "embedded",
            TrackOrigin::File => "file",
            TrackOrigin::Youtube => "youtube",
            TrackOrigin::Whisper => "whisper",
            TrackOrigin::Machine => "machine",
        }
    }
}

pub struct NewSource {
    pub kind: SourceKind,
    pub title: String,
    pub origin_uri: String,
    pub media_path: Option<String>,
    pub duration_ms: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ViText {
    pub text: String,
    /// Machine translation the learner has not corrected.
    pub machine: bool,
}

/// A Line found by its text. No `start_ms` in a document.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LineHit {
    pub line_id: i64,
    pub source_id: i64,
    pub ja: String,
    pub vi: Option<ViText>,
    pub start_ms: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StudyLine {
    pub id: i64,
    /// Times with the Source's offset applied. Documents have none.
    pub start_ms: i64,
    pub end_ms: i64,
    pub ja: String,
    pub vi: Option<ViText>,
    /// Page of a PDF Line, counted from 1.
    pub page: Option<u32>,
}

/// One Line of a document Source (PDF or pasted text).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DocLine {
    pub text: String,
    pub page: Option<u32>,
}

/// One row of the Library.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LibraryItem {
    pub id: i64,
    pub kind: SourceKind,
    pub title: String,
    pub duration_ms: Option<u64>,
    /// Lines in the studied (newest) Japanese Track.
    pub line_count: usize,
    /// Saved words with an Example from this Source.
    pub saved_count: usize,
    /// Position of the last studied Line in the studied Track.
    pub progress_idx: Option<usize>,
    pub last_studied_at: Option<DateTime<Utc>>,
    pub ja_origin: Option<TrackOrigin>,
    pub vi_origin: Option<TrackOrigin>,
    /// The learner's file, or the YouTube id.
    pub origin_uri: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SourceInfo {
    pub id: i64,
    pub kind: SourceKind,
    pub title: String,
    pub origin_uri: String,
    pub media_path: Option<String>,
    pub duration_ms: Option<u64>,
    pub offset_ms: i64,
    pub progress_line_id: Option<i64>,
}

/// Where to play one Line: the Source's media and the Line's times with the offset applied.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LineClip {
    pub source_id: i64,
    pub media_path: Option<String>,
    pub start_ms: i64,
    pub end_ms: i64,
}

/// Schema versions, applied in order. Never edit a shipped entry; append a new one.
const MIGRATIONS: &[&str] = &[r#"
CREATE TABLE source(
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  origin_uri TEXT NOT NULL,
  media_path TEXT,
  duration_ms INTEGER,
  offset_ms INTEGER NOT NULL DEFAULT 0,
  progress_line_id INTEGER,
  created_at TEXT NOT NULL,
  last_studied_at TEXT
);
CREATE TABLE track(
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  lang TEXT NOT NULL,
  origin TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready'
);
CREATE TABLE line(
  id INTEGER PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES track(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  start_ms INTEGER,
  end_ms INTEGER,
  text TEXT NOT NULL
);
CREATE INDEX line_track ON line(track_id, idx);
CREATE TABLE line_pair(
  ja_line_id INTEGER PRIMARY KEY REFERENCES line(id) ON DELETE CASCADE,
  vi_line_id INTEGER NOT NULL REFERENCES line(id) ON DELETE CASCADE
);
CREATE TABLE learner_translation(
  ja_line_id INTEGER PRIMARY KEY REFERENCES line(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE reading_correction(
  ja_line_id INTEGER NOT NULL REFERENCES line(id) ON DELETE CASCADE,
  word_idx INTEGER NOT NULL,
  reading TEXT NOT NULL,
  PRIMARY KEY(ja_line_id, word_idx)
);
CREATE TABLE saved_word(
  id INTEGER PRIMARY KEY,
  lemma TEXT NOT NULL,
  reading TEXT NOT NULL,
  meaning_vi TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(lemma, reading)
);
CREATE TABLE example(
  id INTEGER PRIMARY KEY,
  saved_word_id INTEGER NOT NULL REFERENCES saved_word(id) ON DELETE CASCADE,
  ja_line_id INTEGER NOT NULL REFERENCES line(id) ON DELETE CASCADE,
  at_ms INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE(saved_word_id, ja_line_id)
);
CREATE TABLE card(
  saved_word_id INTEGER PRIMARY KEY REFERENCES saved_word(id) ON DELETE CASCADE,
  state TEXT NOT NULL,
  due_at TEXT NOT NULL,
  last_review_at TEXT
);
CREATE INDEX card_due ON card(due_at);
CREATE TABLE review_log(
  id INTEGER PRIMARY KEY,
  saved_word_id INTEGER NOT NULL,
  grade TEXT NOT NULL,
  reviewed_at TEXT NOT NULL
);
CREATE TABLE recording(
  id INTEGER PRIMARY KEY,
  ja_line_id INTEGER NOT NULL REFERENCES line(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE model(
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  version TEXT NOT NULL,
  path TEXT,
  bytes INTEGER,
  sha256 TEXT,
  status TEXT NOT NULL
);
CREATE TABLE setting(key TEXT PRIMARY KEY, value TEXT NOT NULL);
"#, r#"
ALTER TABLE line ADD COLUMN page INTEGER;
"#];

/// A text column without copying it.
fn text<'a>(row: &'a rusqlite::Row, column: usize) -> rusqlite::Result<&'a str> {
    let v = row.get_ref(column)?;
    v.as_str().map_err(|e| rusqlite::Error::FromSqlConversionFailure(column, v.data_type(), Box::new(e)))
}

pub struct Store {
    conn: Connection,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")?;
        let version = conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(version) {
            let tx = conn.unchecked_transaction()?;
            tx.execute_batch(sql)?;
            tx.execute_batch(&format!("PRAGMA user_version = {}", i + 1))?;
            tx.commit()?;
        }
        Ok(Store { conn })
    }

    /// Writes a consistent copy of the whole database to `path`, replacing any file there only
    /// once the copy is complete. Refuses the live database file itself.
    pub fn backup_to(&self, path: &Path) -> Result<()> {
        let io = |e: std::io::Error| StoreError::Io(e.to_string());
        let canon = |p: &Path| std::fs::canonicalize(p).ok();
        if let Some(live) = self.conn.path().filter(|p| !p.is_empty())
            && canon(Path::new(live)).is_some()
            && canon(Path::new(live)) == canon(path)
        {
            return Err(StoreError::Io("không thể ghi bản sao lưu đè lên chính dữ liệu đang dùng".into()));
        }
        let tmp = path.with_extension("sqlite.part");
        let _ = std::fs::remove_file(&tmp);
        if let Err(e) = self.conn.execute("VACUUM INTO ?1", [tmp.to_string_lossy()]) {
            let _ = std::fs::remove_file(&tmp);
            return Err(e.into());
        }
        std::fs::rename(&tmp, path).map_err(io)?;
        Ok(())
    }

    pub fn schema_version(&self) -> Result<usize> {
        Ok(self.conn.query_row("PRAGMA user_version", [], |r| r.get::<_, i64>(0))? as usize)
    }

    // ---------- sources and lines ----------

    pub fn add_source(&self, s: &NewSource) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO source(kind, title, origin_uri, media_path, duration_ms, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![s.kind.as_str(), s.title, s.origin_uri, s.media_path, s.duration_ms.map(|d| d as i64), Utc::now()],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// The Source of this kind added from this origin (a YouTube video id, a file path), if any.
    pub fn find_source(&self, kind: SourceKind, origin_uri: &str) -> Result<Option<i64>> {
        Ok(self
            .conn
            .query_row("SELECT id FROM source WHERE kind = ?1 AND origin_uri = ?2 ORDER BY id LIMIT 1", params![kind.as_str(), origin_uri], |r| r.get(0))
            .optional()?)
    }

    /// The newest Track of a Source in a language, with its Lines as Cues.
    /// Machine translation Tracks are paired Line by Line, so they are never "the" Vietnamese Track.
    pub fn newest_track(&self, source_id: i64, lang: Lang) -> Result<Option<(i64, Vec<Cue>)>> {
        let lang = match lang {
            Lang::Ja => "ja",
            Lang::Vi => "vi",
        };
        let Some(track): Option<i64> = self
            .conn
            .query_row(
                "SELECT max(id) FROM track WHERE source_id = ?1 AND lang = ?2 AND origin != 'machine'",
                params![source_id, lang],
                |r| r.get(0),
            )?
        else {
            return Ok(None);
        };
        let mut q = self.conn.prepare("SELECT coalesce(start_ms, 0), coalesce(end_ms, 0), text FROM line WHERE track_id = ?1 ORDER BY idx")?;
        let cues = q
            .query_map([track], |r| Ok(Cue { start_ms: r.get::<_, i64>(0)? as u64, end_ms: r.get::<_, i64>(1)? as u64, text: r.get(2)? }))?
            .collect::<rusqlite::Result<_>>()?;
        Ok(Some((track, cues)))
    }

    /// Removes a Source with its Tracks, Lines and Examples. Saved words and their Cards stay.
    pub fn delete_source(&self, source_id: i64) -> Result<()> {
        self.conn.execute("DELETE FROM source WHERE id = ?1", [source_id])?;
        Ok(())
    }

    pub fn add_track(&self, source_id: i64, lang: Lang, origin: TrackOrigin, cues: &[Cue]) -> Result<i64> {
        let tx = self.conn.unchecked_transaction()?;
        let lang = match lang {
            Lang::Ja => "ja",
            Lang::Vi => "vi",
        };
        tx.execute("INSERT INTO track(source_id, lang, origin) VALUES (?1, ?2, ?3)", params![source_id, lang, origin.as_str()])?;
        let track = tx.last_insert_rowid();
        {
            let mut ins = tx.prepare("INSERT INTO line(track_id, idx, start_ms, end_ms, text) VALUES (?1, ?2, ?3, ?4, ?5)")?;
            for (i, c) in cues.iter().enumerate() {
                ins.execute(params![track, i as i64, c.start_ms as i64, c.end_ms as i64, c.text])?;
            }
        }
        tx.commit()?;
        Ok(track)
    }

    /// Removes a Track that has no Lines; returns whether it did.
    pub fn delete_track_if_empty(&self, track_id: i64) -> Result<bool> {
        let n = self.conn.execute("DELETE FROM track WHERE id = ?1 AND NOT EXISTS (SELECT 1 FROM line WHERE track_id = ?1)", [track_id])?;
        Ok(n > 0)
    }

    /// Adds one Line at the end of a Track (Whisper hands Lines over one by one).
    pub fn append_line(&self, track_id: i64, cue: &Cue) -> Result<i64> {
        self.conn.execute(
            "INSERT INTO line(track_id, idx, start_ms, end_ms, text)
             VALUES (?1, (SELECT count(*) FROM line WHERE track_id = ?1), ?2, ?3, ?4)",
            params![track_id, cue.start_ms as i64, cue.end_ms as i64, cue.text],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    /// Japanese Lines of the studied Track with no Vietnamese at all (no paired Line,
    /// no Learner translation), in order.
    pub fn untranslated(&self, source_id: i64) -> Result<Vec<(i64, String)>> {
        let mut q = self.conn.prepare(
            "SELECT l.id, l.text FROM line l
             WHERE l.track_id = (SELECT max(id) FROM track WHERE source_id = ?1 AND lang = 'ja')
               AND NOT EXISTS (SELECT 1 FROM line_pair p WHERE p.ja_line_id = l.id)
               AND NOT EXISTS (SELECT 1 FROM learner_translation lt WHERE lt.ja_line_id = l.id)
             ORDER BY l.idx",
        )?;
        let rows = q.query_map([source_id], |r| Ok((r.get(0)?, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Stores a Machine translation for a Japanese Line in its Source's machine Track.
    /// A Line already paired with a file or YouTube Line keeps that pairing.
    pub fn add_machine_translation(&self, ja_line_id: i64, text: &str) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        let paired: Option<(i64, String)> = tx
            .query_row(
                "SELECT v.id, t.origin FROM line_pair p JOIN line v ON v.id = p.vi_line_id JOIN track t ON t.id = v.track_id
                 WHERE p.ja_line_id = ?1",
                [ja_line_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        match paired {
            Some((vi, origin)) if origin == "machine" => {
                tx.execute("UPDATE line SET text = ?2 WHERE id = ?1", params![vi, text])?;
            }
            Some(_) => {}
            None => {
                let source: i64 = tx.query_row(
                    "SELECT t.source_id FROM line l JOIN track t ON t.id = l.track_id WHERE l.id = ?1",
                    [ja_line_id],
                    |r| r.get(0),
                )?;
                let existing: Option<i64> = tx.query_row(
                    "SELECT max(id) FROM track WHERE source_id = ?1 AND lang = 'vi' AND origin = 'machine'",
                    [source],
                    |r| r.get(0),
                )?;
                let track = match existing {
                    Some(t) => t,
                    None => {
                        tx.execute("INSERT INTO track(source_id, lang, origin) VALUES (?1, 'vi', 'machine')", [source])?;
                        tx.last_insert_rowid()
                    }
                };
                tx.execute(
                    "INSERT INTO line(track_id, idx, start_ms, end_ms, text, page)
                     SELECT ?1, (SELECT count(*) FROM line WHERE track_id = ?1), start_ms, end_ms, ?3, page FROM line WHERE id = ?2",
                    params![track, ja_line_id, text],
                )?;
                let vi = tx.last_insert_rowid();
                tx.execute("INSERT INTO line_pair(ja_line_id, vi_line_id) VALUES (?1, ?2)", params![ja_line_id, vi])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Lines of a PDF or pasted text, in reading order. They have no times.
    pub fn add_document_track(&self, source_id: i64, lines: &[DocLine]) -> Result<i64> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("INSERT INTO track(source_id, lang, origin) VALUES (?1, 'ja', ?2)", params![source_id, TrackOrigin::File.as_str()])?;
        let track = tx.last_insert_rowid();
        {
            let mut ins = tx.prepare("INSERT INTO line(track_id, idx, text, page) VALUES (?1, ?2, ?3, ?4)")?;
            for (i, l) in lines.iter().enumerate() {
                ins.execute(params![track, i as i64, l.text, l.page])?;
            }
        }
        tx.commit()?;
        Ok(track)
    }

    /// `pairs[i]` is the index of the Vietnamese cue paired to Japanese cue `i`.
    /// Replaces any earlier pairing of the Japanese Track.
    pub fn pair_tracks(&self, ja_track: i64, vi_track: i64, pairs: &[Option<usize>]) -> Result<()> {
        let tx = self.conn.unchecked_transaction()?;
        // Machine translation pairs stay: a file pair replaces one only where the file covers that Line.
        tx.execute(
            "DELETE FROM line_pair WHERE ja_line_id IN (SELECT id FROM line WHERE track_id = ?1)
               AND vi_line_id NOT IN (SELECT l.id FROM line l JOIN track t ON t.id = l.track_id WHERE t.origin = 'machine')",
            [ja_track],
        )?;
        {
            let mut ins = tx.prepare(
                "INSERT OR REPLACE INTO line_pair(ja_line_id, vi_line_id)
                 SELECT j.id, v.id FROM line j, line v
                 WHERE j.track_id = ?1 AND j.idx = ?3 AND v.track_id = ?2 AND v.idx = ?4",
            )?;
            for (i, p) in pairs.iter().enumerate() {
                if let Some(v) = p {
                    ins.execute(params![ja_track, vi_track, i as i64, *v as i64])?;
                }
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Japanese Lines of a Source in order, each with its Vietnamese text.
    /// Only the newest Japanese Track is studied; older ones stay for switching back.
    pub fn study_lines(&self, source_id: i64) -> Result<Vec<StudyLine>> {
        let mut q = self.conn.prepare(
            "SELECT l.id, l.start_ms + s.offset_ms, l.end_ms + s.offset_ms, l.text,
                    lt.text, v.text, vt.origin, l.page
             FROM line l
             JOIN track t ON t.id = l.track_id AND t.lang = 'ja'
             JOIN source s ON s.id = t.source_id
             LEFT JOIN learner_translation lt ON lt.ja_line_id = l.id
             LEFT JOIN line_pair p ON p.ja_line_id = l.id
             LEFT JOIN line v ON v.id = p.vi_line_id
             LEFT JOIN track vt ON vt.id = v.track_id
             WHERE s.id = ?1
               AND t.id = (SELECT max(id) FROM track WHERE source_id = ?1 AND lang = 'ja')
             ORDER BY l.idx",
        )?;
        let rows = q.query_map([source_id], |r| {
            let learner: Option<String> = r.get(4)?;
            let paired: Option<String> = r.get(5)?;
            let origin: Option<String> = r.get(6)?;
            let vi = match (learner, paired) {
                (Some(text), _) => Some(ViText { text, machine: false }),
                (None, Some(text)) => Some(ViText { text, machine: origin.as_deref() == Some("machine") }),
                (None, None) => None,
            };
            Ok(StudyLine {
                id: r.get(0)?,
                start_ms: r.get::<_, Option<i64>>(1)?.unwrap_or(0),
                end_ms: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                ja: r.get(3)?,
                vi,
                page: r.get(7)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// The first `limit` Lines that `wanted` accepts, by their Japanese and their Vietnamese text.
    /// Looks through the Track being studied of every Source, in the order of the library.
    pub fn find_lines(&self, limit: usize, mut wanted: impl FnMut(&str, &str) -> bool) -> Result<Vec<LineHit>> {
        let mut sources = self.conn.prepare(
            "SELECT s.id, max(t.id), s.offset_ms FROM source s JOIN track t ON t.source_id = s.id AND t.lang = 'ja'
             GROUP BY s.id ORDER BY s.last_studied_at IS NULL, s.last_studied_at DESC, s.id DESC",
        )?;
        let sources: Vec<(i64, i64, i64)> = sources.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut lines = self.conn.prepare(
            "SELECT l.id, l.text, coalesce(lt.text, v.text, ''), l.start_ms + ?2,
                    lt.text IS NULL AND (SELECT origin FROM track WHERE id = v.track_id) = 'machine'
             FROM line l
             LEFT JOIN learner_translation lt ON lt.ja_line_id = l.id
             LEFT JOIN line_pair p ON p.ja_line_id = l.id
             LEFT JOIN line v ON v.id = p.vi_line_id
             WHERE l.track_id = ?1 ORDER BY l.idx",
        )?;
        let mut hits = Vec::new();
        for (source_id, track, offset) in sources {
            let mut rows = lines.query([track, offset])?;
            while let Some(r) = rows.next()? {
                let (ja, vi) = (text(r, 1)?, text(r, 2)?);
                if !wanted(ja, vi) {
                    continue;
                }
                let machine = r.get::<_, Option<bool>>(4)?.unwrap_or(false);
                hits.push(LineHit { line_id: r.get(0)?, source_id, ja: ja.into(), vi: (!vi.is_empty()).then(|| ViText { text: vi.into(), machine }), start_ms: r.get(3)? });
                if hits.len() == limit {
                    return Ok(hits);
                }
            }
        }
        Ok(hits)
    }

    /// Every Source, most recently studied first, then newest added.
    pub fn library(&self) -> Result<Vec<LibraryItem>> {
        let mut q = self.conn.prepare(
            "WITH ja AS (SELECT source_id, max(id) AS id FROM track WHERE lang = 'ja' GROUP BY source_id),
                  vi AS (SELECT source_id, max(id) AS id FROM track WHERE lang = 'vi' GROUP BY source_id)
             SELECT s.id, s.kind, s.title, s.duration_ms, s.last_studied_at,
                    (SELECT count(*) FROM line WHERE track_id = ja.id),
                    (SELECT count(DISTINCT e.saved_word_id) FROM example e JOIN line l ON l.id = e.ja_line_id
                       JOIN track t ON t.id = l.track_id WHERE t.source_id = s.id),
                    (SELECT idx FROM line WHERE id = s.progress_line_id AND track_id = ja.id),
                    (SELECT origin FROM track WHERE id = ja.id),
                    (SELECT origin FROM track WHERE id = vi.id),
                    s.origin_uri
             FROM source s LEFT JOIN ja ON ja.source_id = s.id LEFT JOIN vi ON vi.source_id = s.id
             ORDER BY s.last_studied_at IS NULL, s.last_studied_at DESC, s.id DESC",
        )?;
        let rows = q.query_map([], |r| {
            Ok(LibraryItem {
                id: r.get(0)?,
                kind: SourceKind::parse(&r.get::<_, String>(1)?),
                title: r.get(2)?,
                duration_ms: r.get::<_, Option<i64>>(3)?.map(|d| d as u64),
                last_studied_at: r.get(4)?,
                line_count: r.get::<_, i64>(5)? as usize,
                saved_count: r.get::<_, i64>(6)? as usize,
                progress_idx: r.get::<_, Option<i64>>(7)?.map(|i| i as usize),
                ja_origin: r.get::<_, Option<String>>(8)?.as_deref().and_then(TrackOrigin::parse),
                vi_origin: r.get::<_, Option<String>>(9)?.as_deref().and_then(TrackOrigin::parse),
                origin_uri: r.get(10)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn source(&self, source_id: i64) -> Result<SourceInfo> {
        self.conn
            .query_row(
                "SELECT id, kind, title, origin_uri, media_path, duration_ms, offset_ms, progress_line_id FROM source WHERE id = ?1",
                [source_id],
                |r| {
                    Ok(SourceInfo {
                        id: r.get(0)?,
                        kind: SourceKind::parse(&r.get::<_, String>(1)?),
                        title: r.get(2)?,
                        origin_uri: r.get(3)?,
                        media_path: r.get(4)?,
                        duration_ms: r.get::<_, Option<i64>>(5)?.map(|d| d as u64),
                        offset_ms: r.get(6)?,
                        progress_line_id: r.get(7)?,
                    })
                },
            )
            .optional()?
            .ok_or(StoreError::NotFound)
    }

    /// Points a Source at another copy of its media (a converted video).
    pub fn set_media_path(&self, source_id: i64, path: &str) -> Result<()> {
        match self.conn.execute("UPDATE source SET media_path = ?2 WHERE id = ?1", params![source_id, path])? {
            0 => Err(StoreError::NotFound),
            _ => Ok(()),
        }
    }

    /// True when a Source plays this file.
    pub fn media_in_use(&self, path: &str) -> Result<bool> {
        Ok(self.conn.query_row("SELECT EXISTS(SELECT 1 FROM source WHERE media_path = ?1)", [path], |r| r.get(0))?)
    }

    /// Remembers where the learner is in a Source.
    pub fn set_progress(&self, source_id: i64, line_id: i64, at: DateTime<Utc>) -> Result<()> {
        self.conn.execute(
            "UPDATE source SET progress_line_id = ?2, last_studied_at = ?3 WHERE id = ?1",
            params![source_id, line_id, at],
        )?;
        Ok(())
    }

    /// Adds a Recording of a Line and returns the paths of older ones beyond the newest `keep`,
    /// which are removed from the database (the caller deletes the files).
    pub fn add_recording(&self, line_id: i64, path: &str, keep: usize) -> Result<(i64, Vec<String>)> {
        let tx = self.conn.unchecked_transaction()?;
        tx.execute("INSERT INTO recording(ja_line_id, path, created_at) VALUES (?1, ?2, ?3)", params![line_id, path, Utc::now()])?;
        let id = tx.last_insert_rowid();
        let old: Vec<(i64, String)> = {
            let mut q = tx.prepare("SELECT id, path FROM recording WHERE ja_line_id = ?1 ORDER BY id DESC LIMIT -1 OFFSET ?2")?;
            q.query_map(params![line_id, keep as i64], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
        };
        for (old_id, _) in &old {
            tx.execute("DELETE FROM recording WHERE id = ?1", [old_id])?;
        }
        tx.commit()?;
        Ok((id, old.into_iter().map(|(_, p)| p).collect()))
    }

    /// Recordings of a Line, newest first: (id, path).
    pub fn recordings(&self, line_id: i64) -> Result<Vec<(i64, String)>> {
        let mut q = self.conn.prepare("SELECT id, path FROM recording WHERE ja_line_id = ?1 ORDER BY id DESC")?;
        Ok(q.query_map([line_id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?)
    }

    /// Paths of every Recording of a Source's Lines.
    pub fn source_recordings(&self, source_id: i64) -> Result<Vec<String>> {
        let mut q = self.conn.prepare(
            "SELECT r.path FROM recording r JOIN line l ON l.id = r.ja_line_id JOIN track t ON t.id = l.track_id WHERE t.source_id = ?1",
        )?;
        Ok(q.query_map([source_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?)
    }

    pub fn line_text(&self, line_id: i64) -> Result<String> {
        self.conn.query_row("SELECT text FROM line WHERE id = ?1", [line_id], |r| r.get(0)).optional()?.ok_or(StoreError::NotFound)
    }

    pub fn line_clip(&self, line_id: i64) -> Result<LineClip> {
        self.conn
            .query_row(
                "SELECT s.id, s.media_path, l.start_ms + s.offset_ms, l.end_ms + s.offset_ms
                 FROM line l JOIN track t ON t.id = l.track_id JOIN source s ON s.id = t.source_id WHERE l.id = ?1",
                [line_id],
                |r| {
                    Ok(LineClip {
                        source_id: r.get(0)?,
                        media_path: r.get(1)?,
                        start_ms: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                        end_ms: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                    })
                },
            )
            .optional()?
            .ok_or(StoreError::NotFound)
    }

    /// Stores the learner's Vietnamese for a Line. Empty text removes it, so the paired Line shows again.
    pub fn set_learner_translation(&self, ja_line_id: i64, text: &str) -> Result<()> {
        if text.trim().is_empty() {
            self.conn.execute("DELETE FROM learner_translation WHERE ja_line_id = ?1", [ja_line_id])?;
            return Ok(());
        }
        self.conn.execute(
            "INSERT INTO learner_translation(ja_line_id, text, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(ja_line_id) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at",
            params![ja_line_id, text, Utc::now()],
        )?;
        Ok(())
    }

    pub fn set_offset(&self, source_id: i64, offset_ms: i64) -> Result<()> {
        self.conn.execute("UPDATE source SET offset_ms = ?2 WHERE id = ?1", params![source_id, offset_ms])?;
        Ok(())
    }

    pub fn set_reading_correction(&self, ja_line_id: i64, word_idx: usize, reading: &str) -> Result<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO reading_correction(ja_line_id, word_idx, reading) VALUES (?1, ?2, ?3)",
            params![ja_line_id, word_idx as i64, reading],
        )?;
        Ok(())
    }

    /// Word index to corrected reading for one Line.
    pub fn reading_corrections(&self, ja_line_id: i64) -> Result<Vec<(usize, String)>> {
        let mut q = self.conn.prepare("SELECT word_idx, reading FROM reading_correction WHERE ja_line_id = ?1 ORDER BY word_idx")?;
        let rows = q.query_map([ja_line_id], |r| Ok((r.get::<_, i64>(0)? as usize, r.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    // ---------- settings ----------

    pub fn setting(&self, key: &str) -> Result<Option<String>> {
        Ok(self.conn.query_row("SELECT value FROM setting WHERE key = ?1", [key], |r| r.get(0)).optional()?)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        self.conn.execute("INSERT OR REPLACE INTO setting(key, value) VALUES (?1, ?2)", params![key, value])?;
        Ok(())
    }
}
