import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./fonts.css";
import "./base.css";
import "./shell.css";
import "./study.css";
import "./cards.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
