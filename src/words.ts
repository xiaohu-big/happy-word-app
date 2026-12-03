import { WORDS_PER_LEVEL } from "./config"
import type {
  BankKey,
  ExerciseKind,
  LearningData,
  Manifest,
  WarmupEntry,
  Word,
  WordCatalog,
  WordProgress,
} from "./types"

const bankKeys = ["gaokao", "cet4", "cet6", "tem8"] as const
const dayMs = 86_400_000
let catalogPromise: Promise<WordCatalog> | null = null

const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`

export const shuffle = <T,>(items: T[]) => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

const loadBank = async (
  bank: Exclude<BankKey, "all">,
  manifest: Manifest,
) => {
  const meta = manifest.banks[bank]
  if (!meta.file) throw new Error("词库文件配置缺失")
  const response = await fetch(dataUrl(meta.file))
  if (!response.ok) throw new Error(`词库加载失败：${meta.title}`)
  return (await response.json()) as Word[]
}

export const loadWordCatalog = async (): Promise<WordCatalog> => {
  if (catalogPromise) return catalogPromise
  catalogPromise = (async () => {
    const manifestResponse = await fetch(dataUrl("manifest.json"))
    if (!manifestResponse.ok) throw new Error("词库清单加载失败")
    const manifest = (await manifestResponse.json()) as Manifest
    const loaded = await Promise.all(
      bankKeys.map(async (bank) => [bank, await loadBank(bank, manifest)] as const),
    )
    const byBank = Object.fromEntries(loaded) as WordCatalog["byBank"]
    const allMap = new Map<string, Word>()
    bankKeys.forEach((bank) => {
      byBank[bank].forEach((word) => {
        const key = word.word.toLocaleLowerCase("en-US")
        if (!allMap.has(key)) allMap.set(key, word)
      })
    })
    const all = Array.from(allMap.values()).sort((left, right) =>
      left.word.localeCompare(right.word),
    )
    const wordByProgressKey = new Map<string, Word>()
    bankKeys.forEach((bank) => {
      byBank[bank].forEach((word) => {
        wordByProgressKey.set(wordKey(bank, word.word), word)
      })
    })
    all.forEach((word) => {
      wordByProgressKey.set(wordKey("all", word.word), word)
    })
    return { manifest, byBank, all, wordByProgressKey }
  })()
  try {
    return await catalogPromise
  } catch (error) {
    catalogPromise = null
    throw error
  }
}

export const wordsForBank = (catalog: WordCatalog, bank: BankKey) =>
  bank === "all" ? catalog.all : catalog.byBank[bank]

export const wordKey = (bank: BankKey, word: string) => `${bank}:${word}`

export const normalizeSpelling = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[’‘]/g, "'")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("en-US")

export const wordIdentityFromProgressKey = (key: string) => {
  const separator = key.indexOf(":")
  return normalizeSpelling(separator >= 0 ? key.slice(separator + 1) : key)
}

export const getUniqueLearnedCount = (learned: string[]) =>
  new Set(learned.map(wordIdentityFromProgressKey)).size

export const getBankLearnedCount = (
  learned: string[],
  bank: BankKey,
) => {
  const keys =
    bank === "all"
      ? learned
      : learned.filter((key) => key.startsWith(`${bank}:`))
  return getUniqueLearnedCount(keys)
}

export const isAnswerCorrect = (answer: string, expected: string) =>
  normalizeSpelling(answer) === normalizeSpelling(expected)

export const getNextDue = (stage: number, from = Date.now()) => {
  const delays = [10 * 60_000, dayMs, 3 * dayMs, 7 * dayMs, 14 * dayMs, 30 * dayMs]
  return from + delays[Math.min(stage, delays.length - 1)]
}

export const isDue = (
  progress: WordProgress | undefined,
  now = Date.now(),
) => Boolean(progress && progress.dueAt <= now)

export const reviewWord = (
  progress: WordProgress | undefined,
  correct: boolean,
): WordProgress => {
  const previous = progress || {
    stage: 0,
    streak: 0,
    correct: 0,
    wrong: 0,
    dueAt: 0,
    lastSeenAt: 0,
    lastResult: "again",
  }
  const stage = correct ? Math.min(previous.stage + 1, 5) : 0
  return {
    stage,
    streak: correct ? previous.streak + 1 : 0,
    correct: previous.correct + (correct ? 1 : 0),
    wrong: previous.wrong + (correct ? 0 : 1),
    dueAt: getNextDue(stage),
    lastSeenAt: Date.now(),
    lastResult: correct ? "known" : "again",
  }
}

export const getLevel = (learnedCount: number) =>
  Math.floor(learnedCount / WORDS_PER_LEVEL)

export const getRandomExerciseKind = (): ExerciseKind => {
  const kinds: ExerciseKind[] = ["dictation", "en-to-cn", "audio-to-cn"]
  return kinds[Math.floor(Math.random() * kinds.length)]
}

export const createWarmupEntries = (
  learning: LearningData,
  catalog: WordCatalog,
  size: number,
): WarmupEntry[] => {
  const seen = new Set<string>()
  const available = learning.learned.filter((key) => {
    if (!catalog.wordByProgressKey.has(key)) return false
    const identity = wordIdentityFromProgressKey(key)
    if (seen.has(identity)) return false
    seen.add(identity)
    return true
  })
  if (!available.length) return []
  const chosen = shuffle(available).slice(0, Math.min(size, available.length))
  const kinds: ExerciseKind[] = shuffle([
    "dictation",
    "en-to-cn",
    "audio-to-cn",
    ...shuffle<ExerciseKind>(["dictation", "en-to-cn", "audio-to-cn"]).slice(
      0,
      Math.max(0, chosen.length - 3),
    ),
  ])
  return chosen.map((key, index) => ({
    wordKey: key,
    kind: kinds[index % kinds.length],
  }))
}

export const getMeaningChoices = (
  word: Word,
  pool: Word[],
  size = 4,
) => {
  const meanings = new Set<string>()
  const distractors = shuffle(pool)
    .filter(
      (candidate) =>
        candidate.meaning &&
        candidate.meaning !== word.meaning &&
        !meanings.has(candidate.meaning),
    )
    .filter((candidate) => {
      if (meanings.has(candidate.meaning)) return false
      meanings.add(candidate.meaning)
      return true
    })
    .slice(0, Math.max(0, size - 1))
    .map((candidate) => candidate.meaning)
  return shuffle([word.meaning, ...distractors])
}

export const isWarmupActive = (learning: LearningData, date: string) => {
  const warmup = learning.warmups[date]
  return Boolean(warmup?.entries.length && !warmup.completedAt)
}
