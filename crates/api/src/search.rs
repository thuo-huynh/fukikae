//! Finding anything the learner has: Sources by name, Lines by either language, Saved words by
//! word, reading or meaning.
use serde::Serialize;

use fukikae_core::search::Query;

use crate::{Api, KindDto, Result, ViDto};

#[derive(Debug, Clone, Default, Serialize)]
pub struct FoundDto {
    pub sources: Vec<FoundSourceDto>,
    pub lines: Vec<FoundLineDto>,
    pub words: Vec<FoundWordDto>,
}

#[derive(Debug, Clone, Serialize)]
pub struct FoundSourceDto {
    pub id: i64,
    pub title: String,
    pub kind: KindDto,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundLineDto {
    pub id: i64,
    pub source_id: i64,
    pub source_title: String,
    pub ja: String,
    pub vi: Option<ViDto>,
    pub start_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundWordDto {
    pub id: i64,
    pub lemma: String,
    pub reading: String,
    pub meaning_vi: String,
}

/// The `limit` best of `all`, keeping their order among equals.
fn best<T>(all: impl IntoIterator<Item = T>, limit: usize, mut rank: impl FnMut(&T) -> Option<u8>) -> Vec<T> {
    let mut fit: Vec<(u8, T)> = all.into_iter().filter_map(|x| rank(&x).map(|r| (r, x))).collect();
    fit.sort_by_key(|(r, _)| *r);
    fit.into_iter().take(limit).map(|(_, x)| x).collect()
}

impl Api {
    /// At most `limit` of each kind.
    pub fn search(&self, typed: &str, limit: usize) -> Result<FoundDto> {
        let Some(mut q) = Query::new(typed) else { return Ok(FoundDto::default()) };
        let library = self.store.library()?;
        let lines = self
            .store
            .find_lines(limit, |ja, vi| q.matches(ja) || q.matches(vi))?
            .into_iter()
            .map(|l| FoundLineDto {
                id: l.line_id,
                source_id: l.source_id,
                source_title: library.iter().find(|s| s.id == l.source_id).map(|s| s.title.clone()).unwrap_or_default(),
                ja: l.ja,
                vi: l.vi.map(|v| ViDto { text: v.text, machine: v.machine }),
                start_ms: l.start_ms,
            })
            .collect();
        let words = best(self.store.saved_words()?, limit, |w| [&w.lemma, &w.reading, &w.meaning_vi].into_iter().filter_map(|t| q.rank(t)).min())
            .into_iter()
            .map(|w| FoundWordDto { id: w.id, lemma: w.lemma, reading: w.reading, meaning_vi: w.meaning_vi })
            .collect();
        let sources = best(library, limit, |s| q.rank(&s.title)).into_iter().map(|s| FoundSourceDto { id: s.id, title: s.title, kind: s.kind.into() }).collect();
        Ok(FoundDto { sources, lines, words })
    }
}
