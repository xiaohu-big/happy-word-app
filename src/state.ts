import type {
  AppStore,
  DailyStat,
  LearningData,
  UserAccount,
} from "./types"
import { normalizeWordProgress } from "./words"

const STORAGE_KEY = "happy-word-accounts-v2"
const PASSWORD_ITERATIONS = 210_000

export const emptyDailyStat = (): DailyStat => ({
  newWords: 0,
  reviews: 0,
  warmups: 0,
})

export const newLearningData = (): LearningData => ({
  bank: "gaokao",
  progress: {},
  learned: [],
  newWordBatches: [],
  records: [],
  rewardChoices: { 7: "一顿烤肉" },
  warmups: {},
  dailyStats: {},
  lastStudyAt: 0,
  totalSpellingPass: 0,
  totalMistakes: 0,
})

export const initialStore = (): AppStore => ({
  version: 2,
  users: [],
  sessionUserId: null,
  lastUsername: "",
  soundEnabled: false,
  onboardingUserIds: [],
})

const toBase64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))

const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0))

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")

const legacyHashPassword = async (username: string, password: string) => {
  const input = new TextEncoder().encode(
    `${usernameKey(username)}:${password}`,
  )
  const digest = await crypto.subtle.digest("SHA-256", input)
  return toHex(new Uint8Array(digest))
}

const derivePasswordHash = async (
  username: string,
  password: string,
  salt: Uint8Array,
  iterations: number,
) => {
  const passwordKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${usernameKey(username)}:${password}`),
    "PBKDF2",
    false,
    ["deriveBits"],
  )
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: salt.buffer.slice(
        salt.byteOffset,
        salt.byteOffset + salt.byteLength,
      ) as ArrayBuffer,
      iterations,
    },
    passwordKey,
    256,
  )
  return toHex(new Uint8Array(bits))
}

export const normalizeStoredUser = (user: UserAccount): UserAccount => ({
  ...user,
  createdAt: user.createdAt || Date.now(),
  lastLoginAt: user.lastLoginAt || 0,
  updatedAt:
    user.updatedAt || user.lastLoginAt || user.createdAt || Date.now(),
  accent: user.accent === "us" ? "us" : "uk",
  voiceGender: user.voiceGender === "male" ? "male" : "female",
  avatar:
    typeof user.avatar === "string" && user.avatar.startsWith("data:image/")
      ? user.avatar
      : undefined,
  learning: {
    ...newLearningData(),
    ...user.learning,
    progress: Object.entries(user.learning?.progress || {}).reduce<
      LearningData["progress"]
    >((progress, [key, entry]) => {
      const normalized = normalizeWordProgress(entry)
      if (normalized) progress[key] = normalized
      return progress
    }, {}),
    learned: user.learning?.learned || [],
    newWordBatches: Array.isArray(user.learning?.newWordBatches)
      ? user.learning.newWordBatches
      : [],
    records: user.learning?.records || [],
    rewardChoices: {
      7: "一顿烤肉",
      ...(user.learning?.rewardChoices || {}),
    },
    warmups: user.learning?.warmups || {},
    dailyStats: user.learning?.dailyStats || {},
  },
})

export const loadStore = (): AppStore => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialStore()
    const saved = JSON.parse(raw) as Partial<AppStore>
    if (saved.version !== 2 || !Array.isArray(saved.users)) {
      return initialStore()
    }
    const users = saved.users
      .filter(
        (user): user is UserAccount =>
          Boolean(
            user &&
              typeof user.id === "string" &&
              typeof user.username === "string" &&
              typeof user.passwordHash === "string",
          ),
      )
      .map(normalizeStoredUser)
    const sessionUserId = users.some((user) => user.id === saved.sessionUserId)
      ? saved.sessionUserId || null
      : null
    return {
      ...initialStore(),
      ...saved,
      version: 2,
      users,
      sessionUserId,
      onboardingUserIds: Array.isArray(saved.onboardingUserIds)
        ? saved.onboardingUserIds
        : [],
    }
  } catch {
    return initialStore()
  }
}

export const saveStore = (store: AppStore) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {}
}

export const usernameKey = (username: string) =>
  username.trim().toLocaleLowerCase("en-US")

export const hashPassword = async (username: string, password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derivePasswordHash(
    username,
    password,
    salt,
    PASSWORD_ITERATIONS,
  )
  return `pbkdf2$${PASSWORD_ITERATIONS}$${toBase64(salt)}$${hash}`
}

export const verifyPassword = async (
  username: string,
  password: string,
  storedHash: string,
) => {
  if (!storedHash.startsWith("pbkdf2$")) {
    const legacyHash = await legacyHashPassword(username, password)
    return legacyHash === storedHash
  }

  const [, iterationsText, saltText, expectedHash] = storedHash.split("$")
  const iterations = Number(iterationsText)
  if (
    !Number.isSafeInteger(iterations) ||
    iterations < 100_000 ||
    !saltText ||
    !expectedHash
  ) {
    return false
  }

  const actualHash = await derivePasswordHash(
    username,
    password,
    fromBase64(saltText),
    iterations,
  )
  if (actualHash.length !== expectedHash.length) return false

  let difference = 0
  for (let index = 0; index < actualHash.length; index += 1) {
    difference |= actualHash.charCodeAt(index) ^ expectedHash.charCodeAt(index)
  }
  return difference === 0
}

export const createUserAccount = async (
  username: string,
  password: string,
): Promise<UserAccount> => {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    username: username.trim(),
    usernameKey: usernameKey(username),
    passwordHash: await hashPassword(username, password),
    createdAt: now,
    lastLoginAt: now,
    updatedAt: now,
    accent: "uk",
    voiceGender: "female",
    learning: newLearningData(),
  }
}

export const updateUserInStore = (
  store: AppStore,
  userId: string,
  update: (user: UserAccount) => UserAccount,
): AppStore => ({
  ...store,
  users: store.users.map((user) =>
    user.id === userId
      ? { ...update(user), updatedAt: Date.now() }
      : user,
  ),
})

export const todayKey = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

export const dateFromKey = (key: string) => {
  const [year, month, day] = key.split("-").map(Number)
  return new Date(year, month - 1, day)
}

export const currentMonthKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
