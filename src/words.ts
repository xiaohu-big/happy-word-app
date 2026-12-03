import type { BankKey, Manifest, Word, WordProgress } from "./types"

let manifestPromise: Promise<Manifest> | null = null
const cache = new Map<string, Word[]>()
const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`

export const loadManifest = () => {
  if (!manifestPromise) {
    manifestPromise = fetch(dataUrl("manifest.json")).then((res) => {
      if (!res.ok) throw new Error("词库清单加载失败")
      return res.json() as Promise<Manifest>
    })
  }
  return manifestPromise
}

export const loadWords = async (bank: BankKey, manifest: Manifest) => {
  if (cache.has(bank)) return cache.get(bank)!
  if (bank === "all") {
    const keys = ["gaokao", "cet4", "cet6", "tem8"] as const
    const groups = await Promise.all(keys.map((key) => loadWords(key, manifest)))
    const merged = new Map<string, Word>()
    groups.flat().forEach((word) => { if (!merged.has(word.word)) merged.set(word.word, word) })
    const words = Array.from(merged.values()).sort((a, b) => a.word.localeCompare(b.word))
    cache.set(bank, words)
    return words
  }
  const meta = manifest.banks[bank]
  if (!meta.file) throw new Error("词库文件配置缺失")
  const res = await fetch(dataUrl(meta.file))
  if (!res.ok) throw new Error("词库加载失败")
  const words = await res.json() as Word[]
  cache.set(bank, words)
  return words
}

const dayMs = 86_400_000

export const getNextDue = (stage: number, from = Date.now()) => {
  const delays = [10 * 60_000, dayMs, 3 * dayMs, 7 * dayMs, 14 * dayMs, 30 * dayMs]
  return from + delays[Math.min(stage, delays.length - 1)]
}

export const isDue = (progress: WordProgress | undefined, now = Date.now()) => Boolean(progress && progress.dueAt <= now)

export const reviewWord = (word: Word, progress: WordProgress | undefined, correct: boolean): WordProgress => {
  const previous = progress || { stage: 0, streak: 0, correct: 0, wrong: 0, dueAt: 0, lastSeenAt: 0, lastResult: "again" }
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

export const getLevel = (learnedCount: number, wordsPerLevel: number) => Math.floor(learnedCount / wordsPerLevel)

export const wordKey = (bank: BankKey, word: string) => `${bank}:${word}`
