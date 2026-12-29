import { useCallback, useEffect, useState } from "react"

import { detectBluetoothSupport, type BluetoothSupport } from "@services/bluetooth/support"

export function useBluetoothSupport() {
  const [support, setSupport] = useState<BluetoothSupport>("checking")

  const checkSupport = useCallback(async () => {
    setSupport(await detectBluetoothSupport())
  }, [])

  useEffect(() => {
    const check = () => void checkSupport()
    const checkVisible = () => {
      if (document.visibilityState === "visible") check()
    }
    const bluetooth = navigator.bluetooth

    check()
    bluetooth?.addEventListener?.("availabilitychanged", check)
    // Al volver de los ajustes del sistema se comprueba de nuevo.
    document.addEventListener("visibilitychange", checkVisible)
    window.addEventListener("focus", check)

    return () => {
      bluetooth?.removeEventListener?.("availabilitychanged", check)
      document.removeEventListener("visibilitychange", checkVisible)
      window.removeEventListener("focus", check)
    }
  }, [checkSupport])

  return { support, checkSupport }
}
