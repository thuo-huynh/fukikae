# Torii website spec

Status: approved 2026-12-26. Vocabulary follows [web/CONTEXT.md](../web/CONTEXT.md). The trade-off behind the board is in [ADR 0020](adr/0020-own-feedback-board-on-supabase.md).

## 1. In one paragraph

A Vietnamese website with two pages that matter. The landing page shows what Torii does and leads to one action: download for Windows. The Feedback board lets people post Requests and Bug reports, Vote and Comment, and lets the Owner answer and set a Status.

## 2. Decisions

| Subject | Decision |
|---|---|
| Language | Vietnamese only |
| Look | The app's: dark, vermilion accent, the gate, real screenshots |
| Address | A free `.vercel.app` address; a bought domain can be added later |
| Code | `web/` in this repository: Next.js, TypeScript |
| Hosting | Vercel Hobby, which is for non-commercial use, like the app's licence |
| Data and sign-in | Supabase (Singapore), Google sign-in only |

## 3. Landing page `/`

In this order:

1. **Hero**: "Học tiếng Nhật từ chính những video và bài đọc bạn thích", the download button with version and size, and the Study screen in small: a sample Line whose words can be pressed for a Lookup.
2. **How it works**: paste a link or open a file; read each Line with furigana and translation; save words and review them.
3. **What it does**, each with a real screenshot: Grammar roles by colour, Lookup with Hán Việt and Vietnamese meanings, Shadowing and Dictation, review by FSRS, and the thirteen themes, which repaint the page itself when pressed.
4. **On your own machine**: no account, no cloud AI, the Library stays on the computer.
5. **Before you install**: Windows 10/11 64-bit, a CPU with AVX2, about 2.9 GB of Parts and Models on first start, and what to press when SmartScreen warns, because the installer is not signed.
6. **Questions**: price and licence, Mac and phones, machine translation, videos without captions.
7. **Footer**: Feedback board, GitHub, release notes, privacy.

Rules:

- The button downloads the `setup.exe` of the newest GitHub release; `.msi` and portable are smaller links. Version and size come from the release, checked hourly. If GitHub does not answer, the button opens the releases page.
- On a phone the button becomes "copy the link to open on your computer", since the app runs only on Windows.
- No invented reviews, user counts or ratings. Limits are stated, including that translations are made by machine.

## 4. Feedback board `/gop-y`

- **List**: newest or most Votes, filter by kind and Status, search. Done, Declined and Duplicate Posts are left out until filtered for.
- **Post page** `/gop-y/<number>`: text, Votes, Status, Comments, shareable link.
- **Writing a Post**: kind, title, description. While the title is typed, similar Posts are offered to Vote for instead. A Bug report also asks for the Torii version. Text only, no images.
- **Anyone** can read. **Members** can Post, Vote, Comment, and edit or delete what they wrote. Deleting a Post that others have commented on keeps the Comments and removes the author's text and name.
- **Owner**, on the same pages: set Status, reply, mark a Duplicate, hide, block a Member. A filter shows Posts without an Owner's reply. No separate admin site.
- **Status labels**: Đang xem xét, Sẽ làm, Đang làm, Đã có ("Đã sửa" on a Bug report), Không làm. The last was added to the four first agreed, so that a Post can be refused with a reason.

### Against spam

Sign-in with Google; at most 5 Posts and 30 Comments a day for each Member, enforced in the database; links are marked `nofollow`; the Owner can hide and block. No approval before publishing.

### Privacy

A first sign-in asks for a display name. Email addresses are never shown and are used only to sign in. `/rieng-tu` says what is kept, and a Member can delete their account.

## 5. From the app

Settings gets a "Góp ý" button that opens the board in the browser with the app's version filled in. It ships with a later release of the app.

## 6. Order of work

1. Landing page, live, with a link to GitHub Issues where the board will be.
2. Database, access rules and their tests.
3. Sign-in, list, Post page, writing, Votes, Comments.
4. The Owner's tools and the daily job.
5. The button in the app.

Step 1 needs nothing from the owner. Step 3 needs a Google OAuth client; whether Google asks for more checks on a `.vercel.app` address is to be tried first.

## 7. Left out

English, a roadmap page, images in Posts, email notices, sign-in other than Google, nested Comments, donations.
