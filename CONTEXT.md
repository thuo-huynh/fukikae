# Fukikae (吹替)

A desktop app for one person to learn Japanese from material they already want to watch or read: videos and documents become line-by-line bilingual study material, and words saved from them come back as review cards.

## Language

### Material

**Source**:
One piece of material the learner brings in: a YouTube link, a local video file with optional subtitle files, a PDF, or pasted text.
_Avoid_: Video, lesson, item, document (when meaning any kind)

**Library**:
All Sources the learner has brought in, with their study progress.
_Avoid_: Collection, playlist

**Line**:
One Japanese sentence or subtitle cue inside a Source, with its timing (for video) or position (for documents). The unit of study.
_Avoid_: Sentence, cue, subtitle (when meaning the unit)

**Track**:
The full set of Lines in one language for a Source, together with where it came from (existing captions, the learner's subtitle file, or generated).
_Avoid_: Subtitle file, transcript

**Playable copy**:
A version of a local video the app made because the original's format cannot play in its window. The learner's own file is never changed.
_Avoid_: Transcode, cache file

**Offset**:
A per-Source time shift that moves every Line of a subtitle Track earlier or later to match the video.
_Avoid_: Delay, sync

**Reading correction**:
A furigana reading the learner fixed for one word in one Line, kept over the tokenizer's guess.

**Machine translation**:
A Vietnamese Track produced by the offline translation model rather than by a person. Always labelled as such to the learner.
_Avoid_: AI translation, auto-translate

**Learner translation**:
A Vietnamese Line the learner corrected by hand. It always wins over Machine translation, survives re-translation, and is no longer labelled as machine output.
_Avoid_: Edit, override

### Studying

**Study mode**:
How the learner works through Lines: Watch, Loop, Shadowing or Dictation.
_Avoid_: Practice type, exercise

**Shadowing**:
Recording yourself repeating a Line right after hearing it, then comparing against the original audio. No automatic score in v1.

**Dictation**:
Typing a Line you just heard with the Japanese text hidden, then checking it.
_Avoid_: Listening test, Luyện nghe (UI label only)

**Grammar role**:
What a word does in a Line: subject, verb, set phrase, or particle. Shown as a coloured underline. Rule-based, and may be marked uncertain.
_Avoid_: POS colour, tag

### Words and review

**Lookup**:
A word opened from a Line to see its reading, Hán Việt, part of speech and Vietnamese meanings. On the Study screen it takes the right column.
_Avoid_: Popup, tooltip

**Vietnamese meaning**:
What the app says a word means in Vietnamese: a dictionary sense translated ahead by machine, and labelled so. Not the learner's own meaning, which belongs to the Saved word.
_Avoid_: Gloss (when meaning the Vietnamese), definition

**Saved word**:
A word the learner chose to keep, identified by its dictionary form (行きました and 行った are both 行く), with a meaning the learner writes, or picks from the Vietnamese meanings.
_Avoid_: Vocab, flashcard (that is the Card)

**Example**:
A Line where the learner met a Saved word, with its moment in the Source. One Saved word gathers many Examples; review shows the most recent.
_Avoid_: Context sentence, usage

**Card**:
The review unit generated from a Saved word, scheduled by FSRS. One Card per Saved word, asking Japanese to Vietnamese.
_Avoid_: Flashcard, note

**Due**:
A Card whose scheduled review time has arrived. How many come up in one day is the learner's choice.

**Reminder**:
One Windows notification a day, at the time the learner chose, if any Card is Due.
_Avoid_: Alert, notification (when meaning this one)

### Around the material

**Theme**:
A named set of six colours, dark or light, that the whole app is drawn in. Thirteen come with the app; the learner can make their own.
_Avoid_: Skin, palette, mode

**Accent**:
The one colour that marks what to press and what is on. The theme's, the learner's own, or taken from the video being studied.
_Avoid_: Primary, brand colour

**Glow**:
The two soft lights that move behind the content.
_Avoid_: Gradient, background effect

**Focus mode**:
The Study screen with only the picture and the current Line.

**Small window**:
The app's own window made small and kept above others while studying. Not a second window.
_Avoid_: Picture-in-picture, popup player

**Quick find**:
One search over Sources, Lines and Saved words, opened with Ctrl+K.
_Avoid_: Command palette

### Offline models and Parts

**Part**:
Something the app itself needs and downloads before the Models: a dictionary, or the tool that opens videos, YouTube links or PDFs. The learner cannot remove one.
_Avoid_: Dependency, component, package

**Model**:
An offline component the app runs locally: speech recognition, translation, or voice. The app fetches every Model by itself; the learner never installs one. A dictionary is a Part, not a Model.
_Avoid_: AI, engine, package, add-on

**Held Model**:
A Model the learner removed or paused. The app leaves it alone until the learner asks for it again.
_Avoid_: Disabled, uninstalled

**Voice**:
The synthetic Japanese speaker (a VOICEVOX character) that reads words and document Lines aloud when no original audio exists. Always credited by name.
_Avoid_: TTS (in UI), robot voice

**Recording**:
The learner's own audio of one Line in Shadowing. The newest three per Line are kept.
