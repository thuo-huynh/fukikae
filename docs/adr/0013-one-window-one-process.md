# One window and one process

The small window, the tray and the review reminder could each have been a second window or a background service. They are not.

The small window is the main window made smaller and kept on top. A second window would need a second YouTube player, which starts the video again and loses the place, and a second copy of everything the Study screen knows.

Closing to the tray hides the window and keeps the process. The reminder is a check every half minute in that same process, so it comes only while Fukikae runs; with "open with Windows" and the tray on, that is all day. A Windows scheduled task would remind with the app closed, but it survives an uninstall of the portable version and needs its own way to read the database.

Playback pauses when the window hides, for every kind of Source: YouTube's terms do not allow its player to run in the background, and one rule is easier to learn than two.

A second start of Fukikae brings the first one's window to the front instead of opening the same database twice.
