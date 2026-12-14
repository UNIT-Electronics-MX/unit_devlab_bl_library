import { Bluetooth, Bot, LoaderCircle, Unplug } from "lucide-react"

import { Button } from "@shadcn/button"
import { ConnectionStatus } from "@components/header/ConnectionStatus"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

export function Header() {
  const { connected, connecting, deviceName, connect, disconnect } = useBluetooth()

  return (
    <header className="border-b bg-card">
      <div className="mx-auto grid max-w-5xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4 sm:px-6 sm:py-4">
        <span className="row-span-2 grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground sm:size-11">
          <Bot aria-hidden="true" className="size-6" strokeWidth={1.7} />
        </span>

        <div className="sm:row-span-2">
          <h1 className="text-xl leading-tight font-semibold tracking-tight">Kubi</h1>
          <p className="hidden text-xs text-muted-foreground sm:block">Control Bluetooth</p>
        </div>

        <ConnectionStatus
          connected={connected}
          connecting={connecting}
          deviceName={deviceName}
          className="col-start-2 row-start-2 sm:col-start-3 sm:row-span-2 sm:row-start-1"
        />

        <div className="col-start-3 row-span-2 row-start-1 sm:col-start-4">
          {connected ? (
            <Button type="button" variant="outline" onClick={disconnect} className="h-11 px-3.5">
              <Unplug aria-hidden="true" />
              Desconectar
            </Button>
          ) : (
            <Button type="button" onClick={connect} disabled={connecting} className="h-11 px-3.5">
              {connecting ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bluetooth aria-hidden="true" />}
              {connecting ? "Conectando…" : "Conectar"}
            </Button>
          )}
        </div>
      </div>
    </header>
  )
}
