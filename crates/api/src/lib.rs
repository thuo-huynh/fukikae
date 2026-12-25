//! Everything the app window can ask for. The Tauri shell is a thin layer over [`Api`];
//! this crate has no window and is tested directly.
use std::path::{Path, PathBuf};

use chrono::{DateTime, Utc};
use fukikae_core::analyze::{self, Analyzer};
use fukikae_dict::Dictionary;
use fukikae_core::language::Lang;
use fukikae_core::sentence::{sentences, Said};
use fukikae_store::{DocLine, NewSource, SaveWord, SourceKind, Store, StoreError, StudyLine, TrackOrigin};
use serde::{Deserialize, Serialize};
use wana_kana::ConvertJapanese;

pub mod import;
pub mod models;
pub mod parts;
mod covers;
mod reminder;
mod search;
mod settings;
mod themes;
mod dto;

pub use dto::*;
pub use search::*;
pub use fukikae_core::review::Grade;
pub use fukikae_youtube::ytdlp::YtDlp;

#[derive(Debug, thiserror::Error)]
pub enum ApiError {
    #[error("Chưa chọn file video. Chọn một file .mp4, .mkv, .webm hoặc .mov.")]
    NoVideo,
    #[error("Chỉ mở được một video mỗi lần.")]
    TooManyVideos,
    #[error("Không thấy chữ tiếng Nhật trong đoạn văn bản này.")]
    NoJapaneseText,
    #[error("PDF chữ dọc chưa hỗ trợ. Bản này chỉ đọc được PDF chữ ngang.")]
    PdfVertical,
    #[error("PDF này không có lớp chữ (có thể là ảnh scan), nên không tách được câu.")]
    PdfNoText,
    #[error("Không mở được PDF: {0}")]
    Pdf(String),
    #[error("Không mở được bộ đọc PDF: {0}")]
    PdfLibrary(String),
    #[error("Chưa tải xong {0} nên chưa dùng được. App đang tải ngầm, xong là dùng được ngay.")]
    PartMissing(&'static str),
    #[error("Bài đọc PDF hay văn bản không thêm phụ đề được. Mở một video hoặc link YouTube để thêm phụ đề.")]
    SubtitlesOnDocument,
    #[error("Link này không phải video YouTube. Dán link dạng youtube.com/watch?v=… hoặc youtu.be/…")]
    InvalidYoutubeLink,
    #[error("Không tải được thông tin video YouTube. Kiểm tra mạng rồi thử lại. ({0})")]
    YoutubeNetwork(String),
    #[error("Không thấy phụ đề tiếng Nhật hoặc tiếng Việt trong file đã chọn.")]
    NoSubtitles,
    #[error("Không đọc được file {path}: {reason}")]
    File { path: String, reason: String },
    #[error("Lỗi xử lý video: {0}")]
    Media(String),
    #[error("Không tìm thấy mục này. Có thể nó đã bị xoá.")]
    NotFound,
    #[error("Lỗi dữ liệu: {0}")]
    Store(String),
    #[error("Lỗi từ điển: {0}")]
    Dict(String),
    #[error("Không tải được bộ tách từ: {0}")]
    Analyzer(String),
    #[error("Cài đặt không hợp lệ: {0}")]
    Setting(String),
    /// A sentence for the learner, already in Vietnamese.
    #[error("{0}")]
    Busy(String),
    #[error("Chỉ tạo phụ đề được cho video.")]
    CaptionsNeedVideo,
    #[error("Đã dừng.")]
    Cancelled,
    #[error("YouTube không cho lấy âm thanh của video này ({0}). Bạn vẫn dùng file phụ đề được.")]
    YoutubeAudio(String),
    #[error("YouTube đang tạm giới hạn mạng của bạn nên chưa lấy được phụ đề và âm thanh. Chờ một lúc rồi dán lại link, hoặc chọn file phụ đề.")]
    YoutubeLimited,
    #[error("Chưa tải {0}. Vào Cài đặt, mục Từ điển và mô hình, để tải về.")]
    ModelMissing(String),
    #[error("Windows không cho phép {0}. Lựa chọn của bạn vẫn được lưu.")]
    Windows(String),
    #[error("Không nhập được theme: {0}.")]
    ThemeFile(String),
    #[error("Đã tạm dừng tải.")]
    ModelPaused,
    #[error("Tải mô hình bị ngắt: {0}. Bấm Tải tiếp để tải nốt phần còn lại.")]
    ModelNetwork(String),
    #[error("File {0} tải về bị hỏng nên đã bị xoá. Bấm Tải tiếp để tải lại.")]
    ModelCorrupt(String),
    #[error("Không ghi được mô hình ra ổ đĩa: {0}. Kiểm tra dung lượng trống.")]
    ModelDisk(String),
}

impl From<StoreError> for ApiError {
    fn from(e: StoreError) -> Self {
        match e {
            StoreError::NotFound => ApiError::NotFound,
            e => ApiError::Store(e.to_string()),
        }
    }
}

impl From<fukikae_dict::DictError> for ApiError {
    fn from(e: fukikae_dict::DictError) -> Self {
        ApiError::Dict(e.to_string())
    }
}

impl Serialize for ApiError {
    fn serialize<S: serde::Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub use covers::CoverJob;

pub type Result<T> = std::result::Result<T, ApiError>;

pub struct Api {
    data_dir: std::path::PathBuf,
    store: Store,
    dict: Option<Dictionary>,
    /// Splits Lines into Words; `None` until UniDic is downloaded.
    analyzer: Option<Analyzer>,
    covers: std::path::PathBuf,
}

impl Api {
    /// Opens (or creates) `fukikae.sqlite` in `data_dir`. The dictionaries come later: without them
    /// Lookups return no entries and Lines have no Words.
    pub fn open(data_dir: &Path) -> Result<Api> {
        std::fs::create_dir_all(data_dir).map_err(|e| ApiError::File { path: data_dir.display().to_string(), reason: e.to_string() })?;
        let store = Store::open(&data_dir.join("fukikae.sqlite"))?;
        Ok(Api { data_dir: data_dir.to_path_buf(), store, dict: None, analyzer: None, covers: std::env::temp_dir().join("fukikae-covers") })
    }

