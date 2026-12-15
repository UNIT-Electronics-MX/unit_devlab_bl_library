import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from "react"

import type { Message } from "@models/message"
import { PulsarC6BLE } from "@services/bluetooth/PulsarBLE"
import { gameIds, parseGameState, type GameId, type GameState } from "@features/games/gameProtocol"

type GameImu = "on" | "off" | "center"

type LogType = "info" | "ok" | "warn" | "error"

export interface BluetoothLog {
  id: number
  message: string
  type: LogType
  timestamp: Date
}

export interface PomodoroState {
  remainingSeconds: number
  mode: "work" | "break"
  running: boolean
}

interface BluetoothContextValue {
  connected: boolean
  connecting: boolean
  connectionFailed: boolean
  deviceName: string | null

  currentEmotion: string | null
  currentAction: string | null
  motionAutoEnabled: boolean
  motionAutoError: string | null
  rtcSynced: boolean
  gameState: GameState | null
  requestedGame: GameId | null
  gameUnsupported: boolean
  gameImu: GameImu | null
  gameError: string | null

  pomodoro: PomodoroState
  messages: Message[]
  logs: BluetoothLog[]

  connect: () => Promise<void>
  disconnect: () => void

  readGameResponse: () => Promise<void>
  sendCommand: (command: string) => Promise<boolean>
  sendMessage: (text: string) => Promise<boolean>
  toggleMotionAuto: () => Promise<void>
  syncRtc: () => Promise<boolean>

  clearMessages: () => void
  clearLogs: () => void
}

const BluetoothContext = createContext<BluetoothContextValue | undefined>(
  undefined
)

const DEFAULT_POMODORO: PomodoroState = {
  remainingSeconds: 25 * 60,
  mode: "work",
  running: false,
}

function rtcCommand(now: Date) {
  const twoDigits = (value: number) => String(value).padStart(2, "0")
  const fields = [now.getHours(), now.getMinutes(), now.getDate(), now.getMonth() + 1].map(twoDigits)
  const weekday = now.toLocaleDateString("es-ES", { weekday: "long" })
  return `datetime:${[...fields, now.getFullYear(), weekday].join("|")}`
}

