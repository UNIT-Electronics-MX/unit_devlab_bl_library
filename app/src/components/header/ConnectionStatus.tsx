import type { BluetoothSupport } from "@services/bluetooth/support"

interface ConnectionStatusProps {
  connected: boolean
  connecting: boolean
  deviceName: string | null
  support: BluetoothSupport
  className?: string
}

const IDLE_STATUS: Record<BluetoothSupport, string> = {
  checking: "Sin conectar",
  ready: "Listo para conectar",
  off: "Sin Bluetooth",
  "brave-off": "Sin Bluetooth",
  insecure: "Sin Bluetooth",
  ios: "Sin Bluetooth",
  android: "Sin Bluetooth",
  flags: "Sin Bluetooth",
  unsupported: "Sin Bluetooth",
}

export function ConnectionStatus({ connected, connecting, deviceName, support, className }: ConnectionStatusProps) {
  const status = connecting ? "Conectando…" : connected ? "Conectado" : IDLE_STATUS[support]

  return (
    <div role="status" className={`flex min-w-0 items-center gap-2 text-xs text-muted-foreground sm:rounded-full sm:border sm:px-3 sm:py-2 ${className ?? ""}`}>
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${connected ? "bg-primary" : "bg-muted-foreground/60"}`} />
      <span className="whitespace-nowrap">{status}</span>
      {connected && deviceName && (
        <span title={deviceName} className="hidden max-w-40 truncate border-l pl-2 font-medium text-foreground md:inline">
          {deviceName}
        </span>
      )}
    </div>
  )
}
