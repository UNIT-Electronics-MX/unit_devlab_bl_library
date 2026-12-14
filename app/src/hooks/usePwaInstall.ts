import { useEffect, useState } from "react"

interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>
}

export function usePwaInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  const [installed, setInstalled] = useState(false)
  const isAppleMobile = /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone

  useEffect(() => {
    const savePrompt = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPrompt(null)
    }

    window.addEventListener("beforeinstallprompt", savePrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", savePrompt)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])

  const install = async () => {
    if (prompt) {
      setPrompt(null)
      await prompt.prompt()
    } else {
      setShowHelp(true)
    }
  }

  return { canInstall: !installed && !standalone && Boolean(prompt || isAppleMobile), install, showHelp }
}
