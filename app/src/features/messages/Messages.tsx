import { MessageCircle, Send, Trash2 } from "lucide-react"
import { type FormEvent, useState } from "react"

import { Button } from "@shadcn/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@shadcn/card"
import { Input } from "@shadcn/input"
import { ScrollArea } from "@shadcn/scroll-area"

import { useBluetooth } from "@features/bluetooth/BluetoothProvider"
import { MessageBubble } from "./MessageBubble"

const quickMessages = [
  { label: "Hola", text: (name: string) => `Hola ${name}!` },
  { label: "Mi nombre", text: (name: string) => `Mi nombre es ${name}` },
  { label: "¿Listo?", text: (name: string) => `Estas listo ${name}?` },
  { label: "¡Bien!", text: (name: string) => `Buen trabajo ${name}!` },
  { label: "Gladiador", text: () => "Kubi alcanzara su uptime en este release!" },
]

export const Messages = () => {
  const { connected, deviceName, messages, sendMessage, clearMessages } = useBluetooth()

  const [message, setMessage] = useState("")
  const [sending, setSending] = useState(false)

  const send = async (text: string, clearInput: boolean) => {
    if (!text || !connected || sending) return

    setSending(true)

    try {
      const success = await sendMessage(text)
      if (success && clearInput) setMessage("")
    } finally {
      setSending(false)
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void send(message.trim(), true)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div>
            <CardTitle>Mensajes</CardTitle>
            <CardDescription className="mt-1">Envía texto a la pantalla de Kubi.</CardDescription>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={messages.length === 0}
            onClick={clearMessages}
          >
            <Trash2 aria-hidden="true" />
            Limpiar
          </Button>
        </div>
      </CardHeader>

      <CardContent className="gap-4">
        <ScrollArea className="h-60 rounded-xl border bg-muted/60 p-3 sm:p-4">
          {messages.length === 0 ? (
            <div className="flex h-52 flex-col items-center justify-center gap-2.5 text-center text-muted-foreground">
              <MessageCircle aria-hidden="true" className="size-6" strokeWidth={1.6} />
              <p>Aún no hay mensajes.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                />
              ))}
            </div>
          )}
        </ScrollArea>

        <form onSubmit={handleSubmit} className="flex min-w-0 gap-2">
          <Input
            aria-label="Mensaje para Kubi"
            value={message}
            maxLength={100}
            disabled={!connected || sending}
            className="h-11 min-w-0"
            placeholder={
              connected
                ? "Escribe un mensaje para Kubi..."
                : "Conecta a Kubi para enviar mensajes"
            }
            onChange={(event) => setMessage(event.target.value)}
          />

          <Button
            type="submit"
            className="h-11 px-3"
            disabled={!connected || sending || !message.trim()}
          >
            <Send aria-hidden="true" />
            {sending ? "Enviando…" : "Enviar"}
          </Button>
        </form>

        <div className="flex justify-end text-xs tabular-nums text-muted-foreground">{message.length}/100</div>

        <div className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">Mensajes rápidos</p>
          <div className="flex flex-wrap gap-2">
            {quickMessages.map(({ label, text }) => (
              <Button key={label} type="button" variant="outline" size="sm" className="min-h-9 bg-card"
                disabled={!connected || sending} onClick={() => void send(text(deviceName ?? "Kubi"), false)}>
                {label}
              </Button>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
