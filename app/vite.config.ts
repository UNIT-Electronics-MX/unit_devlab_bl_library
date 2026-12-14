import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { defineConfig } from "vite"
import { fileURLToPath, URL } from "node:url"

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "kubi-service-worker",
      apply: "build",
      enforce: "post",
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter((file) => file.startsWith("assets/")).sort()
        const revision = createHash("sha256").update(assets.join("\n")).digest("hex").slice(0, 12)
        const worker = readFileSync(new URL("./service-worker.js", import.meta.url), "utf8")

        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `const revision = ${JSON.stringify(revision)};\nconst assets = ${JSON.stringify(assets)};\n${worker}`,
        })
      },
    },
  ],

  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url)
      ),

      "@shadcn": fileURLToPath(
        new URL("./src/components/ui", import.meta.url)
      ),

      "@components": fileURLToPath(
        new URL("./src/components", import.meta.url)
      ),

      "@navigation": fileURLToPath(
        new URL("./src/navigation", import.meta.url)
      ),

      "@features": fileURLToPath(
        new URL("./src/features", import.meta.url)
      ),

      "@services": fileURLToPath(
        new URL("./src/services", import.meta.url)
      ),

      "@styles": fileURLToPath(
        new URL("./src/styles", import.meta.url)
      ),

      "@models": fileURLToPath(
        new URL("./src/types", import.meta.url)
      ),

      "@hooks": fileURLToPath(
        new URL("./src/hooks", import.meta.url)
      ),

      "@lib": fileURLToPath(
        new URL("./src/lib", import.meta.url)
      ),
    },
  },
})
