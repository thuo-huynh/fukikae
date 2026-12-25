# Ship yt-dlp and use it for YouTube captions and audio

Supersedes the "Bundle yt-dlp: rejected" line of ADR 0008, and puts the adapter of ADR 0006 second.

The day 0.4.0 shipped, YouTube answered the app's `ANDROID_VR` player request with "Sign in to confirm you're not a bot" on a learner's home connection, and with "content not available" on GitHub's runners. yt-dlp's own source shows why: that client now needs a PO token for its streams, and yt-dlp has moved its no-JavaScript default to another client. Following these changes by hand would mean a Fukikae release each time YouTube moves. yt-dlp is maintained daily, is in the public domain (Unlicense), and updates itself.

## Decision

- The installer and the portable zip ship the standalone `yt-dlp.exe` next to `Fukikae.exe`.
- The app runs a copy in its data folder (`tools/yt-dlp.exe`), so `yt-dlp -U` can update it without admin rights. A newer `yt-dlp.exe` shipped with an app update replaces that copy.
- Captions: `yt-dlp -J` picks the tracks (a manual Japanese track first, else YouTube's recognition of the original audio, `ja-orig`; Vietnamese only when it is a real track), then a second run writes them as json3, which the app reads and deletes.
- Audio: `-f "ba[ext=m4a]/ba"`, the audio stream only, never the video.
- When yt-dlp fails because YouTube refused or changed something, the app updates yt-dlp once per run and tries again.
- The built-in InnerTube adapter stays as the fallback when yt-dlp is missing (development, or a portable folder without it).

## Consequences

- About 18 MB more in the download. Antivirus programs sometimes flag PyInstaller builds like `yt-dlp.exe`.
- yt-dlp without a JavaScript runtime has fewer formats; audio-only m4a is among them. Shipping Deno is not worth 100 MB for this.
- It can still fail on networks YouTube distrusts; the learner then sees YouTube's reason and can drop a subtitle file.
- When YouTube limits the learner's network it answers yt-dlp with the bot check and the watch page with status 429. That is a refusal, not a network failure: the video is added without captions, with its title from YouTube's oEmbed address, and the learner is told to wait. The log keeps the reason each way gave.
