// The window's own buttons, drawn by the app because Windows' title bar cannot follow a theme.
// They sit in the top right corner over whichever bar a screen has; a screen without one gets a
// thin strip to drag the window by.
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState, type ReactNode } from "react";
import { errorText, inTauri } from "../api";
import { useToast } from "../ui";

const frame = (path: ReactNode) => (
  <svg viewBox="0 0 10 10" aria-hidden="true">
    {path}
  </svg>
);

export function WindowBar() {
  const toast = useToast();
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (!inTauri) return;
    let gone = false;
    const look = () => void getCurrentWindow().isMaximized().then((m) => !gone && setMaximized(m), () => {});
    look();
    const off = getCurrentWindow().onResized(look);
    return () => {
      gone = true;
      off.then((f) => f());
    };
  }, []);

  const button = (name: string, act: "minimize" | "toggleMaximize" | "close", icon: ReactNode) => (
    <button className={`win-btn${act === "close" ? " win-close" : ""}`} type="button" aria-label={name} title={name} onClick={() => inTauri && getCurrentWindow()[act]().catch((e) => toast(errorText(e)))}>
      {frame(icon)}
    </button>
  );
  return (
    <>
      <div className="window-strip" data-tauri-drag-region="deep">
        Fukikae
      </div>
      <div className="window-buttons" role="group" aria-label="Cửa sổ">
        {button("Thu nhỏ xuống thanh tác vụ", "minimize", <path d="M0 5h10" />)}
        {maximized
          ? button("Khôi phục kích thước", "toggleMaximize", <path d="M.5 2.5h7v7h-7zM2.5 2.5v-2h7v7h-2" />)
          : button("Phóng to cửa sổ", "toggleMaximize", <path d="M.5.5h9v9h-9z" />)}
        {button("Đóng", "close", <path d="M.5.5l9 9M9.5.5l-9 9" />)}
      </div>
    </>
  );
}
