# Torii outside, Fukikae inside

On 2026-12-25 the learner renamed the app from Fukikae (吹替) to Torii (鳥居), after the gate in its icon. Everything one reads says Torii: the window, tray, notifications, installers, shortcuts, file names of releases, README.

What nobody reads keeps the old name, because the learner's data and updates hang on it:

- The identifier `app.fukikae.desktop`, and so `%APPDATA%\app.fukikae.desktop` with the Library, saved words, settings and Models, and `fukikae.sqlite` in it. The portable copy uses the same folder.
- `fukikae.exe`: a shortcut pinned to the taskbar goes on working. (The portable copy's is `Torii.exe`.)
- The crates and the `FUKIKAE_*` variables of the build and tests, except `TORII_PDFIUM`, which the README names.

One app must be left after an update, so:

- `setup.exe` still registers itself under `Uninstall\Fukikae` and updates in the folder it finds, which stays `…\Fukikae`. A new install goes to `…\Torii`. It renames the shortcuts that are there.
- The `.msi` has the upgrade code Tauri worked out from the old name, written down in `tauri.release.conf.json`. It must never change. An update by it leaves the shortcuts of the version before, so `old-name.wxs` removes those of the old name.
- `setup.exe` over an `.msi` install looks for both names.
- The app takes away the old "start with Windows" entry when it starts, and carries its log over to `torii.log`.

## Considered

- A new identifier with the data moved over: gigabytes of Models to move, and a failure halfway would cost the learner their library, for a name only seen in a folder path.

Older ADRs, tickets and release notes say Fukikae and are left as written.