    pub fn load_dictionary(&mut self, file: &Path) -> Result<()> {
        self.dict = Some(Dictionary::open(file)?);
        Ok(())
    }

    /// `unidic` is lindera's UniDic folder.
    pub fn load_words(&mut self, unidic: &Path) -> Result<()> {
        self.analyzer = Some(Analyzer::open(unidic).map_err(ApiError::Analyzer)?);
        Ok(())
    }

    pub fn has_dictionary(&self) -> bool {
        self.dict.is_some()
    }

    pub fn has_words(&self) -> bool {
        self.analyzer.is_some()
    }

    // ---------- sources ----------

    pub fn add_import(&self, p: import::Prepared) -> Result<i64> {
        import::store(&self.store, p)
    }

    /// Pasted text as a `text` Source. An empty title takes the first Line.
    pub fn add_text(&self, title: &str, text: &str) -> Result<i64> {
        let lines = fukikae_core::document::split_lines(text);
        if lines.is_empty() || fukikae_core::language::detect(&lines.join("")) != Some(Lang::Ja) {
            return Err(ApiError::NoJapaneseText);
        }
        let title = match title.trim() {
            "" => short_title(&lines[0]),
            t => t.to_string(),
        };
        let doc: Vec<_> = lines.into_iter().map(|text| DocLine { text, page: None }).collect();
        self.add_document(SourceKind::Text, title, String::new(), None, &doc)
    }

    /// A PDF with a text layer as a `pdf` Source, one Line per sentence, titled by its file name.
    pub fn add_pdf(&self, pdf: &fukikae_doc::Pdf, path: &Path) -> Result<i64> {
        use fukikae_doc::PdfError;
        let lines = pdf.lines(path).map_err(|e| match e {
            PdfError::Vertical => ApiError::PdfVertical,
            PdfError::NoText => ApiError::PdfNoText,
            PdfError::Library(e) => ApiError::PdfLibrary(e),
            e => ApiError::Pdf(e.to_string()),
        })?;
        if fukikae_core::language::detect(&lines.iter().map(|l| l.text.as_str()).collect::<String>()) != Some(Lang::Ja) {
            return Err(ApiError::NoJapaneseText);
        }
        let title = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
        let shown = path.display().to_string();
        let doc: Vec<_> = lines.into_iter().map(|l| DocLine { text: l.text, page: Some(l.page) }).collect();
        self.add_document(SourceKind::Pdf, title, shown.clone(), Some(shown), &doc)
    }

