import { Box, Clock3, CloudSun, Gamepad2, MessageCircle, Smile, Timer } from "lucide-react"

import { Button } from "@shadcn/button"
import type { AppModes } from "@models/navigation"

interface Props {
  activeView: AppModes
  onViewChange: (view: AppModes) => void
}

const views = [
  { id: "emociones", label: "Emociones", icon: Smile },
  { id: "mensajes", label: "Mensajes", icon: MessageCircle },
  { id: "clima", label: "Clima", icon: CloudSun },
  { id: "pomodoro", label: "Pomodoro", icon: Timer },
  { id: "rtc", label: "Reloj RTC", icon: Clock3 },
  { id: "vista-3d", label: "Vista 3D", icon: Box },
  { id: "juegos", label: "Juegos", icon: Gamepad2 },
] satisfies Array<{ id: AppModes; label: string; icon: typeof Smile }>

export function Menu({ activeView, onViewChange }: Props) {
  return (
    <nav aria-label="Funciones de Kubi" className="grid grid-cols-[1.15fr_1fr_0.8fr_1.15fr] gap-1 rounded-xl border bg-card p-1.5 sm:grid-cols-4 md:grid-cols-7">
      {views.map(({ id, label, icon: Icon }) => (
        <Button
          key={id}
          type="button"
          aria-pressed={activeView === id}
          variant="ghost"
          className="h-12 min-w-0 flex-col gap-1 px-1 text-xs text-muted-foreground last:col-span-2 hover:text-foreground aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:font-semibold aria-pressed:text-accent-foreground md:last:col-span-1 lg:h-11 lg:flex-row lg:gap-2 lg:px-2 lg:text-sm"
          onClick={() => onViewChange(id)}
        >
          <Icon aria-hidden="true" strokeWidth={1.8} />
          {label}
        </Button>
      ))}
    </nav>
  )
}
