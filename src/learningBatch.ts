import type {
  BankKey,
  LearningData,
  NewWordBatch,
  WordCatalog,
} from "./types"

const shuffle = <T,>(items: T[]) => {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

const wordKey = (bank: BankKey, word: string) => `${bank}:${word}`

const wordsForBank = (catalog: WordCatalog, bank: BankKey) =>
  bank === "all" ? catalog.all : catalog.byBank[bank]

export const getLatestNewWordBatch = (
  learning: LearningData,
  date: string,
  bank: BankKey,
) =>
  learning.newWordBatches
    .filter((batch) => batch.date === date && batch.bank === bank)
    .sort((left, right) => right.round - left.round)[0]

export const isNewWordBatchComplete = (
  batch: NewWordBatch,
  learned: string[],
) => {
  const learnedKeys = new Set(learned)
  return batch.wordKeys.every((key) => learnedKeys.has(key))
}

const carryOverNewWordKeys = (
  learning: LearningData,
  catalog: WordCatalog,
  date: string,
  bank: BankKey,
  limit: number,
) => {
  const bankWords = wordsForBank(catalog, bank)
  const availableWords = new Set(
    bankWords.map((word) => word.word.toLocaleLowerCase("en-US")),
  )
  const learnedKeys = new Set(learning.learned)
  const seen = new Set<string>()
  return learning.newWordBatches
    .filter((batch) => batch.bank === bank && batch.date < date)
    .sort(
      (left, right) =>
        left.date.localeCompare(right.date) || left.round - right.round,
    )
    .flatMap((batch) => batch.wordKeys)
    .filter((key) => {
      const word = key.slice(key.indexOf(":") + 1)
      if (
        seen.has(key) ||
        !availableWords.has(word.toLocaleLowerCase("en-US")) ||
        learnedKeys.has(key)
      ) {
        return false
      }
      seen.add(key)
      return true
    })
    .slice(0, limit)
}

export const getPlannedNewWordKeys = (
  learning: LearningData,
  catalog: WordCatalog,
  date: string,
  target: number,
  rounds: number,
  excludedKeys: string[] = [],
) => {
  if (target <= 0 || rounds <= 0) return []
  const sameDayBatches = learning.newWordBatches.filter(
    (batch) => batch.bank === learning.bank && batch.date === date,
  )
  const usedKeys = new Set(
    sameDayBatches.flatMap((batch) => batch.wordKeys),
  )
  excludedKeys.forEach((key) => usedKeys.add(key))
  const learnedWords = new Set(
    learning.learned.map((key) => key.slice(key.indexOf(":") + 1)),
  )
  const availableWords = new Set(
    wordsForBank(catalog, learning.bank).map((word) =>
      word.word.toLocaleLowerCase("en-US"),
    ),
  )
  const carryOverKeys = carryOverNewWordKeys(
    learning,
    catalog,
    date,
    learning.bank,
    target,
  ).filter((key) => !usedKeys.has(key))
  const selectedKeys = [...carryOverKeys]
  const selectedSet = new Set(selectedKeys)
  const limit = target * rounds
  const candidates = wordsForBank(catalog, learning.bank)
    .map((word) => wordKey(learning.bank, word.word))
    .filter((key) => {
      const word = key.slice(key.indexOf(":") + 1)
      return (
        availableWords.has(word.toLocaleLowerCase("en-US")) &&
        !learnedWords.has(word) &&
        !usedKeys.has(key) &&
        !selectedSet.has(key)
      )
    })

  for (const key of shuffle(candidates)) {
    if (selectedKeys.length >= limit) break
    selectedKeys.push(key)
    selectedSet.add(key)
  }
  return selectedKeys.slice(0, limit)
}

export const ensureNewWordBatch = (
  learning: LearningData,
  catalog: WordCatalog,
  date: string,
  adaptiveTarget: number,
  startNextRound = false,
  plannedWordKeys: string[] = [],
) => {
  const sameDayBatches = learning.newWordBatches
    .filter((batch) => batch.bank === learning.bank && batch.date === date)
    .sort((left, right) => left.round - right.round)
  const latest = sameDayBatches[sameDayBatches.length - 1]
  if (
    latest &&
    (!isNewWordBatchComplete(latest, learning.learned) || !startNextRound)
  ) {
    return { learning, batch: latest, created: false }
  }

  const dailyTarget = sameDayBatches[0]?.wordKeys.length || adaptiveTarget
  if (dailyTarget <= 0) return { learning, batch: undefined, created: false }

  const usedKeys = new Set(sameDayBatches.flatMap((batch) => batch.wordKeys))
  const learnedWords = new Set(
    learning.learned.map((key) => key.slice(key.indexOf(":") + 1)),
  )
  const carryOverKeys = carryOverNewWordKeys(
    learning,
    catalog,
    date,
    learning.bank,
    dailyTarget,
  ).filter((key) => !usedKeys.has(key))
  const selectedKeys: string[] = []
  const selectedSet = new Set<string>()
  for (const key of [...plannedWordKeys, ...carryOverKeys]) {
    if (selectedKeys.length >= dailyTarget) break
    if (usedKeys.has(key) || selectedSet.has(key)) continue
    const word = key.slice(key.indexOf(":") + 1)
    if (
      !key.startsWith(`${learning.bank}:`) ||
      learnedWords.has(word)
    ) {
      continue
    }
    selectedKeys.push(key)
    selectedSet.add(key)
  }

  if (selectedKeys.length < dailyTarget) {
    const candidates = wordsForBank(catalog, learning.bank)
      .map((word) => wordKey(learning.bank, word.word))
      .filter(
        (key) =>
          !learnedWords.has(key.slice(key.indexOf(":") + 1)) &&
          !usedKeys.has(key) &&
          !selectedSet.has(key),
      )
    for (const key of shuffle(candidates)) {
      if (selectedKeys.length >= dailyTarget) break
      selectedKeys.push(key)
      selectedSet.add(key)
    }
  }

  if (!selectedKeys.length) {
    return { learning, batch: undefined, created: false }
  }

  const round =
    (sameDayBatches[sameDayBatches.length - 1]?.round || 0) + 1
  const batch: NewWordBatch = {
    id: `${date}:${learning.bank}:${round}:${Date.now()}`,
    date,
    bank: learning.bank,
    round,
    wordKeys: selectedKeys,
    createdAt: Date.now(),
  }
  return {
    learning: {
      ...learning,
      newWordBatches: [...learning.newWordBatches, batch],
    },
    batch,
    created: true,
  }
}
