// The background of last time, before anything else loads, so the window never flashes white.
// The choice itself lives in the database; this is only a copy for the first frame.
try {
  const last = JSON.parse(localStorage.getItem("fukikae:first-paint"));
  document.documentElement.style.background = last.bg;
  document.documentElement.style.colorScheme = last.scheme;
} catch {
  document.documentElement.style.background = "#0B0A0E";
}
