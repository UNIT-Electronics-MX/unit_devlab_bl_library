import assert from "node:assert/strict"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright-core"

test("Game controls recover from missing Bluetooth notifications", async (t) => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: "block" })
  page.setDefaultTimeout(5000)
  await page.route("https://kubi.test/**", (route) => {
    const { pathname } = new URL(route.request().url())
    return route.fulfill({ path: fileURLToPath(new URL(`../dist${pathname}`, import.meta.url)) })
  })
  await page.addInitScript(() => {
    const mode = location.search.slice(1)
    const characteristic = new EventTarget()
    const notify = (text) => {
      characteristic.value = encode(text)
      characteristic.dispatchEvent(new Event("characteristicvaluechanged"))
    }
    const encode = (text) => new DataView(new TextEncoder().encode(text).buffer)
    window.notify = notify
    window.probes = 0
    let current = ""
    Object.assign(characteristic, {
      properties: { write: true, read: true, notify: true },
      async startNotifications() {},
      async readValue() {
        return encode(mode === "read" ? "game:imu:on" : "game:status")
      },
      async writeValueWithResponse(data) {
        const command = new TextDecoder().decode(data)
        if (command.startsWith("game:load:")) {
          current = command.slice("game:load:".length)
          if (mode !== "imu") notify(`game:${current}:ready:0`)
        }
        if (command === "game:reset") notify(`game:${current}:ready:0`)
        if (command === "game:act" || command === "game:right") {
          notify(current === "oracle" ? "game:oracle:answer:0" : `game:${current}:play:1`)
        }
        if (command !== "game:status") return
        window.probes++
        if (mode === "both" || (mode === "retry" && window.probes === 2)) notify("game:idle")
        if (mode === "both" || mode === "imu") notify("game:imu:on")
        if (mode === "legacy") notify("ok:unknown:game:stat")
        if (mode === "invalid") notify("game:imu:unknown")
      },
    })
    const device = Object.assign(new EventTarget(), {
      name: "Kubi",
      gatt: {
        connected: true,
        async connect() { return this },
        async getPrimaryService() { return { getCharacteristic: async () => characteristic } },
      },
    })
    Object.defineProperty(navigator, "bluetooth", { value: { requestDevice: async () => device } })
  })

  const load = page.getByRole("button", { name: "Cargar Vuelo de Kubi" })
  const open = async mode => {
    await page.goto(`https://kubi.test/index.html?${mode}`)
    await page.getByRole("button", { name: "Conectar", exact: true }).click()
    await page.getByRole("button", { name: "Juegos", exact: true }).click()
  }
  for (const mode of ["both", "imu", "read", "retry"]) {
    await open(mode)
    await load.click()
    await page.getByRole("button", { name: "Elevar" }).waitFor()
    if (mode === "imu") {
      await page.getByText(/Sin confirmación/).waitFor()
      await page.getByRole("button", { name: "Elevar" }).click()
      await page.getByText("Puntos 1").waitFor()
    } else {
      await page.getByText("Listo para jugar").waitFor()
    }
    assert.equal(await page.evaluate(() => window.probes), mode === "retry" ? 2 : 1)
  }
  const button = name => page.getByRole("button", { name, exact: true })
  const positions = () => Promise.all(["Iniciar", "Reiniciar", "Salir del juego", "Saltar"].map(name => button(name).boundingBox()))
  for (const width of [320, 1100]) {
    await page.setViewportSize({ width, height: 800 })
    await open("both")
    await button("Cargar Salto lunar").click()
    await page.getByText("Listo para jugar").waitFor()
    await page.evaluate(() => document.fonts.ready)
    const start = await positions()
    assert(start.every(Boolean))
    await button("Iniciar").click()
    await page.getByText("Puntos 1").waitFor()
    assert.deepEqual(await positions(), start)
    await button("Saltar").click()
    await page.evaluate(() => window.notify("game:moon:over:12"))
    await page.getByText(/Fin de la partida/).waitFor()
    assert(await button("Saltar").isDisabled())
    assert.deepEqual(await positions(), start)
    await button("Reiniciar").click()
    await page.evaluate(() => window.notify("game:imu:center"))
    await page.getByText("Calibrando el acelerómetro").waitFor()
    assert.deepEqual(await positions(), start)
    await page.evaluate(() => window.notify("game:imu:on"))
    await page.getByText("Acelerómetro de Kubi activo").waitFor()
    assert.deepEqual(await positions(), start)
    await button("Cargar Oráculo de Kubi").click()
    await page.getByText(/pregunta de sí o no/).waitFor()
    await button("Consultar").click()
    await page.getByText("Sí", { exact: true }).waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await open("legacy")
  await page.getByText(/Para habilitar los juegos/).waitFor()
  assert(await load.isDisabled())
  await open("invalid")
  await page.getByRole("button", { name: "Reintentar" }).waitFor()
  assert(await load.isDisabled())
  assert.equal(await page.evaluate(() => window.probes), 2)
})