    /// A YouTube video as a Source, with the captions fetched by the app (none is fine: the
    /// learner can drop a subtitle file later). A video already in the Library is reused, and
    /// gets these captions if it still has no Japanese Lines.
    pub fn add_youtube(&self, video_id: &str, c: fukikae_youtube::Captions) -> Result<i64> {
        let tracks = youtube_tracks(c.ja.map(|(_, cues)| cues), c.vi);
        if let Some(id) = self.find_youtube(video_id)? {
            if !self.has_japanese(id)? {
                self.add_tracks_and_pair(id, tracks)?;
            }
            return Ok(id);
        }
        let id = self.store.add_source(&NewSource {
            kind: SourceKind::Youtube,
            title: if c.title.trim().is_empty() { format!("YouTube {video_id}") } else { c.title.trim().to_string() },
            origin_uri: video_id.to_string(),
            media_path: Some(video_id.to_string()),
            duration_ms: c.duration_ms,
        })?;
        if let Err(e) = self.add_tracks_and_pair(id, tracks) {
            let _ = self.store.delete_source(id);
            return Err(e);
        }
        Ok(id)
    }

    /// The Source already made from this YouTube video, if any.
    pub fn find_youtube(&self, video_id: &str) -> Result<Option<i64>> {
        Ok(self.store.find_source(SourceKind::Youtube, video_id)?)
    }

    /// True when the Source has Japanese Lines to study.
    pub fn has_japanese(&self, source_id: i64) -> Result<bool> {
        Ok(self.store.newest_track(source_id, Lang::Ja)?.is_some_and(|(_, cues)| !cues.is_empty()))
    }

    /// Adds Japanese or Vietnamese subtitle files to a video Source; the newest Tracks are studied and paired.
    pub fn attach_subtitles(&self, source_id: i64, files: &[std::path::PathBuf]) -> Result<()> {
        if matches!(self.store.source(source_id)?.kind, SourceKind::Pdf | SourceKind::Text) {
            return Err(ApiError::SubtitlesOnDocument);
        }
        let tracks = import::subtitle_tracks(files)?;
        if tracks.is_empty() {
            return Err(ApiError::NoSubtitles);
        }
        self.add_tracks_and_pair(source_id, tracks)
    }

    fn add_tracks_and_pair(&self, source_id: i64, tracks: Vec<import::PreparedTrack>) -> Result<()> {
        for t in &tracks {
            self.store.add_track(source_id, t.lang, t.origin, &t.cues)?;
        }
        if let (Some((j, jc)), Some((v, vc))) = (self.store.newest_track(source_id, Lang::Ja)?, self.store.newest_track(source_id, Lang::Vi)?) {
            self.store.pair_tracks(j, v, &fukikae_core::align::pair_by_overlap(&jc, &vc))?;
        }
        Ok(())
    }

    /// Starts a Track of captions made from speech. Lines are added with [`Api::add_caption`]
    /// as they finish, and are studied from the first one.
    pub fn begin_captions(&self, source_id: i64) -> Result<CaptionJob> {
        let media = self.caption_media(source_id)?;
        let track_id = self.store.add_track(source_id, Lang::Ja, TrackOrigin::Whisper, &[])?;
        Ok(CaptionJob { track_id, media })
    }

    /// What captions are made from: a local file, or a YouTube video's audio stream.
    pub fn caption_media(&self, source_id: i64) -> Result<CaptionMedia> {
        let src = self.store.source(source_id)?;
        match (src.kind, src.media_path) {
            (SourceKind::LocalVideo, Some(path)) => Ok(CaptionMedia::File(path)),
            (SourceKind::Youtube, Some(id)) => Ok(CaptionMedia::Youtube(id)),
            _ => Err(ApiError::CaptionsNeedVideo),
        }
    }

    pub fn add_caption(&self, track_id: i64, start_ms: u64, end_ms: u64, text: &str) -> Result<()> {
        self.store.append_line(track_id, &fukikae_core::subtitle::Cue { start_ms, end_ms, text: text.to_string() })?;
        Ok(())
    }

