import {
  ADAPTIVE_NEW_WORD_LIMITS,
  REVIEW_BACKLOG_HIGH,
  REVIEW_BACKLOG_MEDIUM,
  STUBBORN_WRONG_THRESHOLD,
  WORDS_PER_LEVEL,
} from "./config"
import { fetchDataJson } from "./dataSource"
import bundledManifest from "../public/data/manifest.json"
import type {
  AbilityKey,
  AbilityProgress,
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
const bankPromises = new Map<
  Exclude<BankKey, "all">,
  Promise<Word[]>
>()
const loadedBanks = new Map<Exclude<BankKey, "all">, Word[]>()

const manifest = bundledManifest as Manifest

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
  return await fetchDataJson<Word[]>(meta.file, meta.title)
}

const loadBankOnce = async (
  bank: Exclude<BankKey, "all">,
  manifest: Manifest,
) => {
  const loaded = loadedBanks.get(bank)
  if (loaded) return loaded
  const pending = bankPromises.get(bank)
  if (pending) return pending

  const promise = loadBank(bank, manifest)
    .then((words) => {
      loadedBanks.set(bank, words)
      return words
    })
    .catch((error) => {
      bankPromises.delete(bank)
      throw error
    })
  bankPromises.set(bank, promise)
  return promise
}

const buildCatalog = (manifest: Manifest): WordCatalog => {
  const byBank = Object.fromEntries(
    bankKeys.map((bank) => [bank, loadedBanks.get(bank) || []]),
  ) as WordCatalog["byBank"]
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
}

export const loadWordCatalog = async (
  requestedBanks: BankKey[] = ["all"],
): Promise<WordCatalog> => {
  const requiredBanks = requestedBanks.includes("all")
    ? [...bankKeys]
    : [...new Set(requestedBanks)].filter(
        (bank): bank is Exclude<BankKey, "all"> => bank !== "all",
      )
  await Promise.all(
    requiredBanks.map((bank) => loadBankOnce(bank, manifest)),
  )
  return buildCatalog(manifest)
}

export const isWordBankLoaded = (
  catalog: WordCatalog | null,
  bank: BankKey,
) => {
  if (!catalog) return false
  if (bank === "all") {
    return catalog.all.length === catalog.manifest.all.count
  }
  return catalog.byBank[bank].length === catalog.manifest.banks[bank].count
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

export interface SpellingDiffPart {
  text: string
  changed: boolean
}

export interface SpellingDiff {
  expected: SpellingDiffPart[]
  answer: SpellingDiffPart[]
}

const groupFlaggedCharacters = (
  value: string,
  matchedIndexes: Set<number>,
): SpellingDiffPart[] =>
  Array.from(value).reduce<SpellingDiffPart[]>((parts, character, index) => {
    const changed = !matchedIndexes.has(index)
    const previous = parts[parts.length - 1]
    if (previous && previous.changed === changed) {
      previous.text += character
      return parts
    }
    parts.push({ text: character, changed })
    return parts
  }, [])

export const getSpellingDiff = (
  answer: string,
  expected: string,
): SpellingDiff => {
  const actual = normalizeSpelling(answer)
  const target = normalizeSpelling(expected)
  const rows = target.length + 1
  const columns = actual.length + 1
  const lengths = Array.from({ length: rows }, () =>
    Array<number>(columns).fill(0),
  )

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      lengths[row][column] =
        target[row - 1] === actual[column - 1]
          ? lengths[row - 1][column - 1] + 1
          : Math.max(
              lengths[row - 1][column],
              lengths[row][column - 1],
            )
    }
  }

  const expectedMatches = new Set<number>()
  const answerMatches = new Set<number>()
  let row = target.length
  let column = actual.length
  while (row > 0 && column > 0) {
    if (target[row - 1] === actual[column - 1]) {
      expectedMatches.add(row - 1)
      answerMatches.add(column - 1)
      row -= 1
      column -= 1
    } else if (lengths[row - 1][column] >= lengths[row][column - 1]) {
      row -= 1
    } else {
      column -= 1
    }
  }

  return {
    expected: groupFlaggedCharacters(target, expectedMatches),
    answer: groupFlaggedCharacters(actual, answerMatches),
  }
}

export const getNextDue = (stage: number, from = Date.now()) => {
  const delays = [10 * 60_000, dayMs, 3 * dayMs, 7 * dayMs, 14 * dayMs, 30 * dayMs]
  return from + delays[Math.min(stage, delays.length - 1)]
}

export const isDue = (
  progress: WordProgress | undefined,
  now = Date.now(),
) => Boolean(progress && progress.dueAt <= now)

export const abilityForExercise = (kind: ExerciseKind): AbilityKey => {
  if (kind === "dictation") return "spelling"
  if (kind === "audio-to-cn") return "listening"
  return "recognition"
}

