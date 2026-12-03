export type ProfileId = "me" | "wife";
export type BankKey = "gaokao" | "cet4" | "cet6" | "tem8" | "all";
export type Screen = "home" | "study" | "review" | "rewards" | "records" | "settings";

export interface Word {
  word: string;
  rank: number;
  meaning: string;
  phonetic: string;
  example?: string;
  exampleCn?: string;
  level?: BankKey;
}

export interface BankMeta {
  title: string;
  short: string;
  file?: string;
  count: number;
}

export interface Manifest {
  generatedAt: string;
  source: string;
  banks: Record<Exclude<BankKey, "all">, BankMeta>;
  all: BankMeta;
}

export interface Reward {
  id: string;
  level: number;
  title: string;
  note: string;
}

export interface WordProgress {
  stage: number;
  streak: number;
  correct: number;
  wrong: number;
  dueAt: number;
  lastSeenAt: number;
  lastResult: "known" | "again";
}

export interface RewardRecord {
  id: string;
  rewardId: string;
  level: number;
  title: string;
  note: string;
  earnedAt: number;
  email: "pending" | "sent" | "failed" | "off";
  emailError?: string;
}

export interface Profile {
  id: ProfileId;
  name: string;
  emoji: string;
  bank: BankKey;
  targetLevel: number;
  wordsPerLevel: number;
  dailyGoal: number;
  rewards: Reward[];
  records: RewardRecord[];
  progress: Record<string, WordProgress>;
  learned: string[];
  lastStudyDate: string;
  totalKnown: number;
  totalAgain: number;
  studyDates: string[];
  dailyCounts: Record<string, number>;
}

export interface Settings {
  emailEnabled: boolean;
  notificationEmail: string;
  activeProfile: ProfileId;
  sound: boolean;
}

export interface AppState {
  version: 1;
  profiles: Record<ProfileId, Profile>;
  settings: Settings;
}