    /// Where a long caption may be broken: at UniDic's phrases, or by the script alone
    /// while UniDic is still downloading.
    pub fn phrase_starts(&self, text: &str) -> Vec<usize> {
        match &self.analyzer {
            Some(a) => a.phrase_starts(text),
            None => fukikae_core::lines::rough_phrases(text),
        }
    }

    /// Ends a captions run (finished, cancelled or failed): a Track that got no Lines is
    /// removed, otherwise it is paired with the Source's Vietnamese Track, if it has one.
    pub fn end_captions(&self, source_id: i64, track_id: i64) -> Result<()> {
        if self.store.delete_track_if_empty(track_id)? {
            return Ok(());
        }
        self.add_tracks_and_pair(source_id, Vec::new())
    }

    /// The sentences Machine translation has to do, in order, each as its Japanese Lines:
    /// those with a Line that has no Vietnamese yet, and with `again` also those a machine
    /// translated before. Whole sentences, because a Line alone reads badly (ADR 0014).
    pub fn to_translate(&self, source_id: i64, again: bool) -> Result<Vec<Vec<(i64, String)>>> {
        let lines = self.store.study_lines(source_id)?;
        let said: Vec<Said> = lines.iter().map(|l| Said { text: &l.ja, start_ms: l.start_ms, end_ms: l.end_ms }).collect();
        let wanted = |l: &StudyLine| l.vi.as_ref().is_none_or(|v| again && v.machine);
        Ok(sentences(&said)
            .into_iter()
            .map(|r| &lines[r])
            .filter(|s| s.iter().any(wanted))
            .map(|s| s.iter().map(|l| (l.id, l.ja.clone())).collect())
            .collect())
    }

    /// Whether somebody speaks the Lines of this Source, rather than having written them.
    pub fn is_spoken(&self, source_id: i64) -> Result<bool> {
        Ok(matches!(self.store.source(source_id)?.kind, SourceKind::LocalVideo | SourceKind::Youtube))
    }

    pub fn add_machine_translation(&self, line_id: i64, text: &str) -> Result<()> {
        Ok(self.store.add_machine_translation(line_id, text.trim())?)
    }

    fn add_document(&self, kind: SourceKind, title: String, origin_uri: String, media_path: Option<String>, lines: &[DocLine]) -> Result<i64> {
        let id = self.store.add_source(&NewSource { kind, title, origin_uri, media_path, duration_ms: None })?;
        if let Err(e) = self.store.add_document_track(id, lines) {
            let _ = self.store.delete_source(id);
            return Err(e.into());
        }
        Ok(id)
    }

    pub fn library(&self) -> Result<Vec<LibraryItemDto>> {
        Ok(self
            .store
            .library()?
            .into_iter()
            .map(|l| {
                let cover = self.cover(l.id, &l.origin_uri);
                LibraryItemDto::new(l, cover)
            })
            .collect())
    }

    /// Removes a Source, its Recordings' files and the playable copy the app made of its
    /// video in `media_cache`. The learner's own file and Saved words stay.
    pub fn delete_source(&self, source_id: i64, media_cache: &Path) -> Result<()> {
        let recordings = self.store.source_recordings(source_id)?;
        let source = self.store.source(source_id)?;
        self.store.delete_source(source_id)?;
        let _ = std::fs::remove_file(self.cover_file(source_id, &source.origin_uri));
        // The same video added twice shares one copy.
        if let Some(m) = source.media_path.filter(|m| Path::new(m).starts_with(media_cache))
            && !self.store.media_in_use(&m)?
        {
            let _ = std::fs::remove_file(m);
        }
        for r in recordings {
            let _ = std::fs::remove_file(self.data_dir.join(r));
        }
        Ok(())
    }

    /// The file a local video Source plays now, and the learner's original.
    pub fn video_files(&self, source_id: i64) -> Result<import::VideoFiles> {
        let src = self.store.source(source_id)?;
        match (src.kind, src.media_path) {
            (SourceKind::LocalVideo, Some(media)) => Ok(import::VideoFiles { media: media.into(), original: src.origin_uri.into() }),
            _ => Err(ApiError::NotFound),
        }
    }

    pub fn set_media_path(&self, source_id: i64, path: &Path) -> Result<()> {
        Ok(self.store.set_media_path(source_id, &path.display().to_string())?)
    }

