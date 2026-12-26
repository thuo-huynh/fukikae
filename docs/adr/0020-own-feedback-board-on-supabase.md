# Our own feedback board, on Supabase

The website (`web/`, Next.js on Vercel) has a Feedback board. We build it ourselves and keep its data and sign-in in Supabase, so that it looks like the app, is in Vietnamese, and belongs to us. This does not touch ADR 0001: the board belongs to the website, and the app only opens it in the browser.

## Considered

- GitHub Discussions: free and nothing to build, but people learning Japanese rarely have a GitHub account.
- Fider, hosted: Votes, Comments and Statuses ready made, but its own look and address, and a limit of about 250 Posts on the free plan.
- Posting without signing in: fewer steps, but Votes mean nothing when one person can cast many, and spam has no author to stop.
- Neon with our own sign-in: never pauses, but sign-in and access rules become our code.

## Consequences

- A free Supabase project pauses after a week with little activity. A daily job reads from the database to keep it awake. That is not a guarantee, so the landing page must never depend on the database, and the board says so plainly when it cannot be reached.
- The free plan allows two active projects.
- Signing in needs a Google OAuth client that only the Owner can create.
