import { Bluetooth, BluetoothOff, LoaderCircle, Unplug } from "lucide-react"

import { useBluetoothHelp } from "@hooks/useBluetoothHelp"
import { Button } from "@shadcn/button"
import { ConnectionStatus } from "@components/header/ConnectionStatus"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

export function Header() {
  const { connected, connecting, connectionFailed, deviceName, connect, disconnect } = useBluetooth()
  const { supported, warning, message } = useBluetoothHelp(connectionFailed)
  const HelpIcon = warning ? BluetoothOff : Bluetooth

  return (
    <header className="border-b bg-card">
      <div className="mx-auto grid max-w-5xl grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 px-4 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4 sm:px-6 sm:py-4">
        <span className="row-span-2 grid size-10 place-items-center rounded-xl bg-muted sm:size-11">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" aria-hidden="true" className="size-8 sm:size-9" />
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
            <Button type="button" onClick={connect} disabled={connecting || !supported} aria-describedby="bluetooth-help" className="h-11 px-3.5">
              {connecting ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Bluetooth aria-hidden="true" />}
              {connecting ? "Conectando…" : "Conectar"}
            </Button>
          )}
        </div>
        {!connected && (
          <p id="bluetooth-help" role="status"
            className={`col-span-full mt-3 flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm ${warning ? "bg-amber-50 text-amber-950" : "bg-muted text-muted-foreground"}`}>
            <HelpIcon aria-hidden="true" className="size-4 shrink-0" />
            {message}
          </p>
        )}
      </div>
    </header>
  )
}
