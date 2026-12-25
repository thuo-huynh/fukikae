# Re-encode videos the window cannot play

WebView2 plays HEVC only with an extension from the Microsoft Store, which would be one more thing to install. Until 0.4.2 such videos were refused.

A local video whose codec cannot play is now added at once, studied as usual, and converted in the background to an H.264 copy (at most 1080p, 8-bit) in the app's cache. The Source plays the copy when it is done. The learner's file is never changed, and the copy goes when the last Source using it is removed.

The bundled ffmpeg is the LGPL build, so the encoder is OpenH264 rather than x264: larger files for the same quality, but no GPL obligations. It runs on the CPU, so a long film takes a while; hardware encoders are left for later because they differ from one PC to the next. HDR video is not tone-mapped and can look washed out.
