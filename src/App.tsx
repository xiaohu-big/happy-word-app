import { useEffect, useRef, useState } from "react"
import {
  CalendarDays,
  Cloud,
  CloudOff,
  Home,
  Library,
  LoaderCircle,
  RotateCcw,
  Settings,
  UserRound,
} from "lucide-react"
import { fetchCloudStore, mergeUsers, syncCloudUsers } from "./cloud"
import {
  AuthScreen,
  BookshelfScreen,
  CalendarScreen,
  HomeScreen,
  OnboardingModal,
  QuizScreen,
  RecordsScreen,
  ReviewScreen,
  RewardModal,
  RewardsScreen,
  SettingsScreen,
  StudyCardScreen,
  SummaryScreen,
  VocabularyScreen,
} from "./components"
import {
  REVIEW_BATCH_SIZE,
  REWARD_MILESTONES,
  WORDS_PER_LEVEL,
} from "./config"
import { createRewardRecord, sendRewardEmail } from "./email"
import {
  ensureNewWordBatch,
  getLatestNewWordBatch,
  isNewWordBatchComplete,
} from "./learningBatch"
import {
  consumePronunciationPlan,
  ensurePronunciationPlan,
} from "./pronunciationPlan"
import {
  createUserAccount,
  emptyDailyStat,
  hashPassword,
  loadStore,
  saveStore,
  todayKey,
  updateUserInStore,
  usernameKey,
  verifyPassword,
} from "./state"
import {
  clearTrainingSession,
  loadTrainingSession,
  saveTrainingSession,
} from "./trainingSession"
import type {
  AppStore,
  BankKey,
  ExerciseKind,
  LearningData,
  NewWordBatch,
  PronunciationAccent,
  PronunciationGender,
  RewardMilestone,
  RewardRecord,
  Screen,
  TrainingSession,
  UserAccount,
  Word,
  WordCatalog,
} from "./types"
import {
  BrandMark,
  Modal,
  PrimaryButton,
  SecondaryButton,
} from "./ui"
import {
  abilityForExercise,
  countDueWords,
  countTomorrowReviews,
  createWarmupEntries,
  getAdaptiveNewWordLimit,
  getBankLearnedCount,
  getLevel,
  getRandomExerciseKind,
  getStubbornWords,
  getUniqueLearnedCount,
  isDue,
  isWordBankLoaded,
  loadWordCatalog,
  normalizeWordProgress,
  reviewWord,
  shuffle,
  wordKey,
  wordIdentityFromProgressKey,
  wordsForBank,
} from "./words"
import {
  prewarmPronunciations,
  type PronunciationClip,
} from "./pronunciation"
import { wordExampleTexts } from "./wordSenses"

const navItems = [
  { id: "home" as Screen, label: "今日", icon: Home },
  { id: "review" as Screen, label: "复习", icon: RotateCcw },
  { id: "bookshelf" as Screen, label: "书架", icon: Library },
  { id: "settings" as Screen, label: "我的", icon: UserRound },
]

const bankFromKey = (key: string) => key.split(":")[0] as BankKey
const vocabularyBanks: BankKey[] = ["gaokao", "cet4", "cet6", "tem8"]

const banksNeededForLearning = (learning: LearningData): BankKey[] => {
  const banks = new Set<BankKey>([learning.bank])
  learning.learned.forEach((key) => {
    const bank = bankFromKey(key)
    if (bank !== "all" && vocabularyBanks.includes(bank)) banks.add(bank)
  })
  return [...banks]
}

function LoadingScreen({ text = "正在翻开词库..." }: { text?: string }) {
  return (
    <div className="loading-screen">
      <BrandMark />
      <div className="book-loader" aria-hidden="true">
        <span />
        <span />
        <i />
      </div>
      <p>{text}</p>
    </div>
  )
}

function rewardTitleFor(learning: LearningData, milestone: RewardMilestone) {
  return (
    learning.rewardChoices[milestone.level] ||
    milestone.options[0] ||
    milestone.label
  )
}

