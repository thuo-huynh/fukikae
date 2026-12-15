---
name: Hibi
description: Offline Japanese study desk for one Vietnamese learner; the study screen is a highlighted notebook page.
colors:
  desk: "#eef1f5"
  rail: "#e1e7f0"
  paper: "#ffffff"
  paper-2: "#f7f8fa"
  line: "#dde2ea"
  line-strong: "#c9d0db"
  ink: "#23252b"
  ink-2: "#555b66"
  ink-3: "#6b717c"
  pen: "#2c4bb0"
  pen-hover: "#243f96"
  pen-tint: "#e8edfb"
  on-pen: "#ffffff"
  hl-blue: "#bfe0fa"
  hl-pink: "#fbc8da"
  hl-yellow: "#fbe89a"
  hl-green: "#c9edc4"
  hl-orange: "#fdd3ae"
  hl-lav: "#dcd3f7"
  danger: "#b8323f"
  success: "#1f7346"
  orange-ink: "#843a05"
typography:
  display:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: "38px"
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: "26px"
    letterSpacing: "-0.01em"
  heading:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 600
  body:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"tnum\""
  label:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 600
  vi-line:
    fontFamily: "Be Vietnam Pro, system-ui, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 500
    lineHeight: "28px"
  jp-stage:
    fontFamily: "BIZ UDPGothic, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 2.05
    letterSpacing: "0.01em"
  jp-card:
    fontFamily: "BIZ UDPGothic, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "56px"
    fontWeight: 400
    lineHeight: 1.5
  jp-list:
    fontFamily: "BIZ UDPGothic, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.85
  furigana:
    fontFamily: "BIZ UDPGothic, Yu Gothic UI, Meiryo, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1
rounded:
  r-md: "12px"
  r-lg: "16px"
  r-xl: "20px"
components:
  button-primary:
    backgroundColor: "{colors.pen}"
    textColor: "{colors.on-pen}"
    rounded: "{rounded.r-md}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.pen-hover}"
  button-secondary:
    backgroundColor: "{colors.pen-tint}"
    textColor: "{colors.pen}"
    rounded: "{rounded.r-md}"
    padding: "0 16px"
    height: "40px"
  button-quiet:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-md}"
    padding: "0 16px"
    height: "40px"
  button-quiet-hover:
    backgroundColor: "{colors.paper-2}"
  segmented:
    backgroundColor: "{colors.paper-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.r-md}"
    padding: "3px"
  segmented-mode-selected:
    backgroundColor: "{colors.pen}"
    textColor: "{colors.on-pen}"
  chip-toggle-on:
    backgroundColor: "{colors.pen-tint}"
    textColor: "{colors.pen}"
    height: "30px"
  mt-flag:
    backgroundColor: "{colors.hl-lav}"
    textColor: "#3f3470"
    rounded: "999px"
    padding: "0 7px"
  saved-count:
    backgroundColor: "{colors.hl-orange}"
    textColor: "{colors.orange-ink}"
    rounded: "9px"
  surface-card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.r-xl}"
  word-popup:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.r-lg}"
    padding: "14px 16px 16px"
    width: "320px"
  text-input:
    backgroundColor: "{colors.paper-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r-md}"
    padding: "0 14px"
    height: "44px"
  rail:
    backgroundColor: "{colors.rail}"
    textColor: "{colors.ink-2}"
    width: "84px"
---

# Design System: Hibi

## Overview

**Creative North Star: "The Highlighted Notebook Page"**

Hibi's study screens read like a learner's own notebook page laid on a desk: white paper sheets on a pale blue-grey ground, graphite ink for text, one gel-pen blue for everything you can act on, and soft highlighter strokes for grammar. Grammar is marked the way students mark it, with a translucent stroke sitting low behind the words, never by recolouring the text itself. The learner's material (the video, the current line, the page) leads; chrome is quiet paper and hairlines.

