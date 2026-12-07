export type BankKey = "gaokao" | "cet4" | "cet6" | "tem8" | "all"
export type ExerciseKind = "dictation" | "en-to-cn" | "audio-to-cn"
export type AbilityKey = "recognition" | "listening" | "spelling"
export type PronunciationAccent = "uk" | "us"
export type PronunciationGender = "female" | "male"
export type Screen =
  | "home"
  | "study"
  | "review"
  | "summary"
  | "daily"
  | "wordList"
  | "bookshelf"
  | "rewards"
  | "calendar"
  | "records"
  | "settings"

export interface Word {
  word: string
  rank: number
  meaning: string
  phonetic: string
  example?: string
  exampleCn?: string
  senses?: WordSense[]
  level?: BankKey
}

export type WordPartOfSpeech =
  | "n"
  | "v"
  | "adj"
  | "adv"
  | "prep"
  | "pron"
  | "conj"
  | "num"
  | "int"
  | "abbr"
  | "aux"
  | "det"
  | "art"
  | "phr"
  | "other"

export interface WordSense {
  pos: WordPartOfSpeech
  definition: string
  example?: string
  exampleCn?: string
  source?: "local" | "wiktionary" | "oxford"
  sourceUrl?: string
}

export interface BankMeta {
  title: string
  short: string
  file?: string
  count: number
}

export interface Manifest {
  generatedAt: string
  source: string
  banks: Record<Exclude<BankKey, "all">, BankMeta>
  all: BankMeta
}

export type TextbookStage = "junior" | "senior"

export interface TextbookWord {
  en: string
  zh: string
  phonetic?: string
}

export interface TextbookUnit {
  id: string
  title: string
  words: TextbookWord[]
}

export interface TextbookBook {
  id: string
  title: string
  stage: TextbookStage
  edition: string
  source?: string
  note?: string
  units: TextbookUnit[]
  supplementalWords?: TextbookWord[]
}

export interface TextbookIndexBook {
  id: string
  title: string
  shortTitle: string
  stage: TextbookStage
  edition: string
  file: string
  cover: string
  words: number
  units: number
  sourcePage: string
}

export interface TextbookIndex {
  notice: string
  books: TextbookIndexBook[]
}

export interface RewardMilestone {
  id: string
  level: number
  label: string
  note: string
  options: string[]
}

export interface AbilityProgress {
  correct: number
  wrong: number
  streak: number
  lastSeenAt: number
  lastResult: "known" | "again" | "untested"
}

export interface WordProgress {
  stage: number
  streak: number
  correct: number
  wrong: number
  dueAt: number
  lastSeenAt: number
  lastResult: "known" | "again"
  abilities: Record<AbilityKey, AbilityProgress>
}

export interface RewardRecord {
  id: string
  milestoneId: string
  level: number
  title: string
  note: string
  earnedAt: number
  notification: "pending" | "sent" | "failed"
  notificationError?: string
}

export interface WarmupEntry {
  wordKey: string
  kind: ExerciseKind
}

export interface WarmupAnswer {
  kind: ExerciseKind
  answer: string
  correct: boolean
  answeredAt: number
}

export interface WarmupSession {
  date: string
  entries: WarmupEntry[]
  answers: Record<number, WarmupAnswer>
  completedAt?: number
}

export interface NewWordBatch {
  id: string
  date: string
  bank: BankKey
  round: number
  wordKeys: string[]
  createdAt: number
}

export interface DailyStat {
  newWords: number
  reviews: number
  warmups: number
}

export interface LearningData {
  bank: BankKey
  progress: Record<string, WordProgress>
  learned: string[]
  newWordBatches: NewWordBatch[]
  records: RewardRecord[]
  rewardChoices: Record<number, string>
  warmups: Record<string, WarmupSession>
  dailyStats: Record<string, DailyStat>
  lastStudyAt: number
  totalSpellingPass: number
  totalMistakes: number
}

export interface UserAccount {
  id: string
  username: string
  usernameKey: string
  passwordHash: string
  createdAt: number
  lastLoginAt: number
  updatedAt: number
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  avatar?: string
  learning: LearningData
}

export interface AppStore {
  version: 2
  users: UserAccount[]
  sessionUserId: string | null
  lastUsername: string
  soundEnabled: boolean
  onboardingUserIds: string[]
}

export interface WordCatalog {
  manifest: Manifest
  byBank: Record<Exclude<BankKey, "all">, Word[]>
  all: Word[]
  wordByProgressKey: Map<string, Word>
}

export interface TrainingItem {
  wordKey: string
  kind: ExerciseKind
  isRetry?: boolean
}

export interface TrainingResult {
  itemIndex: number
  wordKey: string
  kind: ExerciseKind
  correct: boolean
  skipped: boolean
  isRetry: boolean
  answer: string
  answeredAt: number
}

export interface TrainingSession {
  mode: "study" | "review"
  phase: "learn" | "dictation"
  reason?: "due" | "mistakes" | "stubborn"
  items: TrainingItem[]
  index: number
  correct: number
  wrong: number
  results: TrainingResult[]
  retryKeys: string[]
  masteredKeys: string[]
  viewedIndexes: number[]
  initialLearnedCount: number
  newWordTarget: number
  startedAt: number
  completedAt?: number
  drafts?: Record<number, string>
}