export default function App() {
  const [store, setStore] = useState<AppStore>(() => loadStore())
  const [authMode, setAuthMode] = useState<"login" | "register">(
    () => (loadStore().users.length ? "login" : "register"),
  )
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState("")
  const [cloudReady, setCloudReady] = useState(false)
  const [cloudStatus, setCloudStatus] = useState<
    "loading" | "syncing" | "synced" | "error"
  >("loading")
  const [cloudError, setCloudError] = useState("")
  const [cloudConnectAttempt, setCloudConnectAttempt] = useState(0)
  const [catalog, setCatalog] = useState<WordCatalog | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [screen, setScreen] = useState<Screen>("home")
  const [wordListBank, setWordListBank] = useState<BankKey>("gaokao")
  const [training, setTraining] = useState<TrainingSession | null>(null)
  const [calendarReturnScreen, setCalendarReturnScreen] =
    useState<Screen>("home")
  const [warmupIndex, setWarmupIndex] = useState(0)
  const [cacheResumeTick, setCacheResumeTick] = useState(0)
  const [toast, setToast] = useState("")
  const [earnedReward, setEarnedReward] = useState<RewardRecord | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const toastTimer = useRef<number | undefined>(undefined)
  const rewardBusy = useRef(false)
  const authModeInitialized = useRef(false)
  const resumeAttemptedForUser = useRef("")

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    if (reduceMotion) return

    const selector = [
      ".home-context",
      ".quick-stats > div",
      ".plan-row",
      ".bank-card",
      ".bookshelf-entry",
      ".reward-peek",
      ".study-card",
      ".quiz-card",
      ".book-card",
      ".settings-section",
      ".reward-row",
      ".ability-summary-card",
      ".calendar-card",
      ".unit-list",
    ].join(",")
    let frame = 0
    let pending: PointerEvent | null = null

    const applyPointerLight = () => {
      frame = 0
      if (!pending) return
      const target =
        pending.target instanceof Element
          ? pending.target.closest<HTMLElement>(selector)
          : null
      if (!target) return
      const rect = target.getBoundingClientRect()
      const x = Math.max(0, Math.min(rect.width, pending.clientX - rect.left))
      const y = Math.max(0, Math.min(rect.height, pending.clientY - rect.top))
      target.style.setProperty("--surface-x", `${(x / rect.width) * 100}%`)
      target.style.setProperty("--surface-y", `${(y / rect.height) * 100}%`)
      target.style.setProperty(
        "--surface-tilt-x",
        `${(0.5 - y / rect.height) * 2.4}deg`,
      )
      target.style.setProperty(
        "--surface-tilt-y",
        `${(x / rect.width - 0.5) * 2.8}deg`,
      )
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return
      pending = event
      if (!frame) frame = window.requestAnimationFrame(applyPointerLight)
    }

    const resetPointerLight = (event: PointerEvent) => {
      const target =
        event.target instanceof Element
          ? event.target.closest<HTMLElement>(selector)
          : null
      if (!target) return
      if (event.relatedTarget && target.contains(event.relatedTarget as Node)) {
        return
      }
      target.style.removeProperty("--surface-x")
      target.style.removeProperty("--surface-y")
      target.style.removeProperty("--surface-tilt-x")
      target.style.removeProperty("--surface-tilt-y")
    }

    document.addEventListener("pointermove", handlePointerMove, { passive: true })
    document.addEventListener("pointerout", resetPointerLight, { passive: true })
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener("pointermove", handlePointerMove)
      document.removeEventListener("pointerout", resetPointerLight)
    }
  }, [])

  const currentUser =
    store.users.find((user) => user.id === store.sessionUserId) || null
  const learning = currentUser?.learning || null
  const today = todayKey()

  useEffect(() => {
    if (!currentUser || !catalog || navigator.onLine === false) return
    const currentBatch = getLatestNewWordBatch(
      currentUser.learning,
      today,
      currentUser.learning.bank,
    )
    const currentBatchComplete = currentBatch
      ? isNewWordBatchComplete(currentBatch, currentUser.learning.learned)
      : false
    const learned = new Set(currentUser.learning.learned)
    const remaining = currentBatch
      ? currentBatch.wordKeys
          .filter((key) => !learned.has(key))
          .map((key) => catalog.wordByProgressKey.get(key))
          .filter((word): word is NonNullable<typeof word> => Boolean(word))
      : []
    const roundSize =
      currentBatch?.wordKeys.length ||
      getAdaptiveNewWordLimit(
        countDueWords(currentUser.learning, catalog),
      )
    const plannedKeys = ensurePronunciationPlan(
      currentUser.id,
      currentUser.learning,
      catalog,
      today,
      roundSize,
      currentBatch && !currentBatchComplete ? 9 : 10,
    )
    const currentKeys = currentBatch
      ? remaining
          .map((word) => wordKey(currentUser.learning.bank, word.word))
      : plannedKeys.slice(0, roundSize)
    const futureKeys = currentBatch
      ? plannedKeys
      : plannedKeys.slice(roundSize)
    const warmup = currentUser.learning.warmups[today]

    const clips: PronunciationClip[] = []
    const queuedWords = new Set<string>()
    const queueWord = (word: Word | undefined) => {
      if (!word || queuedWords.has(word.word)) return
      queuedWords.add(word.word)
      clips.push({ text: word.word, mode: "word" })
      wordExampleTexts(word).forEach((example) => {
        clips.push({ text: example, mode: "sentence" })
      })
    }
    warmup?.entries.forEach((entry) => {
      queueWord(catalog.wordByProgressKey.get(entry.wordKey))
    })
    currentKeys
      .filter((key) => !learned.has(key))
      .forEach((key) => queueWord(catalog.wordByProgressKey.get(key)))
    futureKeys
      .filter((key) => !learned.has(key))
      .forEach((key) => queueWord(catalog.wordByProgressKey.get(key)))
    prewarmPronunciations(
      clips,
      currentUser.accent,
      currentUser.voiceGender,
    )
  }, [
    catalog,
    currentUser?.accent,
    currentUser?.id,
    currentUser?.learning.bank,
    currentUser?.learning.newWordBatches.length,
    currentUser?.learning.warmups[today]?.entries.length,
    currentUser?.voiceGender,
    cacheResumeTick,
    learning?.learned.length,
    today,
  ])

  useEffect(() => {
    const resumeCaching = () => {
      if (navigator.onLine && document.visibilityState === "visible") {
        setCacheResumeTick((tick) => tick + 1)
      }
    }
    window.addEventListener("online", resumeCaching)
    document.addEventListener("visibilitychange", resumeCaching)
    return () => {
      window.removeEventListener("online", resumeCaching)
      document.removeEventListener("visibilitychange", resumeCaching)
    }
  }, [])

  useEffect(() => {
    saveStore(store)
  }, [store])

  useEffect(() => {
    if (!currentUser || !training) return
    if (
      screen !== "study" &&
      screen !== "review" &&
      screen !== "summary"
    ) {
      return
    }
    saveTrainingSession(
      currentUser.id,
      currentUser.learning.bank,
      screen,
      training,
    )
  }, [
    currentUser?.id,
    currentUser?.learning.bank,
    screen,
    training,
  ])

  useEffect(() => {
    if (!currentUser || !catalog) return
    if (resumeAttemptedForUser.current === currentUser.id) return
    resumeAttemptedForUser.current = currentUser.id
    const stored = loadTrainingSession(currentUser.id)
    if (!stored || stored.bank !== currentUser.learning.bank) return
    setTraining(stored.session)
    setScreen(stored.session.completedAt ? "summary" : stored.screen)
  }, [
    catalog,
    currentUser?.id,
    currentUser?.learning.bank,
  ])

  useEffect(() => {
    let cancelled = false
    setCloudReady(false)
    setCloudStatus("loading")
    setCloudError("")

    fetchCloudStore()
      .then((cloud) => {
        if (cancelled) return
        setStore((current) => {
          const users = mergeUsers(current.users, cloud.users)
          return { ...current, users }
        })
        setCloudStatus("synced")
      })
      .catch((error) => {
        if (cancelled) return
        setCloudError(
          error instanceof Error ? error.message : "云端账户连接失败",
        )
        setCloudStatus("error")
      })
      .finally(() => {
        if (!cancelled) setCloudReady(true)
      })

    return () => {
      cancelled = true
    }
  }, [cloudConnectAttempt])

  useEffect(() => {
    if (!cloudReady || cloudStatus === "loading") return
    const timer = window.setTimeout(async () => {
      setCloudStatus("syncing")
      try {
        await syncCloudUsers(store.users)
        setCloudStatus("synced")
        setCloudError("")
      } catch (error) {
        setCloudStatus("error")
        setCloudError(
          error instanceof Error ? error.message : "云端同步失败",
        )
      }
    }, 650)

    return () => window.clearTimeout(timer)
  }, [cloudReady, store.users])

  useEffect(() => {
    if (!cloudReady || authModeInitialized.current) return
    authModeInitialized.current = true
    if (store.users.length) setAuthMode("login")
  }, [cloudReady, store.users.length])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [screen])

  useEffect(() => {
    if (!currentUser) {
      setLoading(false)
      setCatalog(null)
      return
    }
    let cancelled = false
    const watchdog = window.setTimeout(() => {
      if (cancelled) return
      setLoadError("词库加载时间较长，请检查网络后重新连接。")
      setLoading(false)
    }, 45_000)
    setLoading(true)
    setLoadError("")
    loadWordCatalog(banksNeededForLearning(currentUser.learning))
      .then((loaded) => {
        if (!cancelled) {
          setCatalog(loaded)
          setLoadError("")
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "词库加载失败")
        }
      })
      .finally(() => {
        window.clearTimeout(watchdog)
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
      window.clearTimeout(watchdog)
    }
  }, [currentUser?.id])

  const notify = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(""), 2800)
  }

  const updateLearning = (
    userId: string,
    update: (current: LearningData) => LearningData,
  ) => {
    setStore((current) =>
      updateUserInStore(current, userId, (user) => ({
        ...user,
        learning: update(user.learning),
      })),
    )
  }

  const persistNewWordBatch = (
    userId: string,
    batch: NewWordBatch,
  ) => {
    updateLearning(userId, (current) =>
      current.newWordBatches.some((item) => item.id === batch.id)
        ? current
        : {
            ...current,
            newWordBatches: [...current.newWordBatches, batch],
          },
    )
  }

  const changeAccent = (accent: PronunciationAccent) => {
    if (!currentUser) return
    setStore((current) =>
      updateUserInStore(current, currentUser.id, (user) => ({
        ...user,
        accent,
      })),
    )
    notify(accent === "us" ? "已切换为美式发音" : "已切换为英式发音")
  }

  const changeVoiceGender = (voiceGender: PronunciationGender) => {
    if (!currentUser) return
    setStore((current) =>
      updateUserInStore(current, currentUser.id, (user) => ({
        ...user,
        voiceGender,
      })),
    )
    notify(voiceGender === "male" ? "已切换为男声" : "已切换为女声")
  }

  const changeAvatar = (avatar: string) => {
    if (!currentUser) return
    setStore((current) =>
      updateUserInStore(current, currentUser.id, (user) => ({
        ...user,
        avatar,
      })),
    )
    notify("头像已更新")
  }

  const handleAuth = async (rawUsername: string, password: string) => {
    const username = rawUsername.trim()
    setAuthError("")
    if (username.length < 2) {
      setAuthError("用户名至少需要 2 个字符。")
      return
    }
    if (password.length < 6) {
      setAuthError("密码至少需要 6 位。")
      return
    }
    setAuthBusy(true)
    try {
      const key = usernameKey(username)
      let remoteUsers: UserAccount[] = []
      let cloudAvailable = false
      try {
        remoteUsers = (await fetchCloudStore()).users
        cloudAvailable = true
        setCloudStatus("synced")
        setCloudError("")
      } catch {
        if (authMode === "register") {
          setAuthError("云端账户服务暂时不可用，请检查网络后再注册。")
          return
        }
      }
      const candidates = mergeUsers(store.users, remoteUsers)

      if (authMode === "register") {
        if (candidates.some((user) => user.usernameKey === key)) {
          setAuthError("这个用户名已经注册，请直接登录。")
          return
        }
        const user = await createUserAccount(username, password)
        const registeredUsers = await syncCloudUsers([...candidates, user])
        setStore((current) => ({
          ...current,
          users: mergeUsers(current.users, registeredUsers.users),
          sessionUserId: user.id,
          lastUsername: user.username,
        }))
        setScreen("home")
      } else {
        const user = candidates.find((candidate) => candidate.usernameKey === key)
        if (!user) {
          setAuthError(
            cloudAvailable
              ? "没有找到这个账户，请先注册。"
              : "离线状态下没有找到本机缓存的账户，请联网后再登录。",
          )
          return
        }
        if (!(await verifyPassword(user.username, password, user.passwordHash))) {
          setAuthError("密码不正确，请重新输入。")
          return
        }
        const upgradedUser = user.passwordHash.startsWith("pbkdf2$")
          ? user
          : {
              ...user,
              passwordHash: await hashPassword(user.username, password),
            }
        const loggedInUser = {
          ...upgradedUser,
          lastLoginAt: Date.now(),
          updatedAt: Date.now(),
        }
        setStore((current) => ({
          ...current,
          sessionUserId: loggedInUser.id,
          lastUsername: loggedInUser.username,
          users: mergeUsers(
            current.users.filter((candidate) => candidate.id !== loggedInUser.id),
            [loggedInUser],
          ),
        }))
        setScreen("home")
      }
    } catch {
      setAuthError("账户处理失败，请刷新页面后重试。")
    } finally {
      setAuthBusy(false)
    }
  }

  const triggerRewards = async (
    user: UserAccount,
    milestones: RewardMilestone[],
    learnedCount: number,
  ) => {
    if (!milestones.length || rewardBusy.current) return
    rewardBusy.current = true
    try {
      const pendingRecords = milestones.map((milestone) =>
        createRewardRecord(
          milestone,
          rewardTitleFor(user.learning, milestone),
        ),
      )
      setStore((current) =>
        updateUserInStore(current, user.id, (account) => ({
          ...account,
          updatedAt: Date.now(),
          learning: {
            ...account.learning,
            records: [
              ...pendingRecords.filter(
                (record) =>
                  !account.learning.records.some(
                    (existing) =>
                      existing.milestoneId === record.milestoneId,
                  ),
              ),
              ...account.learning.records,
            ],
          },
        })),
      )
      if (pendingRecords[0]) setEarnedReward(pendingRecords[0])

      for (const [index, milestone] of milestones.entries()) {
        const pendingRecord = pendingRecords[index]
        const rewardTitle = pendingRecord.title
        const result = await sendRewardEmail(
          user.username,
          milestone,
          rewardTitle,
          learnedCount,
          pendingRecord,
        )
        setStore((current) =>
          updateUserInStore(current, user.id, (account) => ({
            ...account,
            updatedAt: Date.now(),
            learning: {
              ...account.learning,
              records: account.learning.records.map((record) =>
                record.id === pendingRecord.id ? result.record : record,
              ),
            },
          })),
        )
        setEarnedReward((current) =>
          current?.id === pendingRecord.id ? result.record : current,
        )
      }
    } finally {
      rewardBusy.current = false
    }
  }

  const startWarmup = () => {
    if (!currentUser || !catalog || !learning) return false
    const existing = learning.warmups[today]
    if (existing?.completedAt) {
      notify("今天的 5 词热身已经完成")
      return true
    }
    const entries = existing?.entries?.length
      ? existing.entries
      : createWarmupEntries(learning, catalog, 5)
    if (!entries.length) return false
    const nextWarmup = existing || {
      date: today,
      entries,
      answers: {},
    }
    if (!existing) {
      updateLearning(currentUser.id, (current) => ({
        ...current,
        warmups: { ...current.warmups, [today]: nextWarmup },
      }))
    }
    const nextIndex = entries.findIndex(
      (_, index) => !nextWarmup.answers[index],
    )
    setWarmupIndex(nextIndex >= 0 ? nextIndex : entries.length - 1)
    setTraining(null)
    setScreen("daily")
    return true
  }

  const startTraining = (mode: "study" | "review") => {
    if (!currentUser || !catalog || !learning) return
    if (training && !training.completedAt && training.mode === mode) {
      setScreen(mode)
      return
    }
    const storedSession = loadTrainingSession(currentUser.id)
    if (
      storedSession &&
      !storedSession.session.completedAt &&
      storedSession.bank === learning.bank &&
      storedSession.session.mode === mode
    ) {
      setTraining(storedSession.session)
      setScreen(mode)
      return
    }
    const pool = wordsForBank(catalog, learning.bank)
    const reviewBacklog = countDueWords(learning, catalog)
    const newWordTarget = getAdaptiveNewWordLimit(reviewBacklog)
    const latestBatch = getLatestNewWordBatch(
      learning,
      today,
      learning.bank,
    )
    const resumableBatch =
      latestBatch &&
      !isNewWordBatchComplete(latestBatch, learning.learned)
        ? latestBatch
        : null
    const batchResult =
      mode === "study" && !resumableBatch
        ? (() => {
            const sameDayFirstBatch = learning.newWordBatches
              .filter(
                (batch) =>
                  batch.date === today && batch.bank === learning.bank,
              )
              .sort((left, right) => left.round - right.round)[0]
            const roundSize =
              sameDayFirstBatch?.wordKeys.length || newWordTarget
            const plannedWordKeys = ensurePronunciationPlan(
              currentUser.id,
              learning,
              catalog,
              today,
              roundSize,
              10,
            )
            return ensureNewWordBatch(
              learning,
              catalog,
              today,
              newWordTarget,
              false,
              plannedWordKeys,
            )
          })()
        : null
    if (batchResult?.created && batchResult.batch) {
      persistNewWordBatch(currentUser.id, batchResult.batch)
      consumePronunciationPlan(
        currentUser.id,
        currentUser.learning.bank,
        today,
        batchResult.batch.wordKeys,
      )
    }
    const activeBatch: NewWordBatch | undefined =
      mode === "study" ? resumableBatch || batchResult?.batch : undefined
    const candidates = mode === "study"
      ? (activeBatch?.wordKeys || [])
          .filter((key) => !learning.learned.includes(key))
          .map((key) => catalog.wordByProgressKey.get(key))
          .filter((word): word is NonNullable<typeof word> => Boolean(word))
      : pool.filter((word) => {
          const key = wordKey(learning.bank, word.word)
          return (
            learning.learned.includes(key) && isDue(learning.progress[key])
          )
        })
    if (!candidates.length) {
      notify(
        mode === "study"
          ? activeBatch
            ? "本轮新词已完成，想加量可以开始下一轮"
            : "这个词库的新词已经全部记住，去复习吧"
          : "现在没有到期需要复习的单词",
      )
      return
    }
    const selected =
      mode === "study"
        ? candidates
        : shuffle(candidates).slice(0, REVIEW_BATCH_SIZE)
    const items = selected.map((word) => ({
      wordKey: wordKey(learning.bank, word.word),
      kind:
        mode === "study"
          ? ("dictation" as ExerciseKind)
          : getRandomExerciseKind(),
    }))
    setTraining({
      mode,
      phase: mode === "study" ? "learn" : "dictation",
      items,
      index: 0,
      correct: 0,
      wrong: 0,
      results: [],
      retryKeys: [],
      masteredKeys: [],
      viewedIndexes: [],
      initialLearnedCount: getUniqueLearnedCount(learning.learned),
      newWordTarget: mode === "study" ? selected.length : 0,
      startedAt: Date.now(),
      reason: mode === "review" ? "due" : undefined,
      drafts: {},
    })
    setScreen(mode)
  }

  const startNextStudyRound = () => {
    if (!currentUser || !catalog || !learning) return
    const latestBatch = getLatestNewWordBatch(
      learning,
      today,
      learning.bank,
    )
    if (!latestBatch || !isNewWordBatchComplete(latestBatch, learning.learned)) {
      startTraining("study")
      return
    }
    const nextTarget = latestBatch.wordKeys.length
    const plannedWordKeys = ensurePronunciationPlan(
      currentUser.id,
      learning,
      catalog,
      today,
      nextTarget,
      10,
    )
    const result = ensureNewWordBatch(
      learning,
      catalog,
      today,
      nextTarget,
      true,
      plannedWordKeys,
    )
    if (!result.batch || result.batch.id === latestBatch.id) {
      notify("当前没有可继续加量的新词，去复习吧")
      return
    }
    if (result.created) {
      persistNewWordBatch(currentUser.id, result.batch)
      consumePronunciationPlan(
        currentUser.id,
        currentUser.learning.bank,
        today,
        result.batch.wordKeys,
      )
    }
    const selected = result.batch.wordKeys
      .filter((key) => !learning.learned.includes(key))
      .map((key) => catalog.wordByProgressKey.get(key))
      .filter((word): word is NonNullable<typeof word> => Boolean(word))
    if (!selected.length) {
      notify("当前没有可继续加量的新词，去复习吧")
      return
    }
    setTraining({
      mode: "study",
      phase: "learn",
      items: selected.map((word) => ({
        wordKey: wordKey(learning.bank, word.word),
        kind: "dictation" as const,
      })),
      index: 0,
      correct: 0,
      wrong: 0,
      results: [],
      retryKeys: [],
      masteredKeys: [],
      viewedIndexes: [],
      initialLearnedCount: getUniqueLearnedCount(learning.learned),
      newWordTarget: selected.length,
      startedAt: Date.now(),
      drafts: {},
    })
    setScreen("study")
  }

  const startStudy = () => {
    if (!currentUser || !learning) return
    const warmup = learning.warmups[today]
    if (learning.learned.length > 0 && !warmup?.completedAt) {
      if (startWarmup()) return
    }
    startTraining("study")
  }

  const startReview = () => {
    startTraining("review")
  }

  const revealStudyCard = () => {
    setTraining((current) => {
      if (
        !current ||
        current.mode !== "study" ||
        current.phase !== "learn" ||
        current.viewedIndexes.includes(current.index)
      ) {
        return current
      }
      return {
        ...current,
        viewedIndexes: [...current.viewedIndexes, current.index],
      }
    })
  }

  const previousStudyCard = () => {
    setTraining((current) =>
      current &&
      current.mode === "study" &&
      current.phase === "learn" &&
      current.index > 0
        ? { ...current, index: current.index - 1 }
        : current,
    )
  }

  const advanceStudyCard = () => {
    setTraining((current) => {
      if (
        !current ||
        current.mode !== "study" ||
        current.phase !== "learn" ||
        !current.viewedIndexes.includes(current.index)
      ) {
        return current
      }
      if (current.index < current.items.length - 1) {
        return { ...current, index: current.index + 1 }
      }
      return {
        ...current,
        phase: "dictation",
        index: 0,
        correct: 0,
        wrong: 0,
      }
    })
  }

  const answerTraining = (
    correct: boolean,
    answer = "",
    skipped = false,
  ) => {
    if (
      !currentUser ||
      !catalog ||
      !training ||
      training.phase !== "dictation"
    ) {
      return
    }
    const item = training.items[training.index]
    const word = item ? catalog.wordByProgressKey.get(item.wordKey) : null
    if (!item || !word) return
    const wasLearned = currentUser.learning.learned.includes(item.wordKey)
    const isSpellingPass = item.kind === "dictation" && correct
    const isNewPass =
      training.mode === "study" && isSpellingPass && !wasLearned
    const learnedIdentity = wordIdentityFromProgressKey(item.wordKey)
    const wasCountedInAnotherModule = currentUser.learning.learned.some(
      (key) => wordIdentityFromProgressKey(key) === learnedIdentity,
    )
    const previousCount = getUniqueLearnedCount(currentUser.learning.learned)
    const previousLevel = getLevel(previousCount) + 1
    const nextLearned = isNewPass
      ? [...currentUser.learning.learned, item.wordKey]
      : currentUser.learning.learned
    const nextCount = getUniqueLearnedCount(nextLearned)
    const nextLevel = getLevel(nextCount) + 1
    const isNewUniqueWord = isNewPass && !wasCountedInAnotherModule
    const reached = REWARD_MILESTONES.filter(
      (milestone) =>
        milestone.level > previousLevel &&
        milestone.level <= nextLevel &&
        !currentUser.learning.records.some(
          (record) => record.milestoneId === milestone.id,
        ),
    )
    const stat = currentUser.learning.dailyStats[today] || emptyDailyStat()

    updateLearning(currentUser.id, (current) => ({
      ...current,
      learned: nextLearned,
      progress: {
        ...current.progress,
        [item.wordKey]: reviewWord(
          current.progress[item.wordKey],
          correct,
          abilityForExercise(item.kind),
        ),
      },
      dailyStats: {
        ...current.dailyStats,
        [today]: {
          newWords: stat.newWords + (isNewUniqueWord ? 1 : 0),
          reviews: stat.reviews + (training.mode === "review" ? 1 : 0),
          warmups: stat.warmups,
        },
      },
      lastStudyAt: Date.now(),
      totalSpellingPass:
        current.totalSpellingPass + (item.kind === "dictation" && correct ? 1 : 0),
      totalMistakes: current.totalMistakes + (correct ? 0 : 1),
    }))
    setTraining((current) => {
      if (!current) return current
      const shouldRetry =
        !correct &&
        !item.isRetry &&
        !current.retryKeys.includes(item.wordKey)
      const drafts = { ...(current.drafts || {}) }
      delete drafts[current.index]
      const masteredKeys =
        isSpellingPass && !current.masteredKeys.includes(item.wordKey)
          ? [...current.masteredKeys, item.wordKey]
          : current.masteredKeys
      return {
        ...current,
        correct: current.correct + (correct ? 1 : 0),
        wrong: current.wrong + (correct ? 0 : 1),
        items: shouldRetry
          ? [
              ...current.items,
              {
                wordKey: item.wordKey,
                kind: "dictation" as const,
                isRetry: true,
              },
            ]
          : current.items,
        retryKeys: shouldRetry
          ? [...current.retryKeys, item.wordKey]
          : current.retryKeys,
        masteredKeys,
        results: [
          ...current.results,
          {
            itemIndex: current.index,
            wordKey: item.wordKey,
            kind: item.kind,
            correct,
            skipped,
            isRetry: Boolean(item.isRetry),
            answer,
            answeredAt: Date.now(),
          },
        ],
        drafts,
      }
    })
    if (reached.length) {
      void triggerRewards(currentUser, reached, nextCount)
    }
  }

  const previousTraining = () => {
    setTraining((current) =>
      current && current.index > 0
        ? { ...current, index: current.index - 1 }
        : current,
    )
  }

  const updateTrainingDraft = (answer: string) => {
    setTraining((current) => {
      if (!current || current.phase !== "dictation") return current
      return {
        ...current,
        drafts: {
          ...(current.drafts || {}),
          [current.index]: answer,
        },
      }
    })
  }

  const advanceTraining = () => {
    if (!training) return
    if (
      !training.results.some((result) => result.itemIndex === training.index)
    ) {
      return
    }
    if (training.index >= training.items.length - 1) {
      setTraining((current) =>
        current
          ? { ...current, completedAt: current.completedAt || Date.now() }
          : current,
      )
      setScreen("summary")
      return
    }
    setTraining((current) =>
      current ? { ...current, index: current.index + 1 } : current,
    )
  }

  const startMistakePractice = (wordKeys: string[]) => {
    if (!currentUser || !catalog || !learning) return
    const uniqueKeys = [...new Set(wordKeys)].filter((key) =>
      catalog.wordByProgressKey.has(key),
    )
    if (!uniqueKeys.length) return
    const hasUnmasteredWords = uniqueKeys.some(
      (key) => !learning.learned.includes(key),
    )
    setTraining({
      mode: hasUnmasteredWords ? "study" : "review",
      phase: "dictation",
      reason: "mistakes",
      items: uniqueKeys.map((key) => ({
        wordKey: key,
        kind: "dictation" as const,
      })),
      index: 0,
      correct: 0,
      wrong: 0,
      results: [],
      retryKeys: [],
      masteredKeys: [],
      viewedIndexes: [],
      initialLearnedCount: getUniqueLearnedCount(learning.learned),
      newWordTarget: 0,
      startedAt: Date.now(),
      drafts: {},
    })
    setScreen(hasUnmasteredWords ? "study" : "review")
  }

  const answerWarmup = (correct: boolean, answer: string) => {
    if (!currentUser || !catalog || !learning) return
    const warmup = learning.warmups[today]
    const entry = warmup?.entries[warmupIndex]
    const word = entry
      ? catalog.wordByProgressKey.get(entry.wordKey)
      : undefined
    if (!warmup || !entry || !word) return
    const stat = learning.dailyStats[today] || emptyDailyStat()
    const answers = {
      ...warmup.answers,
      [warmupIndex]: {
        kind: entry.kind,
        answer,
        correct,
        answeredAt: Date.now(),
      },
    }
    const completed = Object.keys(answers).length >= warmup.entries.length
    updateLearning(currentUser.id, (current) => ({
      ...current,
      progress: {
        ...current.progress,
        [entry.wordKey]: reviewWord(
          current.progress[entry.wordKey],
          correct,
          abilityForExercise(entry.kind),
        ),
      },
      warmups: {
        ...current.warmups,
        [today]: {
          ...warmup,
          answers,
          completedAt: completed ? Date.now() : undefined,
        },
      },
      dailyStats: {
        ...current.dailyStats,
        [today]: {
          ...stat,
          warmups: stat.warmups + 1,
        },
      },
      lastStudyAt: Date.now(),
      totalSpellingPass:
        current.totalSpellingPass +
        (entry.kind === "dictation" && correct ? 1 : 0),
      totalMistakes: current.totalMistakes + (correct ? 0 : 1),
    }))
  }

  const advanceWarmup = () => {
    if (!learning) return
    const warmup = learning.warmups[today]
    if (!warmup) {
      setScreen("home")
      return
    }
    if (!warmup.answers[warmupIndex]) return
    const nextIndex = warmup.entries.findIndex(
      (_, index) => !warmup.answers[index],
    )
    if (nextIndex >= 0) {
      setWarmupIndex(nextIndex)
      return
    }
    startTraining("study")
  }

  const previousWarmup = () => {
    setWarmupIndex((current) => Math.max(0, current - 1))
  }

  const ensureWordBankAvailable = async (bank: BankKey) => {
    if (!catalog || isWordBankLoaded(catalog, bank)) return catalog
    const loaded = await loadWordCatalog([bank])
    setCatalog(loaded)
    return loaded
  }

  const changeBank = async (bank: BankKey) => {
    if (!currentUser) return
    const title =
      bank === "all"
        ? catalog?.manifest.all.title
        : catalog?.manifest.banks[bank].title
    if (!isWordBankLoaded(catalog, bank)) {
      notify(`正在加载 ${title || "词库"}...`)
      try {
        await ensureWordBankAvailable(bank)
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "词库加载失败，请检查网络后重试",
        )
        return
      }
    }
    updateLearning(currentUser.id, (current) => ({ ...current, bank }))
    setTraining(null)
    setScreen("home")
    if (title) notify(`已切换到 ${title}`)
  }

  const viewWordBank = async (bank: BankKey) => {
    const title =
      bank === "all"
        ? catalog?.manifest.all.title
        : catalog?.manifest.banks[bank].title
    if (!isWordBankLoaded(catalog, bank)) {
      notify(`正在加载 ${title || "词库"}...`)
      try {
        await ensureWordBankAvailable(bank)
      } catch (error) {
        notify(
          error instanceof Error
            ? error.message
            : "词库加载失败，请检查网络后重试",
        )
        return
      }
    }
    setWordListBank(bank)
    setTraining(null)
    setScreen("wordList")
  }

  const chooseReward = (level: number, title: string) => {
    if (!currentUser) return
    updateLearning(currentUser.id, (current) => ({
      ...current,
      rewardChoices: { ...current.rewardChoices, [level]: title },
    }))
  }

  const logout = () => {
    if (!currentUser) return
    resumeAttemptedForUser.current = ""
    setStore((current) => ({
      ...current,
      sessionUserId: null,
      lastUsername: currentUser.username,
    }))
    setTraining(null)
    setScreen("home")
    setAuthMode("login")
    setAuthError("")
  }

  const resetLearning = () => {
    if (!currentUser) return
    clearTrainingSession(currentUser.id)
    updateLearning(currentUser.id, () => ({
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
    }))
    setConfirmReset(false)
    setTraining(null)
    setScreen("home")
    notify("当前账户的学习记录已清空")
  }

  const completeOnboarding = () => {
    if (!currentUser) return
    setStore((current) => ({
      ...current,
      onboardingUserIds: current.onboardingUserIds.includes(currentUser.id)
        ? current.onboardingUserIds
        : [...current.onboardingUserIds, currentUser.id],
    }))
  }

  if (!cloudReady) {
    return <LoadingScreen text="正在连接你的学习账户..." />
  }

  if (cloudError && !store.users.length) {
    return (
      <div className="loading-screen loading-screen--error">
        <BrandMark />
        <h1>账户暂时没有连上</h1>
        <p>{cloudError}</p>
        <PrimaryButton
          icon={RotateCcw}
          onClick={() => setCloudConnectAttempt((attempt) => attempt + 1)}
        >
          重新连接
        </PrimaryButton>
      </div>
    )
  }

  if (!currentUser) {
    return (
      <AuthScreen
        mode={authMode}
        busy={authBusy}
        error={authError}
        lastUsername={store.lastUsername}
        onModeChange={(mode) => {
          setAuthMode(mode)
          setAuthError("")
        }}
        onSubmit={handleAuth}
      />
    )
  }

  if (loadError && !catalog) {
    return (
      <div className="loading-screen loading-screen--error">
        <BrandMark />
        <h1>词库没有打开</h1>
        <p>{loadError}</p>
        <PrimaryButton onClick={() => location.reload()}>重新连接</PrimaryButton>
      </div>
    )
  }

  if (loading || !catalog || !learning) {
    return <LoadingScreen />
  }

  const totalLearned = getUniqueLearnedCount(learning.learned)
  const bankLearned = getBankLearnedCount(learning.learned, learning.bank)
  const activeLevel = getLevel(totalLearned) + 1
  const learnedKeys = new Set(learning.learned)
  const bankTotal =
    learning.bank === "all"
      ? catalog.manifest.all.count
      : catalog.manifest.banks[learning.bank].count
  const bankTitle =
    learning.bank === "all"
      ? catalog.manifest.all.title
      : catalog.manifest.banks[learning.bank].title
  const activeWords = wordsForBank(catalog, learning.bank)
  const dueCount = activeWords.filter((word) => {
    const key = wordKey(learning.bank, word.word)
    return (
      learnedKeys.has(key) &&
      isDue(normalizeWordProgress(learning.progress[key]))
    )
  }).length
  const newWordTarget = getAdaptiveNewWordLimit(dueCount)
  const currentNewWordBatch = getLatestNewWordBatch(
    learning,
    today,
    learning.bank,
  )
  const currentBatchComplete = currentNewWordBatch
    ? isNewWordBatchComplete(currentNewWordBatch, learning.learned)
    : false
  const currentBatchRemaining = currentNewWordBatch
    ? currentNewWordBatch.wordKeys.filter(
        (key) => !learnedKeys.has(key),
      ).length
    : newWordTarget
  const tomorrowReviews = countTomorrowReviews(learning, catalog)
  const stubbornWords = getStubbornWords(learning, catalog)
  const todayStat = learning.dailyStats[today]
  const warmup = learning.warmups[today]
  const warmupEntry = warmup?.entries[warmupIndex]
  const warmupWord = warmupEntry
    ? catalog.wordByProgressKey.get(warmupEntry.wordKey)
    : null
  const warmupPool = warmupEntry
    ? wordsForBank(catalog, bankFromKey(warmupEntry.wordKey))
    : []
  const trainingItem = training?.items[training.index]
  const trainingAnswer = training?.results.find(
    (result) => result.itemIndex === training.index,
  )
  const trainingWord = trainingItem
    ? catalog.wordByProgressKey.get(trainingItem.wordKey)
    : null
  const trainingPool = trainingItem
    ? wordsForBank(catalog, bankFromKey(trainingItem.wordKey))
    : []
  const showOnboarding = !store.onboardingUserIds.includes(currentUser.id)
  const cloudStatusLabel =
    cloudStatus === "synced"
      ? "学习记录已同步"
      : cloudStatus === "error"
        ? "同步失败，点击重试"
        : "正在同步学习记录"
  const focusMode =
    screen === "study" ||
    screen === "daily" ||
    screen === "summary" ||
    (screen === "review" && Boolean(training))
  const openCalendar = () => {
    if (screen === "calendar") {
      setScreen(calendarReturnScreen)
      return
    }
    setCalendarReturnScreen(screen)
    setScreen("calendar")
  }

  return (
    <div className={`app-shell ${focusMode ? "app-shell--focus" : ""}`}>
      <div className="app-ambient" aria-hidden="true">
        <span />
        <span />
        <i />
      </div>
      <header className="topbar">
        <BrandMark />
        <div className="topbar__account">
          <button
            className={`topbar-icon-button ${
              screen === "calendar" ? "active" : ""
            }`}
            onClick={openCalendar}
            type="button"
            title="学习日历"
            aria-label="学习日历"
          >
            <CalendarDays size={16} />
          </button>
          <button
            className={`cloud-status cloud-status--${cloudStatus}`}
            onClick={() => {
              if (cloudStatus === "error") {
                setCloudConnectAttempt((attempt) => attempt + 1)
              }
            }}
            type="button"
            title={cloudStatusLabel}
            aria-label={cloudStatusLabel}
            disabled={cloudStatus !== "error"}
          >
            {cloudStatus === "error" ? (
              <CloudOff size={15} />
            ) : cloudStatus === "synced" ? (
              <Cloud size={15} />
            ) : (
              <LoaderCircle className="spin" size={15} />
            )}
          </button>
          <button
            className="user-chip"
            onClick={() => setScreen("settings")}
            type="button"
            title="打开我的账户"
          >
            <span className="user-chip__avatar">
              {currentUser.avatar ? (
                <img src={currentUser.avatar} alt="" />
              ) : (
                <UserRound size={15} />
              )}
            </span>
            <span>{currentUser.username}</span>
          </button>
        </div>
      </header>

      <main className="main-content">
        {screen === "home" && (
          <HomeScreen
            user={currentUser}
            learning={learning}
            manifest={catalog.manifest}
            activeLevel={activeLevel}
            totalLearned={totalLearned}
            bankLearned={bankLearned}
            bankTotal={bankTotal}
            dueCount={dueCount}
            newWordTarget={newWordTarget}
            currentBatch={currentNewWordBatch}
            currentBatchComplete={currentBatchComplete}
            currentBatchRemaining={currentBatchRemaining}
            todayNewWords={todayStat?.newWords || 0}
            onStart={
              currentBatchComplete ? startNextStudyRound : startStudy
            }
            onWarmup={() => {
              if (!startWarmup()) {
                notify("今天还没有需要热身的旧词，先背诵新词吧")
              }
            }}
            onReview={startReview}
            onNavigate={setScreen}
            onBank={changeBank}
            onViewBank={(bank) => void viewWordBank(bank)}
            onOpenBookshelf={() => setScreen("bookshelf")}
          />
        )}
        {screen === "wordList" && (
          <VocabularyScreen
            title={
              wordListBank === "all"
                ? catalog.manifest.all.title
                : catalog.manifest.banks[wordListBank].title
            }
            bank={wordListBank}
            words={wordsForBank(catalog, wordListBank)}
            learning={learning}
            accent={currentUser.accent}
            voiceGender={currentUser.voiceGender}
            onBack={() => setScreen("home")}
          />
        )}
        {screen === "bookshelf" && (
          <BookshelfScreen
            accent={currentUser.accent}
            voiceGender={currentUser.voiceGender}
            onBack={() => setScreen("home")}
          />
        )}
        {screen === "study" &&
          training &&
          training.phase === "learn" &&
          trainingWord &&
          trainingItem && (
            <StudyCardScreen
              key={`learn-${training.startedAt}-${training.index}`}
              word={trainingWord}
              index={training.index}
              total={training.items.length}
              roundWords={training.items
                .map((item) => catalog.wordByProgressKey.get(item.wordKey))
                .filter((word): word is Word => Boolean(word))}
              moduleTitle={bankTitle}
              progress={learning.progress[trainingItem.wordKey]}
              accent={currentUser.accent}
              voiceGender={currentUser.voiceGender}
              revealed={training.viewedIndexes.includes(training.index)}
              onReveal={revealStudyCard}
              onPrevious={previousStudyCard}
              onNext={advanceStudyCard}
              onBack={() => {
                setTraining(null)
                setScreen("home")
              }}
            />
          )}
        {screen === "study" &&
          training &&
          training.phase === "dictation" &&
          trainingWord &&
          trainingItem && (
            <QuizScreen
              key={`study-${training.startedAt}-${training.index}`}
              title={
                training.reason === "mistakes" ? "错词重练" : "默写新词"
              }
              description={`${bankTitle} · ${
                training.reason === "mistakes"
                  ? "拼写巩固"
                  : "中文释义写英文"
              } · ${training.index + 1}/${training.items.length}`}
              word={trainingWord}
              kind={trainingItem.kind}
              isRetry={trainingItem.isRetry}
              progress={learning.progress[trainingItem.wordKey]}
              accent={currentUser.accent}
              voiceGender={currentUser.voiceGender}
              pool={trainingPool}
              index={training.index}
              total={training.items.length}
              known={training.correct}
              wrong={training.wrong}
              initialAnswer={trainingAnswer}
              initialDraft={training.drafts?.[training.index]}
              onDraftChange={updateTrainingDraft}
              onAnswer={answerTraining}
              onPrevious={previousTraining}
              onAdvance={advanceTraining}
              onBack={() => {
                setTraining(null)
                setScreen("home")
              }}
            />
          )}
        {screen === "review" && !training && (
          <ReviewScreen
            learning={learning}
            words={activeWords}
            moduleTitle={bankTitle}
            dueCount={dueCount}
            accent={currentUser.accent}
            voiceGender={currentUser.voiceGender}
            onStart={startReview}
            onBack={() => setScreen("home")}
          />
        )}
        {screen === "review" && training && trainingWord && trainingItem && (
          <QuizScreen
            key={`review-${training.startedAt}-${training.index}`}
            title={
              training.reason === "mistakes" ? "错词重练" : "间隔复习"
            }
            description={`${bankTitle} · ${training.index + 1}/${training.items.length} · ${
              training.reason === "mistakes" ? "拼写巩固" : "混合题型"
            }`}
            word={trainingWord}
            kind={trainingItem.kind}
            isRetry={trainingItem.isRetry}
            progress={learning.progress[trainingItem.wordKey]}
            accent={currentUser.accent}
            voiceGender={currentUser.voiceGender}
            pool={trainingPool}
            index={training.index}
            total={training.items.length}
            known={training.correct}
            wrong={training.wrong}
            initialAnswer={trainingAnswer}
            initialDraft={training.drafts?.[training.index]}
            onDraftChange={updateTrainingDraft}
            onAnswer={answerTraining}
            onPrevious={previousTraining}
            onAdvance={advanceTraining}
            onBack={() => {
              setTraining(null)
              setScreen("review")
            }}
          />
        )}
        {screen === "daily" && warmup && warmupWord && warmupEntry && (
          <QuizScreen
            key={`warmup-${today}-${warmupIndex}`}
            title="每日 5 词热身"
            description={`旧词唤醒 · ${warmupIndex + 1}/${warmup.entries.length}`}
            word={warmupWord}
            kind={warmupEntry.kind}
            accent={currentUser.accent}
            voiceGender={currentUser.voiceGender}
            pool={warmupPool}
            index={warmupIndex}
            total={warmup.entries.length}
            known={
              Object.values(warmup.answers).filter((answer) => answer.correct)
                .length
            }
            wrong={
              Object.values(warmup.answers).filter((answer) => !answer.correct)
                .length
            }
            initialAnswer={warmup.answers[warmupIndex]}
            onAnswer={answerWarmup}
            onPrevious={previousWarmup}
            onAdvance={advanceWarmup}
            onBack={() => setScreen("home")}
            finalLabel="完成热身，开始新词"
          />
        )}
        {screen === "summary" && training && (
          <SummaryScreen
            session={training}
            learning={learning}
            words={activeWords}
            moduleTitle={bankTitle}
            tomorrowReviews={tomorrowReviews}
            stubbornWords={stubbornWords}
            totalLearned={totalLearned}
            activeLevel={activeLevel}
            onHome={() => {
              clearTrainingSession(currentUser.id)
              setTraining(null)
              setScreen("home")
            }}
            onReview={() => {
              clearTrainingSession(currentUser.id)
              setTraining(null)
              setScreen("review")
            }}
            onRetryMistakes={() => {
              const mistakeKeys = training.results
                .filter((result) => !result.correct || result.skipped)
                .map((result) => result.wordKey)
              startMistakePractice(mistakeKeys)
            }}
          />
        )}
        {screen === "rewards" && (
          <RewardsScreen
            learning={learning}
            activeLevel={activeLevel}
            onChoice={chooseReward}
            onRecords={() => setScreen("records")}
            onBack={() => setScreen("home")}
          />
        )}
        {screen === "calendar" && (
          <CalendarScreen
            learning={learning}
            onBack={() => setScreen(calendarReturnScreen)}
          />
        )}
        {screen === "records" && (
          <RecordsScreen
            learning={learning}
            onBack={() => setScreen("rewards")}
          />
        )}
        {screen === "settings" && (
          <SettingsScreen
            user={currentUser}
            onAccentChange={changeAccent}
            onVoiceGenderChange={changeVoiceGender}
            onAvatarChange={changeAvatar}
            onBack={() => setScreen("home")}
            onLogout={logout}
            onReset={() => setConfirmReset(true)}
          />
        )}
      </main>

      <nav className="bottom-nav" aria-label="主导航">
        {navItems.map((item) => {
          const Icon = item.icon
          const active =
            (item.id === "home" &&
              (screen === "home" ||
                screen === "wordList" ||
                screen === "daily" ||
                screen === "study" ||
                screen === "rewards" ||
                screen === "records" ||
                screen === "calendar" ||
                (screen === "summary" && training?.mode === "study"))) ||
            (item.id === "review" &&
              (screen === "review" ||
                (screen === "summary" && training?.mode === "review"))) ||
            (item.id === "bookshelf" && screen === "bookshelf") ||
            (item.id === "settings" && screen === "settings")
          return (
            <button
              key={item.id}
              className={active ? "active" : ""}
              onClick={() => {
                if (training?.completedAt && currentUser) {
                  clearTrainingSession(currentUser.id)
                }
                if (item.id === "home") {
                  setTraining(null)
                  setScreen("home")
                } else if (item.id === "review") {
                  setTraining(null)
                  setScreen("review")
                } else {
                  setTraining(null)
                  setScreen(item.id)
                }
              }}
              aria-label={item.label}
              type="button"
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          )
        })}
      </nav>

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {showOnboarding && (
        <OnboardingModal onClose={completeOnboarding} />
      )}
      {earnedReward && (
        <RewardModal
          record={earnedReward}
          onClose={() => setEarnedReward(null)}
          onRecords={() => {
            setEarnedReward(null)
            setScreen("records")
          }}
        />
      )}
      {confirmReset && (
        <Modal
          title="清空当前账户的学习记录？"
          onClose={() => setConfirmReset(false)}
          tone="danger"
          footer={
            <>
              <SecondaryButton onClick={() => setConfirmReset(false)}>
                再想想
              </SecondaryButton>
              <PrimaryButton onClick={resetLearning}>确认清空</PrimaryButton>
            </>
          }
        >
          <p className="modal-copy">
            单词进度、日历、热身记录和奖励记录都会清空，账户仍会保留。
          </p>
        </Modal>
      )}
    </div>
  )
}