The world refuses the dark video-player default and the cream Japandi default. It is light and soft by the learner's request, but not pale-on-pale: body text is near-black graphite on white, and Japanese text is set large in an education UD face for long sessions.

Depth is gentle and ambient: sheets lift off the desk with a soft, low shadow, and only floating things (the word popup, the review card, toasts) get the deeper one. There are no gradients as surfaces; the only `linear-gradient` in the build is a flat single-colour fill used to draw highlighter strokes.

**Key Characteristics:**
- White paper sheets (`paper`) on a blue-grey desk (`desk`), with a slightly darker blue-grey rail.
- One action colour: gel-pen blue (`pen`) for primary buttons, focus rings, active tabs, the active mode and progress.
- Six highlighter hues carry meaning, each with a fixed job.
- Rounded 12 to 20px containers, 1px hairline borders, soft ambient shadows.
- Be Vietnam Pro for all Vietnamese UI; BIZ UDPGothic for every Japanese string (`[lang="ja"]`).

## Colors

A cool, low-chroma paper-and-desk neutral set, one saturated gel-pen blue, and a pastel highlighter box used strictly as meaning.

### Primary
- **Gel-Pen Blue** (#2c4bb0, `pen`): primary buttons ("Lưu từ", "Mở để học", "Học tiếp"), the selected study mode, the active tab underline, focus outlines, progress meter fills, caret colour, links. Hover deepens to **Pen Hover** (#243f96, `pen-hover`). **Pen Tint** (#e8edfb, `pen-tint`) backs secondary buttons, pressed toggle chips and the 3px focus halo on inputs. Text on pen is `on-pen` (#ffffff).

### Highlighters
- **Blue Highlighter** (#bfe0fa, `hl-blue`): grammar subject (chủ ngữ). Also the "Easy" grade tile.
- **Pink Highlighter** (#fbc8da, `hl-pink`): grammar verb (động từ).
- **Yellow Highlighter** (#fbe89a, `hl-yellow`): set phrase (cụm cố định); also the Hán Việt chip and the "Hard" grade tile.
- **Green Highlighter** (#c9edc4, `hl-green`): the line being studied now (band under the current line in the list), the selected passage in the PDF reader, correct characters in dictation, the "Good" grade tile.
- **Orange Highlighter** (#fdd3ae, `hl-orange`): saved words, wherever they appear (due words, saved list, timeline flags, due-count badges). Text on it uses **Orange Ink** (#843a05, `orange-ink`).
- **Lavender Highlighter** (#dcd3f7, `hl-lav`): text selection and search matches; also the machine-translation flag ("Dịch máy").

### Neutral
- **Desk** (#eef1f5, `desk`): app background behind every sheet.
- **Rail Blue-Grey** (#e1e7f0, `rail`): left navigation rail.
- **Paper** (#ffffff, `paper`): every working surface: stage, side panel, popup, cards, pages, table.
- **Paper Shade** (#f7f8fa, `paper-2`): input wells, hover rows, segmented-control tracks, table header, the Vietnamese translation page.
- **Hairline** (#dde2ea, `line`) and **Hairline Strong** (#c9d0db, `line-strong`): 1px borders and dividers; strong for hover borders, kbd keys, the dashed drop zone and the review card divider.
- **Graphite** (#23252b, `ink`), **Graphite 2** (#555b66, `ink-2`), **Graphite 3** (#6b717c, `ink-3`): primary text, secondary text and furigana, tertiary meta (timestamps, page numbers, particles).

### Status
- **Record Red** (#b8323f, `danger`): the record button and missed dictation characters (wavy underline).
- **Study Green** (#1f7346, `success`): the current line's timestamp, "đã lưu" marks, dictation score.

### Named Rules
**The One Pen Rule.** Gel-pen blue is the only colour that means "act here". No second accent; highlighters never appear on a button that is not a grade tile.

**The Highlighter Meaning Rule.** Each highlighter hue has one job family (above). A new surface reuses a hue only for its existing meaning, and grammar hues are always paired with the legend or an underline style so colour is never the only signal.

## Typography

**UI Font:** Be Vietnam Pro (with system-ui, Segoe UI, sans-serif), weights 400 to 700; chosen for full Vietnamese diacritic coverage at small sizes. Body sets tabular numerals globally.
**Japanese Font:** BIZ UDPGothic (with Yu Gothic UI, Meiryo), applied by `[lang="ja"]`; a universal-design education face with open counters for long reading.

### Hierarchy
- **Display** (700, 30px/38px, -0.02em): screen headings on Home and Review only.
- **Title** (600, 18px/26px, -0.01em): study screen source title; Vietnamese sub-title beside it at 500 14px in `ink-2`.
- **Heading** (600, 16px): panel and section headings; side-panel heading 15px.
- **Body** (400, 14px/1.5): default UI text; table cells 13.5px; list secondary 12.5 to 13px.
- **Label** (500 to 600, 11 to 12px): meta lines, tab counts, tags, rail labels (11px 500), line counter.
- **Vietnamese line** (500, 18px/28px): the translation under the current Japanese line.
- **Japanese stage** (400, 30px, line-height 2.05): the current line under the video; 22px under 760px.
- **Japanese card** (400, 56px/1.5): the review word; context sentence 28px/1.8.
- **Japanese list** (400, 16px/1.85): subtitle list and reader page body (page 16px/2).
- **Furigana** (400, 13px on the stage; 11px in the list and reader side panel): `ink-2`/`ink-3`, letter-spacing 0.

**The Big Line Rule.** The current Japanese line is always the largest text on the study screen (30px), larger than any UI heading.

## Layout

App shell is a two-column grid: an 84px sticky rail and the screen. Study and Read screens are a content column plus a fixed 400px side panel (`minmax(0,1fr) 400px`, gap 20px, padding 20px 24px 24px 20px); the side panel is sticky at top 20px. Home is centred at max 1120px (padding 40px, section gap 28px, two-up grid 1.6fr / 1fr); Review is centred at max 760px with a four-column grade row.

Spacing is a compact 2px-step rhythm observed as 4, 6, 8, 10, 12, 14, 16, 20, 24, 28 and 40px: 6 to 8px between controls, 12 to 14px between stacked blocks, 20px panel padding and column gaps, 40px page padding.

Breakpoints: at 1180px the side panel drops under the content and stops being sticky; at 760px the rail becomes a top bar, grids go single-column, the stage line drops to 22px, grades go 2 by 2, and `kbd` hints hide. `prefers-reduced-motion` removes all animation and transition.

## Elevation & Depth

Sheets on a desk: every paper surface has a 1px `line` border plus an ambient shadow. Nothing uses hard or offset shadows.

**Shadow Vocabulary:**
- `shadow-1` (`0 1px 2px rgba(35,37,43,.05), 0 4px 12px -6px rgba(35,37,43,.10)`): resting sheets (stage, side panel, panels, pages, table, player), the selected segment and the active rail item.
- `shadow-2` (`0 2px 6px rgba(35,37,43,.06), 0 18px 40px -16px rgba(35,37,43,.22)`): floating layers only: word popup, review card, toast.
- Focus halo (`0 0 0 3px var(--pen-tint)`, 4px on the open-source row) on focused inputs; `:focus-visible` outline is 2px solid `pen` offset 2px.

**The Two Heights Rule.** Resting things sit at `shadow-1`; only things that float above the page get `shadow-2`.

## Shapes

Soft, rounded rectangles throughout. Scale: `r-md` 12px (buttons, inputs, list rows, segmented tracks), `r-lg` 16px (popup, grade tiles), `r-xl` 20px (stage, side panel, player, panels, table). Inner pieces step down (segment buttons 9px, small buttons 10px, thumbnails 12px), the brand tile and open-source row are 14px, and the review card is 24px. Pills (999px) for tags, the MT flag and the Hán Việt chip; circles for the record button.

Highlighter strokes have an irregular radius (`.3em .5em .35em .45em`) and cover the lower 62% of the line box, so they read as hand-drawn marks; `box-decoration-break: clone` keeps each wrapped fragment rounded. Borders are 1px hairlines; the drop zone is 1.5px dashed `line-strong`; the review card's back face is divided by a 1px dashed rule.

## Components

**Buttons.** Calm, solid, 40px tall (32px small), 12px radius, 600 weight. Primary is pen on white text; secondary is pen-tint with pen text; quiet is white paper with a hairline border and 500 weight. Active presses down 1px; disabled drops to 45% opacity. Icons are 18px stroked SVG (1.8 stroke, round caps), never glyphs. Icon buttons are 40px squares with the quiet treatment.

**Segmented controls.** A paper-2 track with a hairline border and 3px inset. Selected segment turns white with `shadow-1`; in the study mode switcher (Xem / Lặp câu / Shadowing / Luyện nghe) the selected segment is filled pen.

**Tabs.** Text tabs on the side panel with a 2px pen underline on the selected tab; counts sit in an orange-highlighter pill.

**Toggle chips.** 30px pills with a hairline border; pressed state becomes pen-tint with pen text and no border (furigana, roles).

**Inputs.** Wells in paper-2 with a hairline border and 12px radius; on focus they turn white with a pen border and a 3px pen-tint halo.

**Navigation rail.** 84px blue-grey column, 68px items with a 22px stroked icon over an 11px label; the current page lifts to white paper with pen-coloured icon and `shadow-1`. Due counts show in an orange-highlighter badge.

**Signature: Subtitle stage.** A white sheet under the 16:9 player holding the current line at 30px with furigana, highlighter grammar strokes (blue subject, pink verb, yellow set phrase, particles in `ink-3`, dotted underline for uncertain), and the Vietnamese line below with its MT flag. Tokens are clickable: hover shows a 2px pen underline, active shows a 2px pen ring.

**Signature: Word popup.** A 320px floating sheet (`shadow-2`, 16px radius) anchored to the word: 30px Japanese word, reading and romaji, tags, Hán Việt chips in yellow, English gloss, an editable Vietnamese meaning, the dictionary source line, and a two-button row (secondary "Nghe", primary "Lưu từ").

**Subtitle list.** Rows of timestamp + Japanese + Vietnamese on a 40px/1fr grid; the current row carries a green highlighter band under the Japanese text and a green timestamp; search matches use lavender.

**Grade tiles.** Four 72px tiles in highlighter fills (Again rose #f7d4d8, Hard yellow, Good green, Easy blue) with dark same-hue text and a kbd hint in the corner.

**Machine-translation flag.** A small lavender pill reading "Dịch máy" / "Bản Việt dịch máy" beside any machine-translated text.

## Do's and Don'ts

### Do:
- **Do** mark grammar with highlighter strokes behind the text (`.hl` + hue), never by colouring the glyphs.
- **Do** set every Japanese string with `lang="ja"` so it renders in BIZ UDPGothic.
- **Do** use gel-pen blue (#2c4bb0) as the single action and focus colour.
- **Do** use orange highlighter (#fdd3ae) for anything that means "saved word", and lavender (#dcd3f7) for selection, search match and the machine-translation flag.
- **Do** put working content on white `paper` sheets with a 1px `line` border and `shadow-1` on the `desk` ground.
- **Do** keep icons as stroked inline SVG (1.8 to 2 stroke, round caps).

### Don't:
- **Don't** introduce a dark player-style shell or a cream/beige Japandi ground.
- **Don't** use gradients as surface fills; `linear-gradient` is only a single-colour highlighter stroke.
- **Don't** add a second accent colour or put pen blue on decorative elements.
- **Don't** reuse a highlighter hue for a new meaning, or rely on hue alone for a grammar role.
- **Don't** use hard or offset shadows, or `shadow-2` on resting surfaces.
- **Don't** shrink the current Japanese line below the 30px stage size on desktop.