    // ---------- shadowing ----------

    /// Stores the learner's Recording of a Line (WebM from the window); the newest three are kept.
    pub fn save_recording(&self, line_id: i64, webm: &[u8]) -> Result<RecordingDto> {
        self.store.line_text(line_id)?;
        let rel = format!("recordings/{line_id}/{}.webm", Utc::now().format("%Y%m%d-%H%M%S%.9f"));
        let path = self.data_dir.join(&rel);
        let io = |e: std::io::Error| ApiError::File { path: path.display().to_string(), reason: e.to_string() };
        std::fs::create_dir_all(path.parent().expect("has parent")).map_err(io)?;
        std::fs::write(&path, webm).map_err(io)?;
        let (id, old) = self.store.add_recording(line_id, &rel, 3)?;
        for o in old {
            let _ = std::fs::remove_file(self.data_dir.join(o));
        }
        Ok(RecordingDto { id, path: path.display().to_string() })
    }

    /// Recordings of a Line, newest first, with full paths.
    pub fn recordings(&self, line_id: i64) -> Result<Vec<RecordingDto>> {
        Ok(self.store.recordings(line_id)?.into_iter().map(|(id, rel)| RecordingDto { id, path: self.data_dir.join(rel).display().to_string() }).collect())
    }

    pub fn home(&self, now: DateTime<Utc>) -> Result<HomeDto> {
        let due = self.store.due_cards(now, self.daily_cards()?)?;
        Ok(HomeDto {
            due_count: due.len(),
            due_words: due.iter().take(3).map(|d| DueWordDto { lemma: d.lemma.clone(), reading: d.reading.clone(), example: d.example.as_ref().map(|e| e.ja.clone()) }).collect(),
            current: self.current_line()?,
            library: self.library()?,
        })
    }

    /// Where the learner stopped in the Source studied last. A Source never studied starts at
    /// its first Line.
    fn current_line(&self) -> Result<Option<LineDto>> {
        let Some(last) = self.store.library()?.into_iter().next() else { return Ok(None) };
        let line = self.store.study_lines(last.id)?.into_iter().nth(last.progress_idx.unwrap_or(0));
        line.map(|l| self.line(l)).transpose()
    }

    fn line(&self, l: StudyLine) -> Result<LineDto> {
        let words = self.words(l.id, &l.ja)?;
        Ok(LineDto { id: l.id, start_ms: l.start_ms, end_ms: l.end_ms, ja: l.ja, words, vi: l.vi.map(|v| ViDto { text: v.text, machine: v.machine }), page: l.page })
    }

    pub fn study(&self, source_id: i64) -> Result<StudyDto> {
        let s = self.store.source(source_id)?;
        let lib = self.store.library()?.into_iter().find(|l| l.id == source_id).ok_or(ApiError::NotFound)?;
        let lines = self
            .store
            .study_lines(source_id)?
            .into_iter()
            .map(|l| self.line(l))
            .collect::<Result<Vec<_>>>()?;
        Ok(StudyDto {
            source: SourceDto {
                id: s.id,
                title: s.title,
                kind: lib.kind.into(),
                media_path: s.media_path.unwrap_or_default(),
                duration_ms: s.duration_ms,
                offset_ms: s.offset_ms,
                progress_line_id: s.progress_line_id,
                ja_origin: lib.ja_origin.map(Into::into),
                vi_origin: lib.vi_origin.map(Into::into),
            },
            lines,
            has_words: self.has_words(),
        })
    }

    /// Words of a Line with the learner's Reading corrections applied. Empty until UniDic is here.
    fn words(&self, line_id: i64, text: &str) -> Result<Vec<WordDto>> {
        let Some(analyzer) = &self.analyzer else { return Ok(Vec::new()) };
        let mut words = analyzer.analyze(text);
        for (idx, reading) in self.store.reading_corrections(line_id)? {
            if let Some(w) = words.get_mut(idx) {
                *w = w.clone().with_reading(&reading);
            }
        }
        Ok(words.into_iter().map(WordDto::from).collect())
    }

