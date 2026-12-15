import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Compass, Gamepad2, Plane, Rocket, Route, Sparkles } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"

import { useBluetooth } from "@features/bluetooth/BluetoothProvider"
import { Button } from "@shadcn/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shadcn/card"
import type { GameId } from "./gameProtocol"

const games = {
  flight: { name: "Vuelo de Kubi", description: "Pulsa Elevar o Espacio para pasar entre las torres.", motion: "Inclina a Kubi unos 25° para subir y vuelve al centro antes de repetir.", action: "Elevar", icon: Plane },
  trail: { name: "Ruta de luz", description: "Usa las flechas para recoger faros sin tocar los bordes ni tu estela.", motion: "Inclina a Kubi unos 20° hacia donde quieras girar. Mantén la dirección un instante.", action: "", icon: Route },
  moon: { name: "Salto lunar", description: "Cuando veas «SALTA» en Kubi, pulsa Saltar o Espacio para esquivar la roca.", motion: "También puedes inclinar a Kubi ligeramente para saltar. Vuelve al centro antes del próximo salto.", action: "Saltar", icon: Rocket },
  oracle: { name: "Oráculo de Kubi", description: "Pulsa Consultar para recibir una respuesta al azar. Puedes preguntar «¿Hoy será mi día de suerte?»", motion: "También puedes sacudir suavemente a Kubi. Déjalo quieto entre preguntas.", action: "Consultar", icon: Sparkles },
} satisfies Record<GameId, { name: string; description: string; motion: string; action: string; icon: typeof Plane }>

const answers = ["Sí", "No", "Tal vez", "Todo apunta a sí", "Parece que no", "Pregunta más tarde"]

const directions = [
  { key: "ArrowLeft", action: "left", label: "Izquierda", icon: ArrowLeft },
  { key: "ArrowUp", action: "up", label: "Arriba", icon: ArrowUp },
  { key: "ArrowDown", action: "down", label: "Abajo", icon: ArrowDown },
  { key: "ArrowRight", action: "right", label: "Derecha", icon: ArrowRight },
] as const

function GameConnectionStatus({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-accent px-3 py-2.5 text-accent-foreground">
      <p role="status" className="flex items-center gap-2">
        <Gamepad2 aria-hidden="true" className="size-4 shrink-0" />
        {message}
      </p>
      {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry}>Reintentar</Button>}
    </div>
  )
}

const checkingGames = "Comprobando si Kubi admite juegos…"

function GameStatusProbe() {
  const { gameState, gameImu, gameUnsupported, sendCommand, readGameResponse } = useBluetooth()
  const replied = gameState !== null || gameImu !== null
  const [checkExpired, setCheckExpired] = useState(false)
  const [checkAttempt, setCheckAttempt] = useState(0)

  useEffect(() => {
    void sendCommand("game:status")
  }, [checkAttempt, sendCommand])

  useEffect(() => {
    if (replied || gameUnsupported) return
    const read = window.setTimeout(() => void readGameResponse(), 450)
    const retry = window.setTimeout(() => void sendCommand("game:status"), 1000)
    const lastRead = window.setTimeout(() => void readGameResponse(), 1550)
    const timeout = window.setTimeout(() => setCheckExpired(true), 2500)
    return () => {
      window.clearTimeout(read)
      window.clearTimeout(retry)
      window.clearTimeout(lastRead)
      window.clearTimeout(timeout)
    }
  }, [checkAttempt, replied, gameUnsupported, readGameResponse, sendCommand])

  if (replied) return null
  if (gameUnsupported) return <GameConnectionStatus message="Para habilitar los juegos, carga en Kubi el sketch actualizado kubiAdvanceAcc." />
  if (!checkExpired) return <GameConnectionStatus message={checkingGames} />

  const retry = () => {
    setCheckExpired(false)
    setCheckAttempt((attempt) => attempt + 1)
  }

  return <GameConnectionStatus message="Kubi no confirmó los juegos. Vuelve a conectar por Bluetooth y reintenta." onRetry={retry} />
}

