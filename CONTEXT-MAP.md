# Context Map

## Contexts

- [App](./CONTEXT.md): the Windows app a learner studies with
- [Website](./web/CONTEXT.md): the public site that introduces the app and gathers feedback about it

## Relationships

- **Website → App**: the site offers the app's newest release for download; it never sees a learner's Library or Saved words
- **App → Website**: the app only opens the Feedback board in the browser; it sends nothing by itself
