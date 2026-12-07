import type { RewardMilestone } from "./types"

export const APP_NAME = "今日有芬"
export const WORDS_PER_LEVEL = 150
export const DAILY_NEW_WORD_LIMIT = 20
export const REVIEW_BATCH_SIZE = 20
export const REVIEW_BACKLOG_MEDIUM = 20
export const REVIEW_BACKLOG_HIGH = 50
export const ADAPTIVE_NEW_WORD_LIMITS = {
  low: 20,
  medium: 10,
  high: 5,
} as const
export const STUBBORN_WRONG_THRESHOLD = 4
export const DAILY_WARMUP_SIZE = 5
export const NOTIFICATION_EMAIL = "1165872335@qq.com"

export const REWARD_MILESTONES: RewardMilestone[] = [
  {
    id: "milk-tea",
    level: 3,
    label: "一杯奶茶",
    note: "第 3 级达成，奖励一杯喜欢的奶茶。",
    options: ["一杯奶茶"],
  },
  {
    id: "meal",
    level: 7,
    label: "一顿烤肉或者火锅",
    note: "第 7 级达成，烤肉和火锅选一个。",
    options: ["一顿烤肉", "一顿火锅"],
  },
  {
    id: "lipstick",
    level: 11,
    label: "一只口红",
    note: "第 11 级达成，挑一只喜欢的口红。",
    options: ["一只口红"],
  },
  {
    id: "trip",
    level: 15,
    label: "一次旅行",
    note: "第 15 级达成，安排一次期待已久的旅行。",
    options: ["一次旅行"],
  },
]
