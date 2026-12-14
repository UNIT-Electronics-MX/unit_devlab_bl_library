import { Clock3, RefreshCw } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@shadcn/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shadcn/card"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

const dateFormat = new Intl.DateTimeFormat("es-ES", { dateStyle: "long" })
const timeFormat = new Intl.DateTimeFormat("es-ES", { timeStyle: "medium" })

export function RTC() {
  const { connected, rtcSynced, syncRtc } = useBluetooth()
  const [now, setNow] = useState(() => new Date())
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState("")

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(interval)
  }, [])

  const synchronize = async () => {
    setSending(true)
    setFeedback("")
    try {
      const sent = await syncRtc()
      setFeedback(sent ? "Hora enviada a Kubi." : "No se pudo enviar la hora.")
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reloj RTC</CardTitle>
        <CardDescription>Ajusta el reloj de Kubi con la hora de este dispositivo.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 sm:items-center sm:gap-6">
        <div className="rounded-xl border bg-muted/60 p-4 sm:p-5">
          <p className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
            <Clock3 aria-hidden="true" className="size-4" /> Hora local
          </p>
          <p className="mt-3 text-4xl font-semibold tracking-tight tabular-nums">{timeFormat.format(now)}</p>
          <p className="mt-1 text-sm text-muted-foreground">{dateFormat.format(now)}</p>
        </div>
        <div className="space-y-2.5">
          <Button type="button" className="h-11" disabled={!connected || sending} onClick={synchronize}>
            <RefreshCw aria-hidden="true" />
            {sending ? "Enviando…" : "Sincronizar RTC"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {connected ? (feedback || (rtcSynced ? "Kubi confirmó la sincronización." : "")) : "Conecta a Kubi para sincronizar el reloj."}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}