export const createAbilityProgress = (): AbilityProgress => ({
  correct: 0,
  wrong: 0,
  streak: 0,
  lastSeenAt: 0,
  lastResult: "untested",
})

export const normalizeWordProgress = (
  progress: Partial<WordProgress> | undefined,
): WordProgress | undefined => {
  if (!progress) return undefined
  const abilities: Partial<WordProgress["abilities"]> =
    progress.abilities || {}
  return {
    stage: progress.stage ?? 0,
    streak: progress.streak ?? 0,
    correct: progress.correct ?? 0,
    wrong: progress.wrong ?? 0,
    dueAt: progress.dueAt ?? 0,
    lastSeenAt: progress.lastSeenAt ?? 0,
    lastResult: progress.lastResult === "known" ? "known" : "again",
    abilities: {
      recognition: {
        ...createAbilityProgress(),
        ...(abilities.recognition || {}),
      },
      listening: {
        ...createAbilityProgress(),
        ...(abilities.listening || {}),
      },
      spelling: {
        ...createAbilityProgress(),
        ...(abilities.spelling || {}),
      },
    },
  }
}

export const reviewWord = (
  progress: WordProgress | undefined,
  correct: boolean,
  ability?: AbilityKey,
): WordProgress => {
  const previous = normalizeWordProgress(progress) || {
    stage: 0,
    streak: 0,
    correct: 0,
    wrong: 0,
    dueAt: 0,
    lastSeenAt: 0,
    lastResult: "again",
    abilities: {
      recognition: createAbilityProgress(),
      listening: createAbilityProgress(),
      spelling: createAbilityProgress(),
    },
  }
  const stage = correct ? Math.min(previous.stage + 1, 5) : 0
  const abilities = { ...previous.abilities }
  if (ability) {
    const priorAbility = abilities[ability] || createAbilityProgress()
    abilities[ability] = {
      correct: priorAbility.correct + (correct ? 1 : 0),
      wrong: priorAbility.wrong + (correct ? 0 : 1),
      streak: correct ? priorAbility.streak + 1 : 0,
      lastSeenAt: Date.now(),
      lastResult: correct ? "known" : "again",
    }
  }
  return {
    stage,
    streak: correct ? previous.streak + 1 : 0,
    correct: previous.correct + (correct ? 1 : 0),
    wrong: previous.wrong + (correct ? 0 : 1),
    dueAt: getNextDue(stage),
    lastSeenAt: Date.now(),
    lastResult: correct ? "known" : "again",
    abilities,
  }
}

export const getAdaptiveNewWordLimit = (reviewBacklog: number) => {
  if (reviewBacklog >= REVIEW_BACKLOG_HIGH) {
    return ADAPTIVE_NEW_WORD_LIMITS.high
  }
  if (reviewBacklog >= REVIEW_BACKLOG_MEDIUM) {
    return ADAPTIVE_NEW_WORD_LIMITS.medium
  }
  return ADAPTIVE_NEW_WORD_LIMITS.low
}

export const countDueWords = (
  learning: LearningData,
  catalog: WordCatalog,
  now = Date.now(),
) =>
  wordsForBank(catalog, learning.bank).filter((word) => {
    const key = wordKey(learning.bank, word.word)
    return learning.learned.includes(key) && isDue(learning.progress[key], now)
  }).length

export const countTomorrowReviews = (
  learning: LearningData,
  catalog: WordCatalog,
  now = new Date(),
) => {
  const tomorrowEnd = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 2,
  ).getTime()
  const learned = new Set(learning.learned)
  return wordsForBank(catalog, learning.bank).filter((word) => {
    const key = wordKey(learning.bank, word.word)
    const dueAt = learning.progress[key]?.dueAt
    return Boolean(learned.has(key) && dueAt && dueAt < tomorrowEnd)
  }).length
}

export const getStubbornWords = (
  learning: LearningData,
  catalog: WordCatalog,
  limit = 6,
) => {
  const learned = new Set(learning.learned)
  return wordsForBank(catalog, learning.bank)
    .map((word) => {
      const key = wordKey(learning.bank, word.word)
      return {
        word,
        progress: normalizeWordProgress(learning.progress[key]),
      }
    })
    .filter(
      (
        entry,
      ): entry is { word: Word; progress: WordProgress } =>
        Boolean(
          entry.progress &&
            learned.has(wordKey(learning.bank, entry.word.word)) &&
            entry.progress.wrong >= STUBBORN_WRONG_THRESHOLD,
        ),
    )
    .sort(
      (left, right) =>
        right.progress.wrong - left.progress.wrong ||
        right.progress.lastSeenAt - left.progress.lastSeenAt,
    )
    .slice(0, limit)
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
