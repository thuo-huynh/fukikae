"use client";
import { useState } from "react";
import { Copy } from "./Icons";

/** What the download button becomes on a phone: the app runs only on Windows. */
export function CopyLink() {
  const [said, setSaid] = useState("");
  const send = async () => {
    const url = location.origin;
    try {
      if (navigator.share) await navigator.share({ title: "Torii", url });
      else {
        await navigator.clipboard.writeText(url);
        setSaid("Đã chép. Mở link này trên máy tính Windows nhé.");
      }
    } catch (e) {
      // Closing the share sheet is not a failure.
      if ((e as Error).name !== "AbortError") setSaid(`Không chép được. Bạn mở ${location.host} trên máy tính nhé.`);
    }
  };
  return (
    <>
      <button className="btn btn-primary lg" onClick={send}>
        <Copy /> Gửi link sang máy tính
      </button>
      <span className="small" role="status">
        {said || "Torii chạy trên Windows, chưa có bản điện thoại."}
      </span>
    </>
  );
}
