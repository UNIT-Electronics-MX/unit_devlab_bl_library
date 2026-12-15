import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { defineConfig } from "vite"
import { fileURLToPath, URL } from "node:url"

const { version: appVersion }: { version: string } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8")
)
const publicShell = ["manifest.json", "favicon.svg", "icon-192.png", "icon-512.png"]

export default defineConfig({
  base: "./",
  define: { __KUBI_APP_VERSION__: JSON.stringify(appVersion) },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "kubi-service-worker",
      apply: "build",
      enforce: "post",
      generateBundle(_, bundle) {
        const assets = Object.keys(bundle).filter((file) => file.startsWith("assets/")).sort()
        const entry = Object.values(bundle).find((file) => file.type === "chunk" && file.isEntry)
        if (!entry) throw new Error("The Kubi service worker needs an app entry point.")

        const worker = readFileSync(new URL("./service-worker.js", import.meta.url), "utf8")
        const hash = createHash("sha256").update(JSON.stringify([appVersion, assets, publicShell, worker]))
        hash.update(readFileSync(new URL("./index.html", import.meta.url)))
        for (const file of publicShell) {
          hash.update(readFileSync(new URL(`./public/${file}`, import.meta.url)))
        }
        const revision = hash.digest("hex").slice(0, 12)

        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: [
            `const version = ${JSON.stringify(appVersion)};`,
            `const revision = ${JSON.stringify(revision)};`,
            `const entry = ${JSON.stringify(entry.fileName)};`,
            `const assets = ${JSON.stringify(assets)};`,
            `const shell = ${JSON.stringify(["index.html", ...publicShell, ...assets])};`,
            worker,
          ].join("\n"),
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
