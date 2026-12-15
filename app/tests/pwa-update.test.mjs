import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { extname, join, relative, resolve, sep } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { chromium } from "playwright-core"

const run = promisify(execFile)
const app = fileURLToPath(new URL("../", import.meta.url))
const sitePath = "/unit_devlab_bl_library/"
const mimeTypes = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
}

async function buildNextVersion(fixture, manifest) {
  const skipped = new Set(["dist", "node_modules", "tests"])
  await cp(app, fixture, {
    recursive: true,
    filter: (file) => !skipped.has(relative(app, file).split(sep)[0]),
  })
  await symlink(join(app, "node_modules"), join(fixture, "node_modules"), "junction")
  await writeFile(join(fixture, "package.json"), JSON.stringify(manifest))
  await run(process.execPath, [join(app, "node_modules/vite/bin/vite.js"), "build"], { cwd: fixture })
}

test("Kubi activates a waiting update offline and preserves other open tabs", { timeout: 60_000 }, async () => {
  const manifest = JSON.parse(await readFile(join(app, "package.json"), "utf8"))
  const nextVersion = manifest.version.replace(/\d+$/, (patch) => String(Number(patch) + 1))
  const fixture = await mkdtemp(join(tmpdir(), "kubi-pwa-update-"))
  const currentBuild = join(app, "dist")
  let servedBuild = currentBuild
  let serveOlderShell = false
  let browser

  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, "http://localhost")
    const file = resolve(servedBuild, pathname.slice(sitePath.length) || "index.html")
    if (!pathname.startsWith(sitePath) || !file.startsWith(servedBuild + sep)) {
      response.writeHead(404).end()
      return
    }
    try {
      const source = serveOlderShell && pathname === `${sitePath}index.html`
        ? join(currentBuild, "index.html")
        : file
      const contents = await readFile(source)
      response.writeHead(200, { "Content-Type": mimeTypes[extname(file)] ?? "application/octet-stream" })
      response.end(contents)
    } catch {
      response.writeHead(404).end()
    }
  })

  try {
    await buildNextVersion(fixture, { ...manifest, version: nextVersion })
    await new Promise((accept, reject) => {
      server.once("error", reject)
      server.listen(0, "127.0.0.1", accept)
    })
    const url = `http://127.0.0.1:${server.address().port}${sitePath}`
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" })
    const context = await browser.newContext()
    const first = await context.newPage()
    const second = await context.newPage()

    await first.goto(url)
    await first.getByText(`Versión ${manifest.version}`, { exact: true }).waitFor()
    await first.waitForFunction(() => navigator.serviceWorker.controller !== null)
    await second.goto(url)
    await second.getByText(`Versión ${manifest.version}`, { exact: true }).waitFor()
    await second.evaluate(() => { window.kubiTestTab = true })

    servedBuild = join(fixture, "dist")
    serveOlderShell = true
    const rejected = await first.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      const result = new Promise((done) => {
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing
          const stateChanged = () => {
            if (worker?.state === "installed" || worker?.state === "redundant") {
              worker.removeEventListener("statechange", stateChanged)
              done(worker.state)
            }
          }
          worker?.addEventListener("statechange", stateChanged)
          stateChanged()
        }, { once: true })
      })
      await registration.update()
      return result
    })
    assert.equal(rejected, "redundant", "The update accepted an index from the previous build")
    await first.getByText(`Versión ${manifest.version}`, { exact: true }).waitFor()

    serveOlderShell = false
    await first.evaluate(async () => (await navigator.serviceWorker.ready).update())
    await first.getByText(`Versión ${nextVersion} disponible`, { exact: true }).waitFor()
    assert.equal(await first.getByText(`Versión ${manifest.version}`, { exact: true }).count(), 1)

    await context.setOffline(true)
    await first.getByRole("button", { name: "Actualizar app" }).click()
    await first.getByText(`Versión ${nextVersion}`, { exact: true }).waitFor()
    await first.getByRole("heading", { name: "Emociones" }).waitFor()
    assert(await second.evaluate(() => window.kubiTestTab), "Accepting an update reloaded another tab")
    await second.getByText(`Versión ${manifest.version}`, { exact: true }).waitFor()
    await second.getByRole("button", { name: "Vista 3D" }).click()
    await second.getByRole("heading", { name: "Kubi en 3D" }).waitFor()
    await second.getByRole("button", { name: "Actualizar app" }).click()
    await second.getByText(`Versión ${nextVersion}`, { exact: true }).waitFor()
  } finally {
    await browser?.close()
    if (server.listening) await new Promise((close) => server.close(close))
    await rm(fixture, { recursive: true, force: true })
  }
})
