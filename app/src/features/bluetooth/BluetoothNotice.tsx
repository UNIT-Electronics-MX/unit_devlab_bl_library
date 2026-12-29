import { useState } from "react"
import { Check, Copy, TriangleAlert } from "lucide-react"

import { Button } from "@shadcn/button"
import { bluetoothFlags, type BluetoothSupport, type ConnectionFailure } from "@services/bluetooth/support"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

interface Notice {
  title: string
  text: string
  flags?: boolean
  recheck?: boolean
}

const SUPPORT: Partial<Record<BluetoothSupport, Notice>> = {
  off: {
    title: "No hay Bluetooth activo en este equipo",
    text: "Enciende el Bluetooth en los ajustes. Si tu equipo no tiene, usa un adaptador USB Bluetooth o abre esta página en un teléfono Android.",
    recheck: true,
  },
  "brave-off": {
    title: "Brave no puede usar el Bluetooth",
    text: "Enciende el Bluetooth del equipo. Si ya lo está, copia lo de abajo en la barra de direcciones, elige Enabled y reinicia Brave.",
    flags: true,
    recheck: true,
  },
  flags: {
    title: "Tu navegador tiene desactivado el Bluetooth web",
    text: "Para activarlo, copia lo de abajo en la barra de direcciones de una pestaña nueva, elige Enabled y reinicia el navegador.",
    flags: true,
  },
  insecure: {
    title: "Esta dirección no permite usar Bluetooth",
    text: "Abre la app con una dirección que empiece por https://.",
  },
  ios: {
    title: "Este navegador no puede conectarse a Kubi",
    text: "En iPhone y iPad, Safari y Chrome no permiten Bluetooth desde una página. Usa un teléfono Android o una computadora con Chrome o Edge.",
  },
  android: {
    title: "Este navegador no puede conectarse a Kubi",
    text: "Abre esta página en Chrome. Si llegaste desde otra app, usa su menú para abrirla en el navegador.",
  },
  unsupported: {
    title: "Este navegador no puede conectarse a Kubi",
    text: "Abre esta página en Chrome o Edge, en una computadora o en un teléfono Android.",
  },
}

const FAILURE: Record<ConnectionFailure, Notice> = {
  cancelled: {
    title: "No elegiste ningún Kubi",
    text: "Pulsa Conectar y elige el tuyo en la lista. Si no aparece, comprueba que esté encendido y cerca, y que no esté conectado a otro equipo.",
  },
  permission: {
    title: "El navegador no tiene permiso para usar Bluetooth",
    text: "Permite Bluetooth o Dispositivos cercanos al navegador en los ajustes del equipo y pulsa Conectar otra vez. En Android antiguo, permite también la ubicación.",
  },
  off: {
    title: "No hay Bluetooth activo en este equipo",
    text: "Enciende el Bluetooth en los ajustes y pulsa Conectar otra vez.",
  },
  device: {
    title: "No se pudo conectar con Kubi",
    text: "Acércalo, pulsa su botón RESET y vuelve a intentarlo. Comprueba también que no esté conectado a otro equipo.",
  },
}

function FlagAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      // La dirección queda visible y se puede seleccionar a mano.
    }
  }

  return (
    <li className="flex items-center justify-between gap-2 rounded-lg bg-muted py-1 pr-1 pl-3">
      <code className="min-w-0 text-xs break-all select-all">{address}</code>
      <Button type="button" variant="ghost" className="h-11 shrink-0 px-3" onClick={() => void copy()} aria-label={`Copiar ${address}`}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copiada" : "Copiar"}
      </Button>
    </li>
  )
}

export function BluetoothNotice() {
  const { connected, connecting, support, checkSupport, failure } = useBluetooth()

  if (connected || connecting) return null
  const notice = SUPPORT[support] ?? (failure && FAILURE[failure])
  if (!notice) return null

  return (
    <section role="status" className="mb-5 flex gap-3 rounded-xl border bg-card p-4">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" strokeWidth={1.8} />
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="text-sm font-semibold">{notice.title}</h2>
        <p className="max-w-prose text-sm text-muted-foreground">{notice.text}</p>
        {notice.flags && (
          <ul className="max-w-xl space-y-2">
            {bluetoothFlags().map((address) => <FlagAddress key={address} address={address} />)}
          </ul>
        )}
        {notice.flags && bluetoothFlags().length > 1 && (
          <p className="text-sm text-muted-foreground">Hay que activar las dos opciones.</p>
        )}
        {notice.recheck && (
          <Button type="button" variant="outline" className="h-11 bg-card" onClick={() => void checkSupport()}>
            Volver a comprobar
          </Button>
        )}
      </div>
    </section>
  )
}
