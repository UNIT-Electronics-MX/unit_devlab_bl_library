export type BluetoothSupport =
  | "checking"
  | "ready"
  | "off"
  | "brave-off"
  | "insecure"
  | "ios"
  | "android"
  | "flags"
  | "unsupported"

export type ConnectionFailure = "cancelled" | "permission" | "off" | "device"

const isBrave = () => "brave" in navigator
const isAndroid = () => /Android/i.test(navigator.userAgent)
const isLinux = () => /Linux|X11/i.test(navigator.userAgent) && !isAndroid()
const isChromium = () => /Chrom(e|ium)\//.test(navigator.userAgent)
// iPadOS se identifica como Mac; la pantalla táctil lo distingue.
const isIos = () =>
  /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
  (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export async function detectBluetoothSupport(): Promise<BluetoothSupport> {
  if (!window.isSecureContext) return "insecure"

  if (!navigator.bluetooth) {
    if (isIos()) return "ios"
    if (isBrave()) return "flags"
    if (isAndroid()) return "android"
    if (isLinux() && isChromium()) return "flags"
    return "unsupported"
  }

  // Sin getAvailability no se puede saber más: Conectar dará la respuesta.
  if (typeof navigator.bluetooth.getAvailability !== "function") return "ready"

  try {
    if (await navigator.bluetooth.getAvailability()) return "ready"
    // Brave responde igual si el Bluetooth está apagado o si su opción lo está.
    return isBrave() ? "brave-off" : "off"
  } catch {
    return "ready"
  }
}

/** Direcciones que hay que activar. Brave en Linux necesita las dos. */
export function bluetoothFlags(): string[] {
  const flags: string[] = []
  if (isBrave()) flags.push("brave://flags/#brave-web-bluetooth-api")
  if (isLinux()) {
    const scheme = isBrave() ? "brave" : /Edg\//.test(navigator.userAgent) ? "edge" : "chrome"
    flags.push(`${scheme}://flags/#enable-web-bluetooth`)
  }
  return flags
}

export function classifyFailure(error: unknown): ConnectionFailure {
  const { name, message } = error instanceof Error ? error : { name: "", message: String(error) }

  if (/user cancelled/i.test(message)) return "cancelled"
  if (/adapter not available|globally disabled/i.test(message)) return "off"
  if (name === "NotAllowedError" || name === "SecurityError" || /permission|policy/i.test(message)) return "permission"
  return "device"
}
