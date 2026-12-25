# The installer's window is drawn by a small NSIS plugin

The learner asked for a setup window that looks like their music app Kumo instead of Windows' grey wizard, which also asked whether to uninstall the old version first. Kumo already has one (its ADR 0032, MIT, same author), so Fukikae takes it over.

NSIS still does all the work, as Tauri packs it. `app/installer/ui` (`fukikae_setup.dll`, Rust, 32-bit like NSIS) covers its dialog with our own screens, and `app/installer/installer.nsi` says which screen holds what. Buttons, boxes and the bar are Windows' own controls drawn over, so the keyboard and screen readers work. The first install follows Windows' dark or light mode, in the colours of the themes Đêm and Ngày. Later ones wear the learner's own: the page works out the colours of both chosen themes (`installerColors` in `ui/src/themes.ts`) and the app leaves them in `installer-theme.ini` beside the Library. A file that is missing, damaged or hard to read counts as none. The picture on it is the icon of the program itself, so a new app icon needs no change here.

The `.msi` keeps the look Windows gives it: that is drawn by Windows Installer, not by us. `setup.exe` over an `.msi` install removes that one first, because two would share one Library. Windows asks for an administrator then, so a silent install leaves the `.msi` one alone.

## Considered

- Only NSIS and its own controls: no round corners, no focus ring, and labels as plain boxes on the glow.
- A web page as the installer: needs WebView2, which the installer itself may have to bring.

## Consequences

- `scripts/prepare-release.sh` builds the plugin, with the Rust target `i686-pc-windows-msvc`. It adds about 0.3 MB.
- `installer.nsi` is a copy of the one in tauri-bundler 2.11.1 (tauri-cli 2.13.1). When `@tauri-apps/cli` moves, compare `installer.nsi` and `includes/` of the old and new tauri-bundler, and bring over changes to files, registry, WebView2, shortcuts, command line and `{{…}}` values. What the template leaves out stops the build if the configuration ever asks for it.
- NSIS cannot take back what it gave up on, so "Thử lại" on the error screen starts the installer again.
- The fonts are cut from Bricolage Grotesque and JetBrains Mono (SIL Open Font License) by `scripts/gen_installer_fonts.py`.
- The "Installer window" workflow installs, updates and uninstalls a pretend Fukikae and keeps pictures of the screens. The plugin is not signed, like the installer.