    /// Checks a Dictation answer against a Line (Reading corrections included).
    pub fn dictation(&self, line_id: i64, typed: &str) -> Result<DictationDto> {
        let text = self.store.line_text(line_id)?;
        let analyzer = self.analyzer.as_ref().ok_or_else(|| parts::missing("words"))?;
        let mut words = analyzer.analyze(&text);
        for (idx, reading) in self.store.reading_corrections(line_id)? {
            if let Some(w) = words.get_mut(idx) {
                *w = w.clone().with_reading(&reading);
            }
        }
        let r = fukikae_core::dictation::check(&words, typed, analyzer);
        Ok(DictationDto {
            correct: r.correct,
            total: r.total,
            chunks: r.chunks.into_iter().map(|c| ChunkDto { surface: c.surface, reading: c.reading, ok: c.ok }).collect(),
        })
    }

    /// Media and times to play one Line (review "play the original clip").
    pub fn clip(&self, line_id: i64) -> Result<ClipDto> {
        let c = self.store.line_clip(line_id)?;
        Ok(ClipDto { source_id: c.source_id, media_path: c.media_path.unwrap_or_default(), start_ms: c.start_ms, end_ms: c.end_ms })
    }

    pub fn set_progress(&self, source_id: i64, line_id: i64) -> Result<()> {
        Ok(self.store.set_progress(source_id, line_id, Utc::now())?)
    }

    pub fn set_offset(&self, source_id: i64, offset_ms: i64) -> Result<()> {
        Ok(self.store.set_offset(source_id, offset_ms)?)
    }

    pub fn correct_reading(&self, line_id: i64, word_idx: usize, reading: &str) -> Result<()> {
        let reading = fukikae_core::kana::to_hiragana(reading.trim());
        Ok(self.store.set_reading_correction(line_id, word_idx, &reading)?)
    }

    pub fn set_learner_translation(&self, line_id: i64, text: &str) -> Result<()> {
        Ok(self.store.set_learner_translation(line_id, text.trim())?)
    }

    // ---------- words ----------

    fn dict_info(&self, lemma: &str, reading: &str) -> Result<(Vec<fukikae_dict::Entry>, Vec<HanVietDto>)> {
        let Some(d) = &self.dict else { return Ok((Vec::new(), Vec::new())) };
        let han_viet = d.han_viet(lemma)?.into_iter().map(|(c, r)| HanVietDto { kanji: c.to_string(), readings: r }).collect();
        Ok((d.lookup(lemma, reading)?, han_viet))
    }

    pub fn lookup(&self, lemma: &str, reading: &str) -> Result<LookupDto> {
        let (entries, han_viet) = self.dict_info(lemma, reading)?;
        let saved = self
            .store
            .saved_words()?
            .into_iter()
            .find(|w| w.lemma == lemma && w.reading == reading)
            .map(|w| SavedRefDto { id: w.id, meaning_vi: w.meaning_vi });
        Ok(LookupDto { lemma: lemma.into(), reading: reading.into(), romaji: romaji(reading), entries, han_viet, saved, has_dictionary: self.has_dictionary() })
    }

    pub fn save_word(&self, lemma: &str, reading: &str, meaning_vi: &str, line_id: i64, at_ms: Option<i64>) -> Result<i64> {
        let w = SaveWord {
            lemma: lemma.trim().into(),
            reading: fukikae_core::kana::to_hiragana(reading.trim()),
            meaning_vi: meaning_vi.trim().into(),
            line_id,
            at_ms: at_ms.map(|m| m.max(0) as u64),
        };
        Ok(self.store.save_word(&w, Utc::now())?)
    }

    pub fn saved_words(&self) -> Result<Vec<SavedWordDto>> {
        Ok(self.store.saved_words()?.into_iter().map(SavedWordDto::from).collect())
    }

    pub fn set_meaning(&self, saved_word_id: i64, meaning_vi: &str) -> Result<()> {
        Ok(self.store.set_meaning(saved_word_id, meaning_vi.trim())?)
    }

    pub fn unsave(&self, saved_word_id: i64) -> Result<()> {
        Ok(self.store.unsave(saved_word_id)?)
    }

    // ---------- review ----------

    /// The most Cards a day the learner wants.
    fn daily_cards(&self) -> Result<usize> {
        Ok(self.setting(settings::DAILY_CARDS)?.parse().expect("checked by the settings table"))
    }

