import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts.css";
import "./legacy.css";
import "./app.css";
import "./fukikae.css";
import "./base.css";
import "./shell.css";
import "./study.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