export function Games({ visible }: { visible: boolean }) {
  const { connected, connecting, gameState, gameImu, gameUnsupported, gameError, requestedGame, readGameResponse, sendCommand } = useBluetooth()
  const wasVisible = useRef(false)
  const inFlight = useRef(false)
  const controls = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const [transportError, setTransportError] = useState(false)

  // game:status sends two notifications. Either one confirms support, but
  // only the actual game state tells us which game is running.
  const gamesAvailable = connected && !connecting && !gameUnsupported && (gameState !== null || gameImu !== null)
  const current = requestedGame
    ? { id: requestedGame, phase: "pending" as const }
    : gameState?.id ? gameState : null
  const activeId = current?.id
  const playable = current !== null && current.phase !== "over" && current.phase !== "won"

  useEffect(() => {
    if (!visible && wasVisible.current && gamesAvailable) void sendCommand("game:exit")
    wasVisible.current = visible
  }, [visible, gamesAvailable, sendCommand])

  useEffect(() => {
    if (!visible || !requestedGame || busy) return
    const read = window.setTimeout(() => void readGameResponse(), 400)
    const retry = window.setTimeout(() => void sendCommand("game:status"), 900)
    return () => {
      window.clearTimeout(read)
      window.clearTimeout(retry)
    }
  }, [visible, requestedGame, busy, readGameResponse, sendCommand])

  useEffect(() => {
    if (visible && activeId) controls.current?.focus({ preventScroll: true })
  }, [visible, activeId])

  const control = useCallback(async (action: string) => {
    if (!visible || !connected || !playable || busy || inFlight.current) return
    inFlight.current = true
    setTransportError(false)
    try {
      if (!await sendCommand(`game:${action}`)) setTransportError(true)
    } finally {
      inFlight.current = false
    }
  }, [visible, connected, playable, busy, sendCommand])

  useEffect(() => {
    if (!visible || !playable) return

    const keyDown = (event: KeyboardEvent) => {
      const target = event.target
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented ||
          (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, select, textarea")))) return

      const action = activeId === "trail"
        ? directions.find(({ key }) => key === event.key)?.action
        : (event.key === "ArrowUp" || (event.code === "Space" && !(target instanceof HTMLElement && target.closest("button, a")))) ? "act" : undefined
      if (action) {
        event.preventDefault()
        void control(action)
      }
    }
    window.addEventListener("keydown", keyDown)
    return () => window.removeEventListener("keydown", keyDown)
  }, [visible, playable, activeId, control])

  const changeGame = async (command: string) => {
    if (busy || !connected) return
    setBusy(true)
    setTransportError(false)
    try {
      if (!await sendCommand(command)) setTransportError(true)
      else if (command === "game:reset") controls.current?.focus({ preventScroll: true })
    } finally {
      setBusy(false)
    }
  }

  const oracle = activeId === "oracle"
  const canStart = playable && (oracle || current.phase === "ready" || current.phase === "pending")
  const status = !current ? "Elige un juego para cargarlo en Kubi."
    : current.phase === "pending" ? "Sin confirmación. Revisa la pantalla de Kubi."
    : current.phase === "answer" ? answers[current.value] ?? "Consulta la pantalla de Kubi."
    : current.phase === "over" ? `Fin de la partida. Puntos ${current.value}`
    : current.phase === "won" ? `Faros completos. Puntos ${current.value}`
    : current.phase === "play" ? `Puntos ${current.value}`
    : oracle ? "Piensa en una pregunta de sí o no." : "Listo para jugar"

  return (
    <Card>
      <CardHeader>
        <CardTitle>Juegos</CardTitle>
        <CardDescription>Elige un juego para cargarlo en la pantalla de Kubi.</CardDescription>
      </CardHeader>
      <CardContent className="gap-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Juegos disponibles">
          {Object.entries(games).map(([id, { name, icon: Icon }]) => {
            const selected = id === activeId
            const action = requestedGame === id ? "Reenviar" : selected ? "Cargado" : "Cargar"
            return (
              <Button key={id} type="button" variant="outline" aria-label={`${action} ${name}`}
                aria-pressed={selected} disabled={!gamesAvailable || busy || (selected && !requestedGame)}
                onClick={() => void changeGame(`game:load:${id}`)}
                className="h-20 min-w-0 flex-col gap-1 rounded-xl px-1 text-xs aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-accent-foreground sm:text-sm">
                <Icon aria-hidden="true" className="size-5" />
                <span className="font-semibold">{name}</span>
                <span className="text-xs">{action}</span>
              </Button>
            )
          })}
        </div>

        {visible && connected && (
          connecting ? <GameConnectionStatus message={checkingGames} /> : <GameStatusProbe />
        )}
        {current && (
          <section ref={controls} tabIndex={-1} aria-label="Controles del juego"
            className="grid gap-3 rounded-xl border bg-muted p-2.5 outline-none sm:p-4">
            <div className="grid grid-cols-[1fr_1fr_0.8fr] gap-1.5 sm:max-w-md sm:gap-2">
              <Button type="button" className="h-11 touch-manipulation px-1" disabled={busy || !canStart}
                onClick={() => void control(activeId === "trail" ? "right" : "act")}>
                {oracle ? "Consultar" : "Iniciar"}
              </Button>
              <Button type="button" variant="outline" className="h-11 touch-manipulation px-1"
                disabled={busy} onClick={() => void changeGame("game:reset")}>Reiniciar</Button>
              <Button type="button" variant="outline" className="h-11 px-1" aria-label="Salir del juego"
                disabled={busy} onClick={() => void changeGame("game:exit")}>Salir</Button>
            </div>
            {!oracle && (current.id === "trail" ? (
              <div className="grid grid-cols-4 gap-1.5 sm:max-w-md" aria-label="Dirección">
                {directions.map(({ action, label, icon: Icon }) => (
                  <Button key={action} type="button" variant="outline" aria-label={label}
                    disabled={busy || !playable} className="h-12 touch-manipulation" onClick={() => void control(action)}>
                    <Icon className="size-5" aria-hidden="true" />
                  </Button>
                ))}
              </div>
            ) : (
              <Button type="button" disabled={busy || !playable} className="h-12 touch-manipulation text-base sm:max-w-md"
                onClick={() => void control("act")}>
                {games[current.id].action}
              </Button>
            ))}
            <div className="min-h-20 sm:min-h-16">
              <p role="status" className="text-base font-semibold tabular-nums">{status}</p>
              <p className="mt-1 text-muted-foreground">
                {playable ? games[current.id].description : "Pulsa Reiniciar para volver a jugar."}
              </p>
            </div>
          </section>
        )}
        {(gameError || transportError) && connected && (
          <p role="status" className="text-destructive">{transportError ? "No se pudo enviar el control a Kubi." : gameError}</p>
        )}
        {gamesAvailable && (
          <div role="status" className="flex min-h-28 items-start gap-2.5 px-1 py-1 sm:min-h-20">
            <Compass aria-hidden="true" className="size-5 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">
                {gameImu === "on" ? "Acelerómetro de Kubi activo"
                  : gameImu === "center" ? "Calibrando el acelerómetro"
                  : gameImu === "off" ? "Acelerómetro sin lectura" : "Control por movimiento"}
              </p>
              <p className="mt-1 text-muted-foreground">
                {gameImu === "center" ? "Mantén a Kubi quieto un momento en la posición en la que vas a jugar."
                  : gameImu === "off" ? "El BMI270 está sin lectura. Usa los botones o el teclado."
                  : !gameImu ? "Kubi no ha confirmado el sensor. Para jugar con movimiento, carga el sketch kubiAdvanceAcc actualizado."
                  : current && playable ? games[current.id].motion : "Mantén a Kubi quieto al cargar o reiniciar para centrar el control."}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