    pub fn review_queue(&self, now: DateTime<Utc>) -> Result<Vec<ReviewCardDto>> {
        self.store
            .due_cards(now, self.daily_cards()?)?
            .into_iter()
            .map(|item| {
                let preview = self.store.grade_preview(item.saved_word_id, now)?;
                let example = match item.example {
                    Some(e) => Some(ExampleDto { words: self.words(e.line_id, &e.ja)?, vi: self.store.vietnamese(e.line_id)?.map(|v| ViDto { text: v.text, machine: v.machine }), line_id: e.line_id, ja: e.ja, at_ms: e.at_ms, source_id: e.source_id, source_title: e.source_title, source_kind: e.source_kind.into() }),
                    None => None,
                };
                let (entries, han_viet) = self.dict_info(&item.lemma, &item.reading)?;
                Ok(ReviewCardDto {
                    saved_word_id: item.saved_word_id,
                    romaji: romaji(&item.reading),
                    lemma: item.lemma,
                    reading: item.reading,
                    meaning_vi: item.meaning_vi,
                    example,
                    han_viet,
                    entries,
                    next_due_ms: preview.map(|d| (d - now).num_milliseconds().max(0)),
                })
            })
            .collect()
    }

    pub fn grade(&self, saved_word_id: i64, grade: Grade, now: DateTime<Utc>) -> Result<()> {
        Ok(self.store.record_review(saved_word_id, grade, now)?)
    }

    // ---------- data ----------

    /// Writes a backup of all learner data (one SQLite file) to `to`.
    pub fn export(&self, to: &Path) -> Result<()> {
        Ok(self.store.backup_to(to)?)
    }

