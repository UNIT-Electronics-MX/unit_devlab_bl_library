import { ChevronDown } from "lucide-react"

import { Button } from "@shadcn/button"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

export function BluetoothLogPanel() {
  const { logs, clearLogs } = useBluetooth()

  return (
    <details className="group min-w-0 open:basis-full">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-sm px-1 text-sm hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
        Registro Bluetooth
      </summary>
      <div className="space-y-2 rounded-xl border bg-card p-3">
        {logs.length === 0 ? (
          <p className="text-sm">Aún no hay actividad Bluetooth.</p>
        ) : (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={clearLogs}>Limpiar registro</Button>
            <ul className="max-h-48 space-y-1 overflow-auto wrap-anywhere font-mono text-xs">
              {logs.map(({ id, timestamp, type, message }) => (
                <li key={id} className={type === "error" ? "text-destructive" : "text-muted-foreground"}>
                  <time dateTime={timestamp.toISOString()}>{timestamp.toLocaleTimeString("es-ES")}</time> {message}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  )
}
