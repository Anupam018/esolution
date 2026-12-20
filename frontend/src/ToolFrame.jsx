import React, { useMemo } from "react";

// Decode base64 -> original UTF-8 HTML text (exactly the uploaded file).
function decode(b64) {
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8").decode(bytes);
}

// Runs one original tool, untouched, in its own isolated document so its
// scripts, styles, saved details, Word/PDF export and print all behave
// exactly as they did as a stand-alone file.
export default function ToolFrame({ b64, title, active }) {
  const html = useMemo(() => decode(b64), [b64]);
  return (
    <iframe
      className="tool-frame"
      title={title}
      srcDoc={html}
      style={{ display: active ? "block" : "none" }}
    />
  );
}
