; Up to 0.6 these came with the installer. The app downloads them now (ADR 0015), so an upgrade
; must not leave 400 MB of old copies behind.
!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\ffmpeg.exe"
  Delete "$INSTDIR\ffprobe.exe"
  Delete "$INSTDIR\yt-dlp.exe"
  Delete "$INSTDIR\pdfium.dll"
  Delete "$INSTDIR\dict.sqlite"
  ; Up to 0.7, for a translation model that is gone (ADR 0014).
  Delete "$INSTDIR\onnxruntime.dll"
!macroend
