# Tauri 2 shell, Rust core, one SQLite file

The app is a Tauri 2 desktop app. All domain logic (subtitle parsing, alignment, tokenizing, grammar roles, scheduling, dictation scoring) lives in a Rust core crate with no UI or Tauri dependency, and a React + TypeScript webview only renders and calls commands. All learner data sits in one SQLite file. We chose this over Electron for a small install and native speed for the offline models, which are all Rust or C++ libraries. The cost is the WebView2 media limits (no .mkv, see spec) and YouTube's embed rules inside a non-http origin.
