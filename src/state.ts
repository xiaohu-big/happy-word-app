import type { AppState, BankKey, Profile, ProfileId, Reward } from "./types"

const STORAGE_KEY = "happy-word-state-v1"

const defaultRewards = (): Reward[] => [
  { id: "r-3", level: 3, title: "一杯喜欢的奶茶", note: "完成第 3 关，补给一下。" },
  { id: "r-7", level: 7, title: "看一部想看的电影", note: "完成第 7 关，今晚放松。" },
  { id: "r-12", level: 12, title: "一顿想吃的晚餐", note: "完成第 12 关，认真庆祝。" },
  { id: "r-20", level: 20, title: "挑一件小心愿", note: "完成第 20 关，奖励自己。" },
]

const makeProfile = (id: ProfileId, name: string, emoji: string, bank: Exclude<BankKey, "all">): Profile => ({
  id, name, emoji, bank, targetLevel: 100,
  wordsPerLevel: 20, dailyGoal: 20,
  rewards: defaultRewards(), records: [], progress: {}, learned: [],
  lastStudyDate: "", totalKnown: 0, totalAgain: 0, studyDates: [], dailyCounts: {},
})

export const initialState = (): AppState => ({
  version: 1,
  profiles: {
    me: makeProfile("me", "我", "你", "gaokao"),
    wife: makeProfile("wife", "媳妇", "她", "cet4"),
  },
  settings: {
    emailEnabled: true,
    notificationEmail: "1165872335@qq.com",
    activeProfile: "me",
    sound: false,
  },
})

export const loadState = (): AppState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return initialState()
    const saved = JSON.parse(raw) as Partial<AppState>
    const base = initialState()
    return {
      ...base,
      ...saved,
      profiles: {
        me: {
          ...base.profiles.me,
          ...(saved.profiles?.me || {}),
          dailyCounts: saved.profiles?.me?.dailyCounts || {},
        },
        wife: {
          ...base.profiles.wife,
          ...(saved.profiles?.wife || {}),
          dailyCounts: saved.profiles?.wife?.dailyCounts || {},
        },
      },
      settings: { ...base.settings, ...(saved.settings || {}) },
    }
  } catch {
    return initialState()
  }
}

export const saveState = (state: AppState) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) } catch {}
}

export const resetState = () => {
  localStorage.removeItem(STORAGE_KEY)
}

export const todayKey = (date = new Date()) => {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}
