import { useEffect, useRef, useState } from "react"
import {
  BookOpen,
  Gift,
  Home,
  RotateCcw,
  Settings,
  Trophy,
} from "lucide-react"
import {
  HomeScreen,
  OnboardingModal,
  ProfileSwitch,
  RecordsScreen,
  ReviewScreen,
  RewardModal,
  RewardsScreen,
  SessionScreen,
  SettingsScreen,
} from "./components"
import { sendRewardEmail } from "./email"
import { initialState, loadState, resetState, saveState, todayKey } from "./state"
import type {
  AppState,
  BankKey,
  Manifest,
  Profile,
  Reward,
  RewardRecord,
  Screen,
  Word,
} from "./types"
import {
  BrandMark,
  Modal,
  PrimaryButton,
  SecondaryButton,
} from "./ui"
import { getLevel, isDue, loadManifest, loadWords, reviewWord, wordKey } from "./words"

const navItems = [
  { id: "home" as Screen, label: "今日", icon: Home },
  { id: "study" as Screen, label: "刷词", icon: BookOpen },
  { id: "review" as Screen, label: "复习", icon: RotateCcw },
  { id: "rewards" as Screen, label: "奖励", icon: Gift },
  { id: "records" as Screen, label: "记录", icon: Trophy },
]

function shuffle<T>(items: T[]) {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

function activeLevelFor(profile: Profile) {
  const learned = profile.learned.filter((key) => key.startsWith(`${profile.bank}:`)).length
  return getLevel(learned, profile.wordsPerLevel)
}

export default function App() {
  const [state, setState] = useState<AppState>(() => loadState())
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [words, setWords] = useState<Word[]>([])
  const [screen, setScreen] = useState<Screen>("home")
  const [sessionWords, setSessionWords] = useState<Word[]>([])
  const [sessionMode, setSessionMode] = useState<"study" | "review">("study")
  const [sessionIndex, setSessionIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [sessionKnown, setSessionKnown] = useState(0)
  const [sessionAgain, setSessionAgain] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [toast, setToast] = useState("")
  const [earnedReward, setEarnedReward] = useState<RewardRecord | null>(null)
  const [showOnboarding, setShowOnboarding] = useState(
    () => !localStorage.getItem("happy-word-onboarded"),
  )
  const [confirmReset, setConfirmReset] = useState(false)
  const toastTimer = useRef<number | undefined>(undefined)
  const rewardBusy = useRef(false)
  const profile = state.profiles[state.settings.activeProfile]

  useEffect(() => {
    saveState(state)
  }, [state])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError("")
    loadManifest()
      .then(async (data) => {
        const loaded = await loadWords(profile.bank, data)
        if (cancelled) return
        setManifest(data)
        setWords(loaded)
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "词库加载失败")
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [profile.bank])

  const notify = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(""), 2600)
  }

  const updateProfile = (
    id: Profile["id"],
    update: (current: Profile) => Profile,
  ) => {
    setState((current) => ({
      ...current,
      profiles: {
        ...current.profiles,
        [id]: update(current.profiles[id]),
      },
    }))
  }

  const activeLevel = activeLevelFor(profile)
  const totalLearned = profile.learned.filter((key) =>
    key.startsWith(`${profile.bank}:`),
  ).length
  const bankTotal =
    (profile.bank === "all"
      ? manifest?.all.count
      : manifest?.banks[profile.bank]?.count) ||
    words.length ||
    1
  const dailyCount = profile.dailyCounts[todayKey()] || 0
  const dueCount = words.filter((word) =>
    isDue(profile.progress[wordKey(profile.bank, word.word)]),
  ).length

  const triggerReward = async (reward: Reward, level: number) => {
    const result = state.settings.emailEnabled
      ? await sendRewardEmail(
          profile,
          reward,
          level,
          state.settings.notificationEmail,
        )
      : {
          record: {
            id: `reward-${reward.id}-${Date.now()}`,
            rewardId: reward.id,
            level: reward.level,
            title: reward.title,
            note: reward.note,
            earnedAt: Date.now(),
            email: "off" as const,
          },
        }
    updateProfile(profile.id, (current) => ({
      ...current,
      records: [result.record, ...current.records],
    }))
    setEarnedReward(result.record)
    if (result.error) notify("奖励已记录，邮件发送失败")
  }

  const triggerRewards = async (rewards: Reward[]) => {
    if (!rewards.length || rewardBusy.current) return
    rewardBusy.current = true
    try {
      for (const reward of rewards) {
        await triggerReward(reward, reward.level)
      }
    } finally {
      rewardBusy.current = false
    }
  }

  const startSession = (mode: "study" | "review") => {
    const pool =
      mode === "review"
        ? words.filter((word) =>
            isDue(profile.progress[wordKey(profile.bank, word.word)]),
          )
        : words.filter(
            (word) => !profile.learned.includes(wordKey(profile.bank, word.word)),
          )
    if (!pool.length) {
      notify(
        mode === "review"
          ? "现在没有到期需要复习的单词"
          : "这个词库已经刷完啦，去复习一下吧",
      )
      return
    }
    const sessionLength = mode === "review" ? 30 : profile.dailyGoal
    setSessionWords(shuffle(pool).slice(0, sessionLength))
    setSessionMode(mode)
    setSessionIndex(0)
    setSessionKnown(0)
    setSessionAgain(0)
    setRevealed(false)
    setScreen(mode)
  }

  const answerWord = (correct: boolean) => {
    const word = sessionWords[sessionIndex]
    if (!word) return
    const key = wordKey(profile.bank, word.word)
    const nextProgress = reviewWord(word, profile.progress[key], correct)
    const learned =
      correct && !profile.learned.includes(key)
        ? [...profile.learned, key]
        : profile.learned
    const today = todayKey()
    const nextLevel = getLevel(
      learned.filter((item) => item.startsWith(`${profile.bank}:`)).length,
      profile.wordsPerLevel,
    )
    const rewards = profile.rewards.filter(
      (reward) =>
        reward.level > activeLevel &&
        reward.level <= nextLevel &&
        !profile.records.some((record) => record.rewardId === reward.id),
    )

    updateProfile(profile.id, (current) => ({
      ...current,
      progress: { ...current.progress, [key]: nextProgress },
      learned,
      studyDates: current.studyDates.includes(today)
        ? current.studyDates
        : [...current.studyDates, today],
      dailyCounts: {
        ...current.dailyCounts,
        [today]: (current.dailyCounts[today] || 0) + 1,
      },
      lastStudyDate: today,
      totalKnown: current.totalKnown + (correct ? 1 : 0),
      totalAgain: current.totalAgain + (correct ? 0 : 1),
    }))

    if (correct) setSessionKnown((count) => count + 1)
    else setSessionAgain((count) => count + 1)
    if (rewards.length) {
      void triggerRewards(rewards)
    }

    if (sessionIndex >= sessionWords.length - 1) {
      notify("本轮完成，记得稍后回来复习")
      setSessionWords([])
      setScreen("home")
    } else {
      setSessionIndex((index) => index + 1)
      setRevealed(false)
    }
  }

  const changeBank = (bank: BankKey) => {
    updateProfile(profile.id, (current) => ({ ...current, bank }))
    setScreen("home")
  }

  const switchProfile = (id: Profile["id"]) => {
    setState((current) => ({
      ...current,
      settings: { ...current.settings, activeProfile: id },
    }))
    setSessionWords([])
    setScreen("home")
  }

  const completeOnboarding = () => {
    localStorage.setItem("happy-word-onboarded", "1")
    setShowOnboarding(false)
  }

  const resetAll = () => {
    resetState()
    setState(initialState())
    setConfirmReset(false)
    setSessionWords([])
    setScreen("home")
    notify("所有学习记录已重置")
  }

  if (loadError && !manifest) {
    return (
      <div className="loading-screen">
        <BrandMark />
        <h1>词库没有打开</h1>
        <p>{loadError}</p>
        <PrimaryButton onClick={() => location.reload()}>重新连接</PrimaryButton>
      </div>
    )
  }

  if (loading || !manifest) {
    return (
      <div className="loading-screen">
        <BrandMark />
        <div className="loading-dots" aria-label="正在加载">
          <i />
          <i />
          <i />
        </div>
        <p>正在翻开词库...</p>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <BrandMark />
        <ProfileSwitch profile={profile} onSwitch={switchProfile} />
      </header>

      <main className="main-content">
        {screen === "home" && (
          <HomeScreen
            profile={profile}
            manifest={manifest}
            activeLevel={activeLevel}
            totalLearned={totalLearned}
            bankTotal={bankTotal}
            dueCount={dueCount}
            dailyCount={dailyCount}
            onStart={() => startSession("study")}
            onReview={() => startSession("review")}
            onNavigate={setScreen}
            onBank={changeBank}
          />
        )}
        {screen === "study" && (
          <SessionScreen
            profile={profile}
            words={sessionWords}
            index={sessionIndex}
            revealed={revealed}
            mode={sessionMode}
            known={sessionKnown}
            again={sessionAgain}
            onReveal={() => setRevealed(true)}
            onAnswer={answerWord}
            onBack={() => {
              setSessionWords([])
              setScreen("home")
            }}
          />
        )}
        {screen === "review" && (
          <ReviewScreen
            profile={profile}
            words={words}
            dueCount={dueCount}
            onStart={() => startSession("review")}
            onBack={() => setScreen("home")}
          />
        )}
        {screen === "rewards" && (
          <RewardsScreen
            profile={profile}
            level={activeLevel}
            onUpdate={(rewards) =>
              updateProfile(profile.id, (current) => ({ ...current, rewards }))
            }
          />
        )}
        {screen === "records" && <RecordsScreen profile={profile} />}
        {screen === "settings" && (
          <SettingsScreen
            state={state}
            setState={setState}
            onBack={() => setScreen("home")}
            onReset={() => setConfirmReset(true)}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <button
              key={item.id}
              className={screen === item.id ? "active" : ""}
              onClick={() => {
                setSessionWords([])
                setScreen(item.id)
              }}
              aria-label={item.label}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          )
        })}
        <button
          className={screen === "settings" ? "active" : ""}
          onClick={() => setScreen("settings")}
          aria-label="设置"
        >
          <Settings size={20} />
          <span>设置</span>
        </button>
      </nav>

      {toast && <div className="toast" role="status">{toast}</div>}
      {showOnboarding && (
        <OnboardingModal
          profile={profile}
          notificationEmail={state.settings.notificationEmail}
          onClose={completeOnboarding}
        />
      )}
      {earnedReward && (
        <RewardModal
          record={earnedReward}
          profile={profile}
          onClose={() => setEarnedReward(null)}
          onRecords={() => {
            setEarnedReward(null)
            setScreen("records")
          }}
        />
      )}
      {confirmReset && (
        <Modal
          title="清空所有记录？"
          onClose={() => setConfirmReset(false)}
          tone="danger"
          footer={
            <>
              <SecondaryButton onClick={() => setConfirmReset(false)}>
                再想想
              </SecondaryButton>
              <PrimaryButton onClick={resetAll}>确认清空</PrimaryButton>
            </>
          }
        >
          <p className="modal-copy">
            两个档案的学习进度、奖励和记录都会清空，词库不会删除。
          </p>
        </Modal>
      )}
    </div>
  )
}
