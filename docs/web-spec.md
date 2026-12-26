# Torii website spec

Status: approved 2026-12-26; the board was made simpler the same day, without sign-in or kinds of Post. Vocabulary follows [web/CONTEXT.md](../web/CONTEXT.md). The trade-off behind the board is in [ADR 0020](adr/0020-own-feedback-board-on-supabase.md).

## 1. In one paragraph

A Vietnamese website with two pages that matter. The landing page shows what Torii does and leads to one action: download for Windows. The Feedback board lets people Post, Vote and Comment without signing in, and lets the Owner answer and set a Status.

## 2. Decisions

| Subject | Decision |
|---|---|
| Language | Vietnamese only |
| Look | The app's: dark, vermilion accent, the gate, real screenshots |
| Address | `torii-jp.vercel.app`, free; a bought domain can be added later |
| Code | `web/` in this repository: Next.js, TypeScript |
| Hosting | Vercel Hobby, functions in Singapore beside the database, which is for non-commercial use, like the app's licence |
| Data | Supabase (Singapore) |
| Sign-in | None for people; the Owner has a password |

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

- **List**: newest or most Votes, filter by Status, search.
- **Post page** `/gop-y/<number>`: text, Votes, Status, Comments, shareable link.
- **Writing a Post**: title, and if wanted more text and a name. Without a name the Post says "Ẩn danh". Text only, no images. When the app opened the page, its version goes with the Post.
- **Link previews**: pages of the board have their own title and picture (`web/images/gop-y.jpg`), so that a shared link is not taken for the landing page.
- **Anyone** can read, Post, Vote and Comment at once. From the same browser they can edit or delete what they wrote and take a Vote back. Deleting a Post that others have commented on keeps the Comments and removes the author's text and name.
- **Owner** signs in at `/gop-y/quan-ly`, then on the same pages: set Status, reply, hide, block a Member, which also hides all they wrote.
- **Status labels**: Sẽ làm, Đang làm, Đã có. A new Post has none.

### Against spam

At most 5 Posts and 30 Comments a day for each Member, enforced in the database; Supabase gives one IP address at most 30 new identities an hour; links are marked `nofollow`; the Owner can hide and block. No approval before publishing. If this is not enough, a CAPTCHA can be switched on in Supabase, with a small change to the site.

### Privacy

No email or account. `/rieng-tu` says what is kept.

## 5. From the app

Settings gets a "Góp ý" button that opens the board in the browser with the app's version filled in. It ships with a later release of the app.

## 6. Order of work

1. Landing page, live, with a link to GitHub Issues where the board will be.
2. Database, access rules and their tests.
3. List, Post page, writing, Votes, Comments.
4. The Owner's tools and the daily job.
5. The button in the app.

Step 1 needs nothing from the owner. Before the board goes live, anonymous sign-ins must be switched on in Supabase and the Owner's password account made there.

## 7. Left out

English, a roadmap page, images in Posts, email notices, accounts, kinds of Post, Duplicates, nested Comments, donations.