export function BluetoothProvider({ children }: PropsWithChildren) {
  const robotRef = useRef<PulsarC6BLE | null>(null)
  const nextLogId = useRef(0)
  const attemptedRtcSync = useRef(false)

  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [connectionFailed, setConnectionFailed] = useState(false)
  const [deviceName, setDeviceName] = useState<string | null>(null)

  const [currentEmotion, setCurrentEmotion] = useState<string | null>(null)
  const [currentAction, setCurrentAction] = useState<string | null>(null)
  const [motionAutoEnabled, setMotionAutoEnabled] = useState(false)
  const [motionAutoError, setMotionAutoError] = useState<string | null>(null)
  const [rtcSynced, setRtcSynced] = useState(false)
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [requestedGame, setRequestedGame] = useState<GameId | null>(null)
  const [gameUnsupported, setGameUnsupported] = useState(false)
  const [gameImu, setGameImu] = useState<GameImu | null>(null)
  const [gameError, setGameError] = useState<string | null>(null)

  const [pomodoro, setPomodoro] = useState<PomodoroState>(DEFAULT_POMODORO)
  const [messages, setMessages] = useState<Message[]>([])
  const [logs, setLogs] = useState<BluetoothLog[]>([])

  const addLog = useCallback((message: string, type: LogType = "info") => {
    const entry = { id: nextLogId.current++, message, type, timestamp: new Date() }
    setLogs((previous) => [...previous, entry].slice(-60))
  }, [])

  const clearLogs = useCallback(() => {
    setLogs([])
  }, [])

  const addMessage = useCallback((text: string, type: Message["type"]) => {
    const newMessage: Message = {
      id: crypto.randomUUID(),
      text,
      type,
      timestamp: new Date(),
    }

    setMessages((current) => [...current, newMessage].slice(-20))
  }, [])

  const clearMessages = useCallback(() => {
    setMessages([])
  }, [])

  const resetState = useCallback(() => {
    attemptedRtcSync.current = false
    setConnected(false)
    setDeviceName(null)
    setCurrentEmotion(null)
    setCurrentAction(null)
    setMotionAutoEnabled(false)
    setMotionAutoError(null)
    setRtcSynced(false)
    setGameState(null)
    setRequestedGame(null)
    setGameUnsupported(false)
    setGameImu(null)
    setGameError(null)
    setPomodoro(DEFAULT_POMODORO)
  }, [])

  const syncRtc = useCallback(async () => {
    const robot = robotRef.current
    if (!robot || !await robot.sendCommand(rtcCommand(new Date()))) return false

    await robot.sendCommand("rtc:status")
    return true
  }, [])

  const handlePomodoroNotification = useCallback(
    (payload: string) => {
      const parts = payload.split("|")

      if (parts.length < 3) {
        addLog(`Payload Pomodoro inválido: ${payload}`, "warn")
        return
      }

      const remainingSeconds = Math.max(
        0,
        Number.parseInt(parts[0], 10) || 0
      )

      const mode: "work" | "break" =
        parts[1] === "break" ? "break" : "work"

      const running = parts[2] === "running"

      setPomodoro({
        remainingSeconds,
        mode,
        running,
      })
    },
    [addLog]
  )

  const handleNotification = useCallback(
    (data: DataView) => {
      const message = new TextDecoder().decode(data).replace(/[\0\r\n]+$/, "")

      console.log("BLE RX:", message)
      addLog(`RX: ${message}`, "info")

      // A legacy sketch's reply may be truncated to the 20-byte BLE payload.
      if (message === "ok:unknown:game:status" || message === "ok:unknown:game:stat") {
        setGameUnsupported(true)
        return
      }

      if (message.startsWith("game:imu:")) {
        const state = message.slice("game:imu:".length)
        if (state === "on" || state === "off" || state === "center") {
          setGameImu(state)
          setGameUnsupported(false)
        }
        return
      }

      if (message.startsWith("game:")) {
        const status = parseGameState(message)
        if (status) {
          setRequestedGame(null)
          setGameState(status)
          setGameUnsupported(false)
          setGameError(null)
        } else if (message === "game:busy" || message === "game:invalid") {
          setRequestedGame(null)
          setGameError(message === "game:busy" ? "Kubi está procesando otros controles." : "Kubi no reconoció el control del juego.")
        }
        return
      }

      if (message.startsWith("pomodoro:")) {
        handlePomodoroNotification(message.substring(9))
        return
      }

      if (message === "motion:auto:on") {
        setMotionAutoEnabled(true)
        setMotionAutoError(null)
        setCurrentAction("auto imu")
        addLog("Auto IMU activado", "ok")
        return
      }

      if (message === "motion:auto:off") {
        setMotionAutoEnabled(false)
        setMotionAutoError(null)
        setCurrentAction(null)
        addLog("Auto IMU desactivado", "info")
        return
      }

      if (message === "ok:imu_unavailable" || message === "ok:imu_read_failed") {
        const error = message === "ok:imu_unavailable"
          ? "Kubi no detectó el BMI270."
          : "Kubi detectó el BMI270. La lectura del sensor falló."
        setMotionAutoError(error)
        addLog(error, "error")
        return
      }

      if (message.startsWith("motion:emotion:")) {
        const emotion = message.substring(15)
        setCurrentEmotion(emotion)
        return
      }

      if (message === "rtc:sync_needed") {
        setRtcSynced(false)
        addLog("RTC requiere sincronización", "warn")
        if (!attemptedRtcSync.current) {
          attemptedRtcSync.current = true
          void syncRtc()
        }
        return
      }

      if (message === "rtc:ok") {
        setRtcSynced(true)
        addLog("RTC sincronizado", "ok")
        return
      }

      if (message.startsWith("msg:")) {
        const text = message.substring(4)

        addMessage(text, "received")
        addLog(`Mensaje recibido: ${text}`, "info")
        return
      }

      addLog(`Notificación no reconocida: ${message}`, "warn")
    },
    [addLog, addMessage, handlePomodoroNotification, syncRtc]
  )

  const readGameResponse = useCallback(async () => {
    const data = await robotRef.current?.readLatestValue()
    if (!data) return
    const reply = new TextDecoder().decode(data)
    // Other features can also update this characteristic. Never replay their messages.
    if (reply.startsWith("game:imu:") || parseGameState(reply) || reply.startsWith("ok:unknown:game:")) {
      addLog("Respuesta de juegos recuperada por lectura BLE", "info")
      handleNotification(data)
    }
  }, [addLog, handleNotification])

  const initializeRobot = useCallback(() => {
    if (robotRef.current) return robotRef.current

    const robot = new PulsarC6BLE({
      onLog: (message) => {
        addLog(message, "info")
      },

      onConnected: () => {
        const status = robot.getStatus()

        setConnected(true)
        setDeviceName(status.deviceName ?? "Pulsar C6")

        addLog(
          `Conectado a ${status.deviceName ?? "Pulsar C6"}`,
          "ok"
        )
      },

      onDisconnected: () => {
        resetState()
        addLog("Dispositivo desconectado", "warn")
      },

      onError: (message) => {
        addLog(message, "error")
      },
    })

    robotRef.current = robot

    return robot
  }, [addLog, resetState])

  const connect = useCallback(async () => {
    if (connecting || connected) return

    setConnectionFailed(false)
    setConnecting(true)
    addLog("Buscando dispositivo BLE...", "info")

    try {
      const robot = initializeRobot()
      const success = await robot.connect()

      if (!success) {
        setConnectionFailed(true)
        addLog("No fue posible establecer la conexión", "error")
        return
      }

      const status = robot.getStatus()

      setConnected(true)
      setDeviceName(status.deviceName ?? "Pulsar C6")

      const subscribed = await robot.subscribeToNotifications(
        handleNotification
      )

      if (!subscribed) {
        addLog("No fue posible suscribirse a notificaciones BLE", "warn")
      }

      await robot.sendCommand("rtc:status")
      await robot.sendCommand("pomodoro:status")
      await robot.sendCommand("motion:auto:status")

      addLog("Conexión BLE inicializada correctamente", "ok")
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Error desconocido"

      setConnectionFailed(true)
      addLog(`Error BLE: ${message}`, "error")
      resetState()
    } finally {
      setConnecting(false)
    }
  }, [
    addLog,
    connected,
    connecting,
    handleNotification,
    initializeRobot,
    resetState,
  ])

  const disconnect = useCallback(() => {
    const robot = robotRef.current

    if (!robot) return

    robot.disconnect()
    resetState()

    addLog("Desconectando dispositivo...", "info")
  }, [addLog, resetState])

  const sendCommand = useCallback(
    async (command: string): Promise<boolean> => {
      const robot = robotRef.current

      if (!robot || !connected) {
        addLog("No hay conexión BLE activa", "error")
        return false
      }

      if (command.startsWith("game:load:")) {
        // A response may arrive before the GATT write promise resolves.
        const id = gameIds.find(id => command === `game:load:${id}`)
        setRequestedGame(id ?? null)
        setGameError(null)
        const sent = await robot.sendCommand(command)
        if (!sent) setRequestedGame(null)
        return sent
      }
      if (command === "game:exit") setRequestedGame(null)
      return robot.sendCommand(command)
    },
    [addLog, connected]
  )

  const sendMessage = useCallback(
    async (text: string): Promise<boolean> => {
      const cleanMessage = text.trim()

      if (!cleanMessage) return false

      const success = await sendCommand(`msg:${cleanMessage}`)

      if (success) {
        addMessage(cleanMessage, "sent")
      }

      return success
    },
    [addMessage, sendCommand]
  )

  const toggleMotionAuto = useCallback(async () => {
    const command = motionAutoEnabled
      ? "motion:auto:off"
      : "motion:auto:on"

    setMotionAutoError(null)
    if (!await sendCommand(command)) {
      setMotionAutoError("No se pudo enviar el comando Auto IMU.")
    }
  }, [motionAutoEnabled, sendCommand])

  const value = useMemo<BluetoothContextValue>(
    () => ({
      connected,
      connecting,
      connectionFailed,
      deviceName,

      currentEmotion,
      currentAction,
      motionAutoEnabled,
      motionAutoError,
      rtcSynced,
      gameState,
      requestedGame,
      gameUnsupported,
      gameImu,
      gameError,

      pomodoro,
      messages,
      logs,

      connect,
      disconnect,

      readGameResponse,
      sendCommand,
      sendMessage,
      toggleMotionAuto,
      syncRtc,

      clearMessages,
      clearLogs,
    }),
    [
      connected,
      connecting,
      connectionFailed,
      deviceName,

      currentEmotion,
      currentAction,
      motionAutoEnabled,
      motionAutoError,
      rtcSynced,
      gameState,
      requestedGame,
      gameUnsupported,
      gameImu,
      gameError,

      pomodoro,
      messages,
      logs,

      connect,
      disconnect,

      readGameResponse,
      sendCommand,
      sendMessage,
      toggleMotionAuto,
      syncRtc,

      clearMessages,
      clearLogs,
    ]
  )

  return (
    <BluetoothContext.Provider value={value}>
      {children}
    </BluetoothContext.Provider>
  )
}

export function useBluetooth() {
  const context = useContext(BluetoothContext)

  if (!context) {
    throw new Error(
      "useBluetooth debe utilizarse dentro de BluetoothProvider"
    )
  }

  return context
}
