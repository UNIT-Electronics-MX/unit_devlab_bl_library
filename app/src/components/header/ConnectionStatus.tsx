interface ConnectionStatusProps {
  connected: boolean
  connecting: boolean
  deviceName: string | null
  className?: string
}

export function ConnectionStatus({ connected, connecting, deviceName, className }: ConnectionStatusProps) {
  const status = connecting ? "Conectando…" : connected ? "Conectado" : "Sin conectar"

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
