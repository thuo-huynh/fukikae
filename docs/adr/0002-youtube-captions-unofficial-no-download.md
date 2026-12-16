> Partly superseded by ADR 0008: the audio of a video without Japanese captions is now downloaded for Whisper.

# YouTube captions through the unofficial endpoint, never download media

The official YouTube Data API only returns captions for videos the caller owns, so Japanese captions for other people's videos are read through YouTube's unofficial timed-text endpoint. Video and audio are never downloaded. YouTube plays in the embedded IFrame player. When the endpoint fails or a video has no captions, the learner drops in their own subtitle file instead. Expect this integration to break when YouTube changes and keep it isolated behind one adapter.

## Consequences

Whisper cannot run on YouTube Sources, because their audio is never downloaded. Generated captions are only for local video files.
