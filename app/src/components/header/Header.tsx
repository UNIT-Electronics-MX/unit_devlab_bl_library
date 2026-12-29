import { Bluetooth, BookOpen, Bot, LoaderCircle, Unplug } from "lucide-react"

import { Button } from "@shadcn/button"
import { ConnectionStatus } from "@components/header/ConnectionStatus"
import { guideUrl } from "@lib/constants"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

export function Header() {
  const { connected, connecting, deviceName, support, failure, connect, disconnect } = useBluetooth()

  // Con el Bluetooth apagado se puede intentar: el navegador explica cómo encenderlo.
  const canConnect = support === "ready" || support === "off" || support === "brave-off"

  return (
    <header className="border-b bg-card">
      <div className="mx-auto grid max-w-5xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4 sm:px-6 sm:py-4">
        <span className="row-span-2 grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground sm:size-11">
          <Bot aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>

        <div className="sm:row-span-2">
          <div className="flex items-center gap-2">
            <h1 className="text-xl leading-tight font-semibold tracking-tight">Kubi</h1>
            <a
              href={guideUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Abrir la guía de armado de Kubi"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-accent-foreground underline-offset-4 hover:bg-accent hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <BookOpen aria-hidden="true" className="size-4" strokeWidth={1.8} />
              Guía
            </a>
          </div>
          <p className="hidden text-xs text-muted-foreground sm:block">Control Bluetooth</p>
        </div>

        <ConnectionStatus
          connected={connected}
          connecting={connecting}
          deviceName={deviceName}
          support={support === "ready" && (failure === "off" || failure === "permission") ? "off" : support}
          className="col-start-2 row-start-2 sm:col-start-3 sm:row-span-2 sm:row-start-1"
        />

        <div className="col-start-3 row-span-2 row-start-1 sm:col-start-4">
          {connected ? (
            <Button type="button" variant="outline" onClick={disconnect} className="h-11 px-3.5">
              <Unplug aria-hidden="true" />
              Desconectar
            </Button>
          ) : (
            <Button type="button" onClick={connect} disabled={connecting || !canConnect} className="h-11 px-3.5">
              {connecting ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bluetooth aria-hidden="true" />}
              {connecting ? "Conectando…" : "Conectar"}
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}
