# Design system: Fukikae

How the app looks and why. The decision behind it is [ADR 0012](adr/0012-theme-system-replaces-highlighter-look.md); vocabulary is in [CONTEXT.md](../CONTEXT.md). The boards it was built from are in the [design canvas](https://claude.ai/artifact/QNpHsTgAYJHmNXKES4xsUX).

## The idea

The learner's material is the biggest thing on the screen: the picture, then the current Line, larger than any heading beside it. The rest is flat text, hairlines and one accent colour. A slow glow in two of the theme's colours sits behind everything, and the learner decides how strong it is, or turns it off.

There are few boxes. Content is separated by space and by one-pixel lines. A surface with a border appears only where something floats (a menu, a dialog, quick find, a toast) or holds a thing apart (the card in Review, a page of a PDF).

## Colours come from the theme

`ui/src/themes.ts` is the only file that knows colour values, and the only one that computes contrast. It turns a theme and the learner's choices into CSS variables on the page. Screens use the variables. They never write a colour, and never ask whether the theme is dark.

| Variable | For |
|---|---|
| `--bg`, `--surface` | The page; things that float above it |
| `--ink`, `--mute` | Text; quieter text (times, notes, particles, furigana) |
| `--accent`, `--on-accent` | The main button, a switch that is on, progress; the text on them |
| `--accent-text` | The accent where it is text or an icon, a Saved word in a Line, the focus ring |
| `--subject`, `--verb`, `--phrase` | Grammar roles, nothing else |
| `--danger` | Errors, recording, what a deletion button is filled with |
| `--hair`, `--edge` | Lines between rows; borders of controls |
| `--glow-1`, `--glow-2`, `--glow-1-a`, `--glow-2-a` | The two colours of the glow and how strong each is |

`base.css` adds three mixes of these: `--wash` (hover), `--wash-accent` (the Line being played) and `--panel` (a surface the glow shines through). Two things are black in every theme: the bars around a video (`--screen`) and what dims the app behind a dialog (`--scrim`).

**A theme** is a name, a kind (dark or light) and six colours: background, surface, text, accent and two glows. Thirteen ship with the app, nine dark and four light, and the learner can make their own. Quieter text, the text on buttons and the role colours are worked out when a theme does not name them.

**Contrast.** Quieter text, role colours, errors and the accent used as text are moved towards black or white until they reach 4.5:1 on the background, on the surface, at the strongest point of the glow, and on the wash of the Line being played. A bright glow is dimmed until the main text is comfortable on it. An accent the learner picked, or one taken from the video, is adjusted the same way and the app says so. The theme editor shows the four pairs that a theme's own colours must pass, and saves anyway if the learner wants it.

## Type

| Role | Font | Size |
|---|---|---|
| Everything in Vietnamese | `--ui`: Bricolage Grotesque, or another the learner picks | 15px, 400; labels 600 |
| Page title | same | 64px, 800, -0.045em |
| Section title | same | 25px, 700 |
| Times, counts, keys, small capitals above a group | `--mono`: JetBrains Mono | 12 to 13px |
| Every Japanese string (`lang="ja"`) | `--jp`: BIZ UDPGothic, or BIZ UDPMincho | 16px in lists |
| The current Line | same | scales with its space and with the learner's size choice (M, L, XL) |
| Furigana | same | 0.42 of the text under it |

The fonts ship with the app. The learner can also pick Be Vietnam Pro, or one that every Windows has.

**The big Line rule.** The current Japanese Line is the largest text on the Study screen, with the translation right below it at 21px.

## Shape, depth, motion

- Four corner sizes: `--r-s` small things, `--r-m` blocks, `--r-l` dialogs, `--r-full` pills. The learner picks square, slight, medium or round, and all four follow.
- One shadow, `--shadow`, only under the video and what floats.
- The glow and the light along the window's edge move only while the window is seen. Both stop when Windows asks for less motion or the learner turns them off. Nothing else moves except short transitions of about 0.15 s.

## Layout

- **Window.** The app draws the minimize, maximize and close buttons itself, because Windows' title bar cannot follow a theme. They sit over the right end of the bar, which leaves `--win` for them, and every bar drags the window. A screen without a bar gets a 32px strip.
- **Frame.** A 52px bar on top (name, back, forward, quick find), a 240px sidebar that folds to 76px, and the page.
- **Study.** No frame. Picture and current Line on the left; a column on the right with the Lines, the Lookup of a chosen word, and the words saved here; controls and the timeline below. Focus mode hides the column, and the small window keeps the picture, the Line or both.
- **Pages** have 56px of space at the sides, 32px when narrow. Settings use two columns that become one below 1100px.
- Everything works from 960×640 up. No page scrolls sideways.

## Parts

- **Buttons** are pills 44px high (36px small, 60px for the one big action). `btn-primary` in the accent for the main action, one on a screen. `btn-quiet` with a border for the rest. `btn-danger` only on the confirmation of a deletion.
- **Choices.** `seg` for a few options side by side, `switch` for on and off, `select` for a long list; the open list is drawn in the Theme too. All of them save the moment they change; there is no Save button in Settings.
- **Rows** (`row`): what it is and a line about it on the left, the control on the right, a hairline below.
- **Tabs**: text with a 3px accent line under the open one.
- **Icons** are stroked SVG in `Icons.tsx`, 18px, 1.75 stroke, round ends. A button with only an icon has a name for screen readers and a tooltip.
- **Covers** are frames from the video. A Source without one shows a drawn cover in its own hue.

### Things with one meaning

- **Grammar roles** are an underline in the role's colour. Under the current Line the role is also written out; dotted means the app is not sure. Never colour alone.
- **"Dịch máy"** is a pill with a dashed border beside every Machine translation. There is no setting that hides it (ADR 0001).
- **The Voice's name** ("VOICEVOX:…") is shown while it speaks.
- **A Saved word** has the accent as its text colour, wherever a Line shows it.
- **A Lookup** opens in the right column on the Study screen and never covers the picture or the Line.

## Do and don't

- Do take colours from the variables, and sizes of corners from the four `--r-*`.
- Do check a new screen in one dark and one light theme, at 1360×860 and 960×640.
- Do put `lang="ja"` on every Japanese string.
- Don't put anything over a YouTube player, and don't make it smaller than 200×200 (YouTube's terms).
- Don't use a role colour for anything that is not a Grammar role.
- Don't add a second accent, or a card around something that a line can separate.
