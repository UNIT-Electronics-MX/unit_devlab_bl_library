import { useEffect, useRef, useState } from "react"

declare const __KUBI_APP_VERSION__: string

export const appVersion = __KUBI_APP_VERSION__

interface AppUpdate {
  worker: ServiceWorker
  version?: string
}

export function useAppUpdate() {
  const [update, setUpdate] = useState<AppUpdate | null>(null)
  const [applying, setApplying] = useState(false)
  const requestedWorker = useRef<ServiceWorker | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return

    const serviceWorkers = navigator.serviceWorker
    let registration: ServiceWorkerRegistration | undefined
    let watched: ServiceWorker | null = null
    let disposed = false

    const showWaiting = () => {
      if (watched?.state === "redundant" && watched === requestedWorker.current) {
        requestedWorker.current = null
        setApplying(false)
        setUpdate(null)
      }
      const waiting = registration?.waiting
      if (waiting && serviceWorkers.controller) {
        setUpdate((current) => current?.worker === waiting ? current : { worker: waiting })
        waiting.postMessage("KUBI_GET_VERSION")
      }
    }

    const watchInstalling = () => {
      watched?.removeEventListener("statechange", showWaiting)
      watched = registration?.installing ?? registration?.waiting ?? null
      watched?.addEventListener("statechange", showWaiting)
      showWaiting()
    }

    const receiveVersion = ({ data, source }: MessageEvent) => {
      if (data?.type !== "KUBI_VERSION" || typeof data.version !== "string") return

      const waiting = registration?.waiting
      const controller = serviceWorkers.controller
      if (waiting && source === waiting) {
        setUpdate({ worker: waiting, version: data.version })
      } else if (!waiting && controller && source === controller && data.version !== appVersion) {
        // A different tab may have accepted the update already.
        setUpdate({ worker: controller, version: data.version })
      }
    }

    const controllerChanged = () => {
      const controller = serviceWorkers.controller
      if (controller && controller === requestedWorker.current) {
        window.location.reload()
      } else {
        requestedWorker.current = null
        setApplying(false)
        setUpdate(null)
        controller?.postMessage("KUBI_GET_VERSION")
      }
    }

    const checkOnReturn = () => {
      if (document.visibilityState === "visible") {
        void registration?.update().catch(console.warn)
      }
    }

    serviceWorkers.addEventListener("message", receiveVersion)
    serviceWorkers.addEventListener("controllerchange", controllerChanged)
    document.addEventListener("visibilitychange", checkOnReturn)

    void serviceWorkers.register("./sw.js", { updateViaCache: "none" }).then((registered) => {
      if (disposed) return
      registration = registered
      registration.addEventListener("updatefound", watchInstalling)
      watchInstalling()
      serviceWorkers.controller?.postMessage("KUBI_GET_VERSION")
    }).catch(console.warn)

    return () => {
      disposed = true
      registration?.removeEventListener("updatefound", watchInstalling)
      watched?.removeEventListener("statechange", showWaiting)
      serviceWorkers.removeEventListener("message", receiveVersion)
      serviceWorkers.removeEventListener("controllerchange", controllerChanged)
      document.removeEventListener("visibilitychange", checkOnReturn)
    }
  }, [])

  const applyUpdate = () => {
    const worker = update?.worker
    if (!worker) return
    if (navigator.serviceWorker.controller === worker) {
      window.location.reload()
    } else if (worker.state === "installed" || worker.state === "activating") {
      requestedWorker.current = worker
      setApplying(true)
      worker.postMessage("KUBI_ACTIVATE_UPDATE")
    }
  }

  return { update, applying, applyUpdate }
}
