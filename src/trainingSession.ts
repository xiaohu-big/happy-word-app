import type { BankKey, Screen, TrainingSession } from "./types"

const STORAGE_PREFIX = "happy-word-training-v1:"
const STORAGE_VERSION = 1

export interface StoredTrainingSession {
  version: typeof STORAGE_VERSION
  bank: BankKey
  screen: Extract<Screen, "study" | "review" | "summary">
  session: TrainingSession
  savedAt: number
}

const storageKey = (userId: string) => `${STORAGE_PREFIX}${userId}`

const isStoredTrainingSession = (
  value: unknown,
): value is StoredTrainingSession => {
  if (!value || typeof value !== "object") return false
  const stored = value as Partial<StoredTrainingSession>
  const session = stored.session as Partial<TrainingSession> | undefined
  return Boolean(
    stored.version === STORAGE_VERSION &&
      typeof stored.bank === "string" &&
      (stored.screen === "study" ||
        stored.screen === "review" ||
        stored.screen === "summary") &&
      session &&
      (session.mode === "study" || session.mode === "review") &&
      (session.phase === "learn" || session.phase === "dictation") &&
      Array.isArray(session.items) &&
      session.items.length > 0 &&
      Array.isArray(session.results) &&
      Array.isArray(session.viewedIndexes) &&
      typeof session.index === "number" &&
      typeof session.startedAt === "number",
  )
}

export const loadTrainingSession = (
  userId: string,
): StoredTrainingSession | null => {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!isStoredTrainingSession(parsed)) {
      localStorage.removeItem(storageKey(userId))
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export const saveTrainingSession = (
  userId: string,
  bank: BankKey,
  screen: Extract<Screen, "study" | "review" | "summary">,
  session: TrainingSession,
) => {
  try {
    const stored: StoredTrainingSession = {
      version: STORAGE_VERSION,
      bank,
      screen: session.completedAt ? "summary" : screen,
      session,
      savedAt: Date.now(),
    }
    localStorage.setItem(storageKey(userId), JSON.stringify(stored))
  } catch {}
}

export const clearTrainingSession = (userId: string) => {
  try {
    localStorage.removeItem(storageKey(userId))
  } catch {}
}
