import { Angry, Bluetooth, Check, Cloud, Compass, Eye, LoaderCircle, Moon, Smile, Sparkles } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@shadcn/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shadcn/card"
import { useBluetooth } from "@features/bluetooth/BluetoothProvider"

const EMOTIONS = [
    { command: "happy", label: "Feliz", icon: Smile },
    { command: "sleepy", label: "Dormir", icon: Moon },
    { command: "surprised", label: "Sorpresa", icon: Sparkles },
    { command: "wink", label: "Guiño", icon: Eye },
    { command: "vomit", label: "Mareado", icon: Cloud },
    { command: "angry", label: "Enojo", icon: Angry },
] as const

type EmotionCommand = typeof EMOTIONS[number]["command"]

const isEmotionCommand = (value: string): value is EmotionCommand =>
    EMOTIONS.some(({ command }) => command === value)

export const EmotionsView = () => {
    const { connected, currentEmotion, motionAutoEnabled, motionAutoError, sendCommand, toggleMotionAuto } = useBluetooth()
    const [selectedEmotion, setSelectedEmotion] = useState<EmotionCommand | null>(null)
    const [pendingCommand, setPendingCommand] = useState<string | null>(null)

    useEffect(() => {
        if (currentEmotion && isEmotionCommand(currentEmotion)) setSelectedEmotion(currentEmotion)
    }, [currentEmotion])

    const handleEmotion = async (command: EmotionCommand) => {
        if (!connected || pendingCommand) return

        setPendingCommand(command)

        try {
            const success = await sendCommand(command)
            if (success) setSelectedEmotion(command)
        } finally {
            setPendingCommand(null)
        }
    }

    const handleMotionAuto = async () => {
        if (!connected || pendingCommand) return

        setPendingCommand("motion-auto")

        try {
            await toggleMotionAuto()
        } finally {
            setPendingCommand(null)
        }
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>Emociones</CardTitle>
                <CardDescription>Elige una expresión para la pantalla de Kubi.</CardDescription>
            </CardHeader>

            <CardContent className="gap-4 sm:gap-5">
                {!connected && (
                    <p className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground" role="status">
                        <Bluetooth aria-hidden="true" className="size-4 shrink-0" />
                        Conecta a Kubi para usar los controles.
                    </p>
                )}

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                    {EMOTIONS.map(({ command, label, icon: Icon }) => {
                        const isActive = connected && selectedEmotion === command
                        const isLoading = pendingCommand === command

                        return (
                            <Button
                                key={command}
                                type="button"
                                variant="outline"
                                disabled={!connected || pendingCommand !== null}
                                aria-pressed={isActive}
                                onClick={() => handleEmotion(command)}
                                className="h-auto min-h-20 justify-start gap-2.5 rounded-xl bg-card px-2.5 py-3 text-left shadow-none disabled:text-muted-foreground disabled:opacity-100 aria-pressed:border-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground sm:gap-3 sm:px-4"
                            >
                                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-primary sm:size-10">
                                    {isLoading ? <LoaderCircle aria-hidden="true" className="size-5 animate-spin" /> : <Icon aria-hidden="true" className="size-5" strokeWidth={1.7} />}
                                </span>
                                <span>{label}</span>
                                {isActive && <Check aria-hidden="true" className="ml-auto hidden size-4 lg:block" />}
                            </Button>
                        )
                    })}
                </div>

                <div className="flex items-center justify-between gap-3 border-t pt-4 sm:pt-5">
                    <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-primary sm:size-10">
                            <Compass aria-hidden="true" className="size-5" strokeWidth={1.7} />
                        </span>
                        <div>
                            <p className="font-medium">Auto IMU</p>
                            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">Cambia la expresión al mover a Kubi.</p>
                        </div>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={!connected || pendingCommand !== null}
                        aria-pressed={motionAutoEnabled}
                        aria-label="Auto IMU"
                        onClick={handleMotionAuto}
                        className="h-11 shrink-0 bg-card px-3 aria-pressed:border-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground"
                    >
                        {pendingCommand === "motion-auto" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
                        {motionAutoEnabled ? "Desactivar" : "Activar"}
                    </Button>
                </div>
                {motionAutoError && <p role="status" className="text-sm text-destructive">{motionAutoError}</p>}
            </CardContent>
        </Card>
    )
}
