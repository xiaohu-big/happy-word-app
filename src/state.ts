import type {
  AppStore,
  DailyStat,
  LearningData,
  UserAccount,
} from "./types"

const STORAGE_KEY = "happy-word-accounts-v2"

export const emptyDailyStat = (): DailyStat => ({
  newWords: 0,
  reviews: 0,
  warmups: 0,
})

export const newLearningData = (): LearningData => ({
  bank: "gaokao",
  progress: {},
  learned: [],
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

const normalizeStoredUser = (user: UserAccount): UserAccount => ({
  ...user,
  learning: {
    ...newLearningData(),
    ...user.learning,
    progress: user.learning?.progress || {},
    learned: user.learning?.learned || [],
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
  const input = new TextEncoder().encode(
    `${usernameKey(username)}:${password}`,
  )
  const digest = await crypto.subtle.digest("SHA-256", input)
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")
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
    learning: newLearningData(),
  }
}

export const updateUserInStore = (
  store: AppStore,
  userId: string,
  update: (user: UserAccount) => UserAccount,
): AppStore => ({
  ...store,
  users: store.users.map((user) => (user.id === userId ? update(user) : user)),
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
