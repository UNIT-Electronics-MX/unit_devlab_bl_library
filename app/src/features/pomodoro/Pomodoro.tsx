import { useState } from "react"
import { Minus, Pause, Play, Plus, RotateCcw } from "lucide-react"

import { Button } from "@shadcn/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shadcn/card"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

interface DurationControlProps {
  label: string
  minutes: number
  maximum: number
  disabled: boolean
  onChange: (minutes: number) => void
}

function DurationControl({ label, minutes, maximum, disabled, onChange }: DurationControlProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border bg-card p-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">{minutes} min</p>
      </div>
      <div className="flex items-center gap-1">
        <Button type="button" variant="outline" size="icon" aria-label={`Reducir ${label.toLowerCase()}`}
          disabled={disabled || minutes <= 1} onClick={() => onChange(minutes - 1)}>
          <Minus aria-hidden="true" />
        </Button>
        <Button type="button" variant="outline" size="icon" aria-label={`Aumentar ${label.toLowerCase()}`}
          disabled={disabled || minutes >= maximum} onClick={() => onChange(minutes + 1)}>
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}

export function Pomodoro() {
  const { connected, pomodoro, sendCommand } = useBluetooth()
  const [workMinutes, setWorkMinutes] = useState(25)
  const [breakMinutes, setBreakMinutes] = useState(5)

  const inBreak = pomodoro.mode === "break"
  const totalSeconds = (inBreak ? breakMinutes : workMinutes) * 60
  const progress = Math.min(100, 100 * pomodoro.remainingSeconds / totalSeconds)
  const minutes = Math.floor(pomodoro.remainingSeconds / 60)
  const seconds = pomodoro.remainingSeconds % 60
  const formattedTime = [minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":")

  const control = (action: "start" | "pause" | "reset") => {
    void sendCommand(`pomodoro:${action}|${workMinutes}|${breakMinutes}`)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Pomodoro</CardTitle>
        <CardDescription>Alterna sesiones de enfoque y descanso en Kubi.</CardDescription>
      </CardHeader>

      <CardContent className="grid items-center gap-6 md:grid-cols-2">
        <div className="flex min-w-0 flex-col items-center gap-4">
          <div className="grid size-44 place-items-center rounded-full p-1.5 sm:size-48"
            style={{ background: `conic-gradient(var(--primary) ${progress}%, var(--muted) 0)` }}>
            <div className="flex size-full flex-col items-center justify-center gap-1.5 rounded-full bg-card">
              <span className="text-xs font-medium text-muted-foreground">{inBreak ? "Descanso" : "Enfoque"}</span>
              <span className="text-4xl font-semibold tracking-tight tabular-nums" role="timer">{formattedTime}</span>
              {pomodoro.running && <span className="text-xs text-muted-foreground">En curso</span>}
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" disabled={!connected || pomodoro.running} onClick={() => control("start")}>
              <Play aria-hidden="true" /> Iniciar
            </Button>
            <Button type="button" variant="outline" disabled={!connected || !pomodoro.running} onClick={() => control("pause")}>
              <Pause aria-hidden="true" /> Pausar
            </Button>
            <Button type="button" variant="outline" disabled={!connected} onClick={() => control("reset")}>
              <RotateCcw aria-hidden="true" /> Reiniciar
            </Button>
          </div>
          {!connected && <p className="text-center text-sm text-muted-foreground">Conecta a Kubi para iniciar el temporizador.</p>}
        </div>

        <div className="space-y-2 rounded-xl bg-muted p-3 sm:p-4">
          <h3 className="mb-3 text-sm font-semibold">Duración de las sesiones</h3>
          <DurationControl label="Enfoque" minutes={workMinutes} maximum={120} disabled={pomodoro.running} onChange={setWorkMinutes} />
          <DurationControl label="Descanso" minutes={breakMinutes} maximum={60} disabled={pomodoro.running} onChange={setBreakMinutes} />
        </div>
      </CardContent>
    </Card>
  )
}
