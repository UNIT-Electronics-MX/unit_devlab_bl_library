export type GameId = "flight" | "trail" | "moon" | "oracle"
export type GamePhase = "ready" | "play" | "over" | "won" | "answer"

export type GameState = { id: null } | { id: GameId; phase: GamePhase; value: number }

export const gameIds: readonly GameId[] = ["flight", "trail", "moon", "oracle"]
const phases: readonly GamePhase[] = ["ready", "play", "over", "won", "answer"]

export function parseGameState(message: string): GameState | null {
  if (message === "game:idle") return { id: null }

  const match = /^game:([a-z]+):([a-z]+):(\d{1,3})$/.exec(message)
  if (!match) return null
  const [, rawId, rawPhase, count] = match
  const id = gameIds.find((candidate) => candidate === rawId)
  const phase = phases.find((candidate) => candidate === rawPhase)
  return id && phase ? { id, phase, value: Number(count) } : null
}
