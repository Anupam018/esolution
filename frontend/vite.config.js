import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync } from "node:fs";

// The two original tools are embedded UNCHANGED (base64 so "</script>" inside them
// can never break the single-file build). Use `import x from "./tools/a.html?b64"`.
const b64Plugin = {
  name: "html-base64",
  enforce: "pre",
  load(id) {
    if (!id.endsWith("?b64")) return null;
    const file = id.slice(0, -4);
    const data = readFileSync(file).toString("base64");
    return `export default ${JSON.stringify(data)};`;
  },
};

export default defineConfig({
  plugins: [b64Plugin, react(), viteSingleFile()],
  build: { target: "es2019", chunkSizeWarningLimit: 4000 },
});
