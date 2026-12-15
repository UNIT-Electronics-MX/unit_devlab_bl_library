import { useEffect, useState } from "react"

export function useBluetoothHelp(connectionFailed: boolean) {
  const [unavailable, setUnavailable] = useState(false)
  const bluetooth = navigator.bluetooth
  const supported = window.isSecureContext && typeof bluetooth?.requestDevice === "function"

  useEffect(() => {
    if (!supported || typeof bluetooth.getAvailability !== "function") return

    let latest = 0
    const refresh = async () => {
      const request = ++latest
      // La consulta es orientativa. El usuario aún puede intentar conectarse.
      try {
        const available = await bluetooth.getAvailability()
        if (request === latest) setUnavailable(!available)
      } catch {
        if (request === latest) setUnavailable(false)
      }
    }

    void refresh()
    bluetooth.addEventListener?.("availabilitychanged", refresh)
    window.addEventListener("focus", refresh)
    return () => {
      latest++
      bluetooth.removeEventListener?.("availabilitychanged", refresh)
      window.removeEventListener("focus", refresh)
    }
  }, [bluetooth, supported])

  let message = "Activa Bluetooth, pulsa «Conectar» y elige a Kubi en la lista."
  if (!window.isSecureContext) {
    message = "Para conectar a Kubi por Bluetooth, abre esta página mediante HTTPS o en localhost."
  } else if (!supported) {
    message = "Este navegador no permite conectar a Kubi por Bluetooth. Prueba con Chrome o Edge en Windows o macOS, o con Chrome en Android."
  } else if (unavailable) {
    message = "Bluetooth no está disponible. Actívalo en los ajustes del dispositivo y revisa los permisos del navegador."
  } else if (connectionFailed) {
    message = "No se conectó Kubi. Comprueba que esté encendido y cerca, activa Bluetooth y revisa los permisos del navegador."
  }

  return { supported, message, warning: !supported || unavailable || connectionFailed }
}