    /// Replaces the data in `data_dir` with a backup. The caller must have dropped its [`Api`]
    /// for that folder. The backup is checked first; a file that is not one changes nothing.
    pub fn restore(data_dir: &Path, from: &Path) -> Result<()> {
        let file_err = |e: std::io::Error| ApiError::File { path: from.display().to_string(), reason: e.to_string() };
        let staged = data_dir.join("restore.sqlite.tmp");
        std::fs::create_dir_all(data_dir).map_err(file_err)?;
        std::fs::copy(from, &staged).map_err(file_err)?;
        let check = Store::open(&staged).and_then(|s| s.library().map(|_| ()));
        if let Err(e) = check {
            let _ = std::fs::remove_file(&staged);
            for ext in ["-wal", "-shm"] {
                let _ = std::fs::remove_file(data_dir.join(format!("restore.sqlite.tmp{ext}")));
            }
            return Err(ApiError::Store(format!("file sao lưu không hợp lệ ({e})")));
        }
        let live = data_dir.join("fukikae.sqlite");
        for ext in ["-wal", "-shm"] {
            let _ = std::fs::remove_file(data_dir.join(format!("fukikae.sqlite{ext}")));
            let _ = std::fs::remove_file(data_dir.join(format!("restore.sqlite.tmp{ext}")));
        }
        std::fs::rename(&staged, &live).map_err(file_err)?;
        Ok(())
    }
}

fn romaji(reading: &str) -> String {
    reading.to_romaji()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Subject,
    Verb,
    SetPhrase,
    Particle,
}

impl From<analyze::Role> for Role {
    fn from(r: analyze::Role) -> Self {
        match r {
            analyze::Role::Subject => Role::Subject,
            analyze::Role::Verb => Role::Verb,
            analyze::Role::SetPhrase => Role::SetPhrase,
            analyze::Role::Particle => Role::Particle,
        }
    }
}

/// At most 40 characters of a Line, for a Source title.
fn short_title(line: &str) -> String {
    let mut t: String = line.chars().take(40).collect();
    if line.chars().count() > 40 {
        t.push('…');
    }
    t
}

impl ApiError {
    /// Why a YouTube video's audio was refused. "Too many requests" and the bot check are about
    /// the learner's network, not the video, and pass with time.
    pub fn youtube_audio(reason: String) -> Self {
        if reason.contains("not a bot") || reason.contains("429") { ApiError::YoutubeLimited } else { ApiError::YoutubeAudio(reason) }
    }
}

fn youtube_tracks(ja: Option<Vec<fukikae_core::subtitle::Cue>>, vi: Option<Vec<fukikae_core::subtitle::Cue>>) -> Vec<import::PreparedTrack> {
    [(Lang::Ja, ja), (Lang::Vi, vi)]
        .into_iter()
        .filter_map(|(lang, cues)| cues.filter(|c| !c.is_empty()).map(|cues| import::PreparedTrack { lang, origin: TrackOrigin::Youtube, cues }))
        .collect()
}

/// The video id of a YouTube link, checked before anything goes to the network.
pub fn youtube_id(link: &str) -> Result<String> {
    fukikae_youtube::video_id(link).ok_or(ApiError::InvalidYoutubeLink)
}

/// yt-dlp is updated at most once per run of the app, the first time YouTube refuses it.
static YTDLP_UPDATED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// Runs `f` with yt-dlp; when YouTube refuses it or answers in a way it no longer
/// understands, updates yt-dlp once and tries again (ADR 0009).
fn with_fresh_ytdlp<T>(y: &YtDlp, mut f: impl FnMut(&YtDlp) -> std::result::Result<T, fukikae_youtube::YtError>) -> std::result::Result<T, fukikae_youtube::YtError> {
    use fukikae_youtube::YtError;
    use std::sync::atomic::Ordering;
    match f(y) {
        Err(YtError::Unplayable(_) | YtError::Changed(_)) if !YTDLP_UPDATED.swap(true, Ordering::Relaxed) && y.update().is_ok() => f(y),
        other => other,
    }
}

fn no_captions(video_id: &str) -> fukikae_youtube::Captions {
    fukikae_youtube::Captions { title: fukikae_youtube::title(video_id).unwrap_or_default(), duration_ms: None, ja: None, vi: None }
}

/// Fetches a video's captions, through yt-dlp when the app has it (ADR 0009), else through
/// the built-in adapter. Only a network failure is an error: when YouTube refuses the request
/// or its response is not understood, the video is still added without captions (ADR 0006),
/// and the audio route or a subtitle file can fill it. `work` holds yt-dlp's caption files briefly.
/// `refused` hears why each way failed, for the log: the learner never sees it here.
pub fn fetch_youtube(video_id: &str, ytdlp: Option<&YtDlp>, work: &Path, refused: &mut dyn FnMut(&str)) -> Result<fukikae_youtube::Captions> {
    use fukikae_youtube::YtError;
    if let Some(y) = ytdlp {
        match with_fresh_ytdlp(y, |y| y.captions(video_id, work)) {
            Ok(c) => return Ok(c),
            Err(YtError::Network(e)) => return Err(ApiError::YoutubeNetwork(e)),
            Err(e) => refused(&format!("yt-dlp: {e}")),
        }
    }
    match fukikae_youtube::fetch(video_id) {
        Ok(c) => Ok(c),
        Err(YtError::Network(e) | YtError::Disk(e)) => Err(ApiError::YoutubeNetwork(e)),
        Err(e @ (YtError::Unplayable(_) | YtError::Changed(_) | YtError::Cancelled)) => {
            refused(&format!("the built-in reader: {e}"));
            Ok(no_captions(video_id))
        }
    }
}

/// Downloads only the audio of a YouTube video into `dir` to make captions from (ADR 0008), through
/// yt-dlp when the app has it (ADR 0009). Returns the file, which the caller deletes.
pub fn youtube_audio(video_id: &str, ytdlp: Option<&YtDlp>, dir: &Path, progress: &mut dyn FnMut(u64, u64), cancel: &std::sync::atomic::AtomicBool) -> Result<PathBuf> {
    use fukikae_youtube::YtError;
    let res = match ytdlp {
        Some(y) => with_fresh_ytdlp(y, |y| y.audio(video_id, dir, &mut *progress, cancel)),
        None => {
            let dest = dir.join(format!("{video_id}.audio"));
            std::fs::create_dir_all(dir)
                .map_err(|e| YtError::Disk(e.to_string()))
                .and_then(|_| fukikae_youtube::download_audio(video_id, &dest, progress, cancel))
                .map(|_| dest)
        }
    };
    res.map_err(|e| match e {
        YtError::Cancelled => ApiError::Cancelled,
        YtError::Network(m) | YtError::Disk(m) => ApiError::YoutubeNetwork(m),
        YtError::Unplayable(m) | YtError::Changed(m) => ApiError::youtube_audio(m),
    })
}
