# The installer brings only the app; it downloads its own Parts

Extends ADR 0010 from the Models to everything big the app needs, and changes "the dictionary ships with the app" (ADR 0004) and "ffmpeg and yt-dlp ship with the app" (ADR 0009, 0011).

The 0.6.0 setup.exe was 185 MB: two static copies of ffmpeg, UniDic inside `Fukikae.exe`, yt-dlp and JMdict. The learner wants the installer and the portable zip as small as they can be, with the rest arriving in the background from the first start, and to be told when something is not there yet.

UniDic, JMdict, yt-dlp, PDFium and ffmpeg are now **Parts**: entries of `crates/models/registry.json` with a pinned URL, size and sha256, downloaded before the Models (about 170 MB). Only the exe and the DLLs it cannot do without stay in the installer.

## Considered

- Our own release holding all Parts: one host, but one more thing to build, publish and keep. The upstream releases have fixed URLs, so the registry points there. JMdict comes as JSON and the app builds its SQLite file itself (two seconds, once), so nothing has to be hosted by us.
- Leaving out only ffmpeg and yt-dlp: about 75 MB, because UniDic alone is 45 MB of the compressed exe.
- The Visual C++ DLLs as a Part: impossible, the exe does not start without them.

## Consequences

- The first start needs the network even for a local video, a PDF or furigana. Pasted text and subtitles open without Words until UniDic is there.
- A feature whose Part is missing says so where it is used, and goes on by itself when the Part arrives. Opening a video, PDF or link moves its Part to the front.
- A Part cannot be removed or held. A pause made before 0.7 covers only the Models, or an upgrade would leave the app without ffmpeg.
- BtbN keeps the last FFmpeg build of a month for two years. The registry must pin one of those, never a daily build, and move on before it disappears. The Windows install workflow downloads every Part, so a dead link fails there.
- Tests read UniDic from a folder; `scripts/fetch-unidic.sh` puts it there once.
