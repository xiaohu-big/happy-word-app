import { getPlannedNewWordKeys } from "./learningBatch"
import type {
  BankKey,
  LearningData,
  WordCatalog,
} from "./types"

interface PronunciationPlan {
  userId: string
  bank: BankKey
  date: string
  roundSize: number
  wordKeys: string[]
  createdAt: number
}

const STORAGE_KEY = "happy-word-pronunciation-plan-v1"
const MAX_AGE = 7 * 24 * 60 * 60 * 1000

const planKey = (userId: string, bank: BankKey, date: string) =>
  `${userId}|${bank}|${date}`

const loadPlans = (): Record<string, PronunciationPlan> => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== "object") return {}
    return parsed as Record<string, PronunciationPlan>
  } catch {
    return {}
  }
}

const savePlans = (plans: Record<string, PronunciationPlan>) => {
  try {
    const now = Date.now()
    const retained = Object.fromEntries(
      Object.entries(plans).filter(
        ([, plan]) =>
          plan &&
          typeof plan.createdAt === "number" &&
          now - plan.createdAt <= MAX_AGE,
      ),
    )
    localStorage.setItem(STORAGE_KEY, JSON.stringify(retained))
  } catch {}
}

const validPlannedKeys = (
  learning: LearningData,
  catalog: WordCatalog,
  date: string,
  keys: string[],
) => {
  const learnedWords = new Set(
    learning.learned.map((key) => key.slice(key.indexOf(":") + 1)),
  )
  const used = new Set(
    learning.newWordBatches
      .filter((batch) => batch.bank === learning.bank && batch.date === date)
      .flatMap((batch) => batch.wordKeys),
  )
  return keys.filter(
    (key) => {
      const word = key.slice(key.indexOf(":") + 1)
      return (
        key.startsWith(`${learning.bank}:`) &&
        !learnedWords.has(word) &&
        !used.has(key) &&
        catalog.wordByProgressKey.has(key)
      )
    },
  )
}

export const ensurePronunciationPlan = (
  userId: string,
  learning: LearningData,
  catalog: WordCatalog,
  date: string,
  roundSize: number,
  rounds: number,
) => {
  if (roundSize <= 0 || rounds <= 0) return []
  const key = planKey(userId, learning.bank, date)
  const plans = loadPlans()
  const existing = plans[key]
  const validExisting =
    existing &&
    existing.roundSize === roundSize &&
    Array.isArray(existing.wordKeys)
      ? validPlannedKeys(
          learning,
          catalog,
          date,
          existing.wordKeys,
        )
      : []
  const desired = roundSize * rounds
  if (validExisting.length >= desired) {
    const wordKeys = validExisting.slice(0, desired)
    if (wordKeys.length !== existing?.wordKeys.length) {
      plans[key] = {
        userId,
        bank: learning.bank,
        date,
        roundSize,
        wordKeys,
        createdAt: existing?.createdAt || Date.now(),
      }
      savePlans(plans)
    }
    return wordKeys
  }

  const missing = desired - validExisting.length
  const additional = getPlannedNewWordKeys(
    learning,
    catalog,
    date,
    roundSize,
    Math.ceil(missing / roundSize),
    validExisting,
  )
  const wordKeys = [...validExisting, ...additional].slice(0, desired)
  plans[key] = {
    userId,
    bank: learning.bank,
    date,
    roundSize,
    wordKeys,
    createdAt: existing?.createdAt || Date.now(),
  }
  savePlans(plans)
  return wordKeys
}

export const consumePronunciationPlan = (
  userId: string,
  bank: BankKey,
  date: string,
  consumedKeys: string[],
) => {
  const key = planKey(userId, bank, date)
  const plans = loadPlans()
  const existing = plans[key]
  if (!existing) return
  const consumed = new Set(consumedKeys)
  plans[key] = {
    ...existing,
    wordKeys: existing.wordKeys.filter((wordKey) => !consumed.has(wordKey)),
  }
  savePlans(plans)
}
