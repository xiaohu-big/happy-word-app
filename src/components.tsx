import { useEffect, useMemo, useRef, useState } from "react"
import type { CSSProperties } from "react"
import { createPortal } from "react-dom"
import {
  ArrowRight,
  BookCheck,
  BookOpen,
  BookText,
  CalendarDays,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  ExternalLink,
  Flame,
  Gift,
  Headphones,
  KeyRound,
  Library,
  List,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  RotateCcw,
  Search,
  School,
  SkipForward,
  Sparkles,
  Trophy,
  UserRound,
  Volume2,
  XCircle,
} from "lucide-react"
import {
  APP_NAME,
  DAILY_NEW_WORD_LIMIT,
  DAILY_WARMUP_SIZE,
  REVIEW_BATCH_SIZE,
  REWARD_MILESTONES,
  STUBBORN_WRONG_THRESHOLD,
  WORDS_PER_LEVEL,
} from "./config"
import {
  currentMonthKey,
  dateFromKey,
  todayKey,
} from "./state"
import { loadBookshelfIndex, loadTextbook } from "./bookshelf"
import type {
  AbilityKey,
  BankKey,
  DailyStat,
  ExerciseKind,
  LearningData,
  Manifest,
  NewWordBatch,
  PronunciationAccent,
  PronunciationGender,
  RewardRecord,
  Screen,
  TextbookBook,
  TextbookIndex,
  TextbookIndexBook,
  TextbookStage,
  TextbookUnit,
  TrainingSession,
  UserAccount,
  Word,
  WordProgress,
} from "./types"
import {
  abilityForExercise,
  getMeaningChoices,
  getSpellingDiff,
  getUniqueLearnedCount,
  isAnswerCorrect,
  isDue,
  normalizeWordProgress,
  wordKey,
  wordIdentityFromProgressKey,
} from "./words"
import { lunarDateLabels } from "./lunar"
import type { LunarDateLabel } from "./lunar"
import {
  oxfordDefinitionUrl,
  parseWordSenses,
  wordExampleTexts,
  wordSenseLabel,
} from "./wordSenses"
import {
  playPronunciation,
  playSentence,
  prewarmPronunciations,
  stopPronunciation,
  type PronunciationClip,
} from "./pronunciation"
import {
  BrandMark,
  EmptyState,
  Modal,
  PageHeader,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
} from "./ui"

const bankKeys = ["gaokao", "cet4", "cet6", "tem8"] as const
const bankColors: Record<BankKey, string> = {
  gaokao: "yellow",
  cet4: "green",
  cet6: "blue",
  tem8: "coral",
  all: "ink",
}
const bankEntries: BankKey[] = [...bankKeys, "all"]
const weekdays = ["一", "二", "三", "四", "五", "六", "日"]

const textbookEditionOf = (entry: TextbookIndexBook) => {
  if (entry.id.startsWith("pep-") || entry.id.startsWith("pep2019-")) {
    return "pep"
  }
  if (entry.id.startsWith("bnu-")) return "bnu"
  return "other"
}

function PronunciationButton({
  word,
  className = "speaker-button speaker-button--inline",
  icon = "volume",
  iconSize = 20,
  mode = "word",
  accent = "uk",
  voiceGender = "female",
}: {
  word: string
  className?: string
  icon?: "volume" | "headphones"
  iconSize?: number
  mode?: "word" | "sentence"
  accent?: PronunciationAccent
  voiceGender?: PronunciationGender
}) {
  const [status, setStatus] = useState<"idle" | "loading" | "playing" | "error">(
    "idle",
  )
  const requestId = useRef(0)
  const resetTimer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      requestId.current += 1
      window.clearTimeout(resetTimer.current)
      stopPronunciation()
    },
    [],
  )

  const play = async () => {
    const id = requestId.current + 1
    requestId.current = id
    window.clearTimeout(resetTimer.current)
    setStatus("loading")
    try {
      const play = mode === "sentence" ? playSentence : playPronunciation
      await play(word, () => {
        if (requestId.current === id) setStatus("playing")
      }, accent, voiceGender)
      if (requestId.current === id) setStatus("idle")
    } catch {
      if (requestId.current !== id) return
      setStatus("error")
      resetTimer.current = window.setTimeout(() => setStatus("idle"), 1800)
    }
  }

  const Icon = icon === "headphones" ? Headphones : Volume2
  const voiceLabel = `${accent === "us" ? "美式" : "英式"}${
    voiceGender === "male" ? "男声" : "女声"
  }`
  const playbackLabel =
    mode === "sentence"
      ? `${voiceLabel}例句朗读`
      : `${voiceLabel}发音`
  const statusLabel =
    status === "loading"
      ? `正在加载${playbackLabel}`
      : status === "playing"
        ? `正在播放${playbackLabel}`
        : status === "error"
          ? `${playbackLabel}播放失败，请再试一次`
          : mode === "sentence"
            ? "朗读英文例句"
            : `听${playbackLabel}`

  return (
    <button
      className={`pronunciation-button pronunciation-button--${status} ${className}`}
      data-pronunciation-mode={mode}
      data-accent={accent}
      data-voice-gender={voiceGender}
      onClick={() => void play()}
      aria-busy={status === "loading"}
      aria-label={statusLabel}
      title={statusLabel}
      type="button"
    >
      {status === "loading" ? (
        <LoaderCircle className="spin" size={iconSize} />
      ) : (
        <Icon size={iconSize} />
      )}
      {status === "playing" && <span className="pronunciation-ring" />}
      <span className="visually-hidden" role="status">
        {statusLabel}
      </span>
    </button>
  )
}

function WordSenseList({
  word,
  accent,
  voiceGender,
  showExamples = true,
  className = "",
}: {
  word: Word
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  showExamples?: boolean
  className?: string
}) {
  const senses = useMemo(() => parseWordSenses(word), [word])

  return (
    <div className={`word-sense-list ${className}`.trim()}>
      {senses.map((sense, index) => (
        <article
          className="word-sense"
          key={`${sense.pos}-${sense.definition}-${index}`}
        >
          <div className="word-sense__heading">
            <span className="word-sense__pos">{wordSenseLabel(sense.pos)}</span>
            <span className="word-sense__pos-code">
              {sense.pos.toLocaleUpperCase("en-US")}
            </span>
          </div>
          <p>{sense.definition || "暂无中文释义。"}</p>
          {showExamples && sense.example && (
            <div className="example word-sense__example">
              <div className="example__sentence">
                <strong>{sense.example}</strong>
                <PronunciationButton
                  word={sense.example}
                  mode="sentence"
                  accent={accent}
                  voiceGender={voiceGender}
                  className="speaker-button speaker-button--sentence"
                  iconSize={15}
                />
              </div>
              {sense.exampleCn && <span>{sense.exampleCn}</span>}
              {sense.source === "oxford" && (
                <a
                  className="word-sense__source"
                  href={sense.sourceUrl || oxfordDefinitionUrl(word.word)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Oxford 例句
                  <ExternalLink size={10} />
                </a>
              )}
            </div>
          )}
          {showExamples && !sense.example && (
            <small className="word-sense__missing">该词性暂无可靠例句</small>
          )}
        </article>
      ))}
      <a
        className="word-sense-list__oxford"
        href={oxfordDefinitionUrl(word.word)}
        target="_blank"
        rel="noreferrer"
      >
        查看牛津词典
        <ExternalLink size={13} />
      </a>
    </div>
  )
}

const exerciseLabel = (kind: ExerciseKind) =>
  kind === "dictation"
    ? "中文释义写英文"
    : kind === "en-to-cn"
      ? "英文选中文"
      : "听发音选中文"

function SessionNavigation({
  onPrevious,
  onNext,
  previousDisabled,
  nextDisabled,
  nextLabel,
}: {
  onPrevious: () => void
  onNext: () => void
  previousDisabled: boolean
  nextDisabled?: boolean
  nextLabel: string
}) {
  return (
    <nav className="session-navigation" aria-label="学习卡片导航">
      <SecondaryButton
        icon={ChevronLeft}
        onClick={onPrevious}
        disabled={previousDisabled}
        full
      >
        上一个
      </SecondaryButton>
      <PrimaryButton
        icon={ChevronRight}
        onClick={onNext}
        disabled={nextDisabled}
        full
      >
        {nextLabel}
      </PrimaryButton>
    </nav>
  )
}

const abilityMeta: Array<{
  key: AbilityKey
  label: string
  testedLabel: string
  icon: typeof Eye
}> = [
  { key: "recognition", label: "认词", testedLabel: "已认出", icon: Eye },
  { key: "listening", label: "听音", testedLabel: "已听懂", icon: Headphones },
  { key: "spelling", label: "拼写", testedLabel: "拼写掌握", icon: BookCheck },
]

function AbilityStrip({
  progress: rawProgress,
  active,
}: {
  progress?: Partial<WordProgress>
  active?: AbilityKey
}) {
  const progress = normalizeWordProgress(rawProgress)
  return (
    <div className="ability-strip" aria-label="单词能力状态">
      {abilityMeta.map((ability) => {
        const Icon = ability.icon
        const entry = progress?.abilities[ability.key]
        const tested = Boolean(entry && (entry.correct > 0 || entry.wrong > 0))
        const mastered = entry?.lastResult === "known"
        return (
          <span
            key={ability.key}
            className={`${active === ability.key ? "active" : ""} ${
              tested ? (mastered ? "mastered" : "learning") : ""
            }`}
          >
            <Icon size={13} />
            <b>{ability.label}</b>
            <small>
              {tested ? (mastered ? ability.testedLabel : "需再练") : "待测"}
            </small>
          </span>
        )
      })}
    </div>
  )
}

export function AuthScreen({
  mode,
  busy,
  error,
  lastUsername,
  onModeChange,
  onSubmit,
}: {
  mode: "login" | "register"
  busy: boolean
  error: string
  lastUsername: string
  onModeChange: (mode: "login" | "register") => void
  onSubmit: (username: string, password: string) => void
}) {
  const [username, setUsername] = useState(lastUsername)
  const [password, setPassword] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    if (lastUsername && !username) setUsername(lastUsername)
  }, [lastUsername, username])

  return (
    <main className="auth-page">
      <div className="auth-stage" aria-hidden="true">
        <span />
        <span />
        <i />
        <b>FOCUS</b>
      </div>
      <section className="auth-panel" aria-label="账户登录">
        <div className="auth-brand">
          <BrandMark />
          <span className="auth-spark" aria-hidden="true">
            <Sparkles size={18} />
          </span>
        </div>
        <div className="auth-copy">
          <span className="eyebrow">
            <BookCheck size={14} /> 每天写对，才算记住
          </span>
          <h1>{mode === "login" ? "继续今天的单词" : "创建你的学习账户"}</h1>
          <p>
            {mode === "login"
              ? "登录后会从云端恢复自己的学习进度。"
              : "注册后可在手机、电脑等不同设备继续学习。"}
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="登录或注册">
          <button
            className={mode === "login" ? "active" : ""}
            onClick={() => onModeChange("login")}
            role="tab"
            aria-selected={mode === "login"}
            type="button"
          >
            登录
          </button>
          <button
            className={mode === "register" ? "active" : ""}
            onClick={() => onModeChange("register")}
            role="tab"
            aria-selected={mode === "register"}
            type="button"
          >
            注册
          </button>
        </div>

        <form
          className="auth-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!busy) onSubmit(username, password)
          }}
        >
          <label>
            <span>用户名</span>
            <span className="input-with-icon">
              <UserRound size={18} />
              <input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                maxLength={24}
                placeholder="输入用户名"
                required
              />
            </span>
          </label>
          <label>
            <span>密码</span>
            <span className="input-with-icon">
              <KeyRound size={18} />
              <input
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                minLength={6}
                placeholder="至少 6 位"
                required
              />
              <button
                className="password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                type="button"
                title={showPassword ? "隐藏密码" : "显示密码"}
                aria-label={showPassword ? "隐藏密码" : "显示密码"}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>
          {error && (
            <p className="auth-error" role="alert">
              {error}
            </p>
          )}
          <PrimaryButton type="submit" disabled={busy} full>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={18} />
                正在进入...
              </>
            ) : (
              <>
                {mode === "login" ? "登录" : "注册并开始"}
                <ArrowRight size={18} />
              </>
            )}
          </PrimaryButton>
        </form>
        <p className="auth-local-note">
          <LockKeyhole size={13} /> 账户云端同步 · 同一设备保持登录
        </p>
      </section>
    </main>
  )
}

function HomeParticleField() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context) return

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    const pointer = { x: -200, y: -200, active: false }
    let width = 0
    let height = 0
    let frame = 0
    let particles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      radius: number
      alpha: number
      tone: number
      phase: number
    }> = []

    const createParticle = () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.16,
      vy: (Math.random() - 0.5) * 0.14,
      radius: 0.7 + Math.random() * 1.8,
      alpha: 0.2 + Math.random() * 0.55,
      tone: Math.floor(Math.random() * 3),
      phase: Math.random() * Math.PI * 2,
    })

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = width < 360 ? 16 : width < 620 ? 22 : 32
      particles = Array.from({ length: count }, createParticle)
    }

    const trackPointer = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = event.clientX - rect.left
      pointer.y = event.clientY - rect.top
      pointer.active =
        pointer.x >= 0 &&
        pointer.x <= rect.width &&
        pointer.y >= 0 &&
        pointer.y <= rect.height
    }

    const clearPointer = () => {
      pointer.active = false
    }

    const colors = [
      "202, 231, 222",
      "232, 207, 135",
      "255, 255, 255",
    ]

    const draw = () => {
      context.clearRect(0, 0, width, height)
      const now = performance.now()

      for (const particle of particles) {
        if (!reduceMotion) {
          particle.x += particle.vx
          particle.y += particle.vy
          particle.vx += Math.sin(now / 2200 + particle.phase) * 0.0015
          particle.vy += Math.cos(now / 2600 + particle.phase) * 0.0012

          if (pointer.active) {
            const dx = particle.x - pointer.x
            const dy = particle.y - pointer.y
            const distance = Math.hypot(dx, dy)
            if (distance > 0 && distance < 96) {
              const force = (1 - distance / 96) * 0.06
              particle.vx += (dx / distance) * force
              particle.vy += (dy / distance) * force
            }
          }

          particle.vx *= 0.995
          particle.vy *= 0.995
          if (particle.x < -12) particle.x = width + 12
          if (particle.x > width + 12) particle.x = -12
          if (particle.y < -12) particle.y = height + 12
          if (particle.y > height + 12) particle.y = -12
        }

        context.beginPath()
        context.fillStyle = `rgba(${colors[particle.tone]}, ${particle.alpha})`
        context.arc(
          particle.x,
          particle.y,
          particle.radius,
          0,
          Math.PI * 2,
        )
        context.fill()
      }

      if (pointer.active) {
        context.beginPath()
        context.strokeStyle = "rgba(202, 231, 222, 0.2)"
        context.lineWidth = 0.8
        for (const particle of particles) {
          const distance = Math.hypot(
            particle.x - pointer.x,
            particle.y - pointer.y,
          )
          if (distance < 92) {
            context.moveTo(particle.x, particle.y)
            context.lineTo(pointer.x, pointer.y)
          }
        }
        context.stroke()
      }

      if (!reduceMotion) frame = window.requestAnimationFrame(draw)
    }

    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(resize)
    resizeObserver?.observe(canvas)
    window.addEventListener("resize", resize)
    window.addEventListener("pointermove", trackPointer, { passive: true })
    window.addEventListener("pointerdown", trackPointer, { passive: true })
    window.addEventListener("blur", clearPointer)
    resize()
    draw()

    return () => {
      window.cancelAnimationFrame(frame)
      resizeObserver?.disconnect()
      window.removeEventListener("resize", resize)
      window.removeEventListener("pointermove", trackPointer)
      window.removeEventListener("pointerdown", trackPointer)
      window.removeEventListener("blur", clearPointer)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="home-particle-field"
      aria-hidden="true"
    />
  )
}

function useHomeHeroMotion() {
  const heroRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    let frame = 0
    let pendingEvent: PointerEvent | null = null
    let pressTimer = 0

    const applyMotion = () => {
      frame = 0
      const event = pendingEvent
      if (!event) return
      const rect = hero.getBoundingClientRect()
      const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left))
      const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top))
      hero.style.setProperty("--light-x", `${(x / rect.width) * 100}%`)
      hero.style.setProperty("--light-y", `${(y / rect.height) * 100}%`)

      if (!reduceMotion && event.pointerType !== "touch") {
        hero.style.setProperty(
          "--tilt-x",
          `${(0.5 - y / rect.height) * 4.2}deg`,
        )
        hero.style.setProperty(
          "--tilt-y",
          `${(x / rect.width - 0.5) * 5.4}deg`,
        )
      }
    }

    const onPointerMove = (event: PointerEvent) => {
      pendingEvent = event
      if (!frame) frame = window.requestAnimationFrame(applyMotion)
    }

    const resetMotion = () => {
      hero.style.setProperty("--tilt-x", "0deg")
      hero.style.setProperty("--tilt-y", "0deg")
      hero.style.setProperty("--light-x", "50%")
      hero.style.setProperty("--light-y", "40%")
    }

    const onPointerDown = (event: PointerEvent) => {
      applyMotionFromPoint(event)
      window.clearTimeout(pressTimer)
      hero.classList.remove("is-pressed")
      void hero.offsetWidth
      hero.classList.add("is-pressed")
      pressTimer = window.setTimeout(
        () => hero.classList.remove("is-pressed"),
        520,
      )
    }

    const applyMotionFromPoint = (event: PointerEvent) => {
      pendingEvent = event
      if (!frame) frame = window.requestAnimationFrame(applyMotion)
    }

    hero.addEventListener("pointermove", onPointerMove, { passive: true })
    hero.addEventListener("pointerdown", onPointerDown, { passive: true })
    hero.addEventListener("pointerleave", resetMotion)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(pressTimer)
      hero.removeEventListener("pointermove", onPointerMove)
      hero.removeEventListener("pointerdown", onPointerDown)
      hero.removeEventListener("pointerleave", resetMotion)
    }
  }, [])

  return heroRef
}

export function HomeScreen({
  user,
  learning,
  manifest,
  activeLevel,
  totalLearned,
  bankLearned,
  bankTotal,
  dueCount,
  newWordTarget,
  currentBatch,
  currentBatchComplete,
  currentBatchRemaining,
  todayNewWords,
  onStart,
  onWarmup,
  onReview,
  onNavigate,
  onBank,
  onViewBank,
  onOpenBookshelf,
}: {
  user: UserAccount
  learning: LearningData
  manifest: Manifest
  activeLevel: number
  totalLearned: number
  bankLearned: number
  bankTotal: number
  dueCount: number
  newWordTarget: number
  currentBatch?: NewWordBatch
  currentBatchComplete: boolean
  currentBatchRemaining: number
  todayNewWords: number
  onStart: () => void
  onWarmup: () => void
  onReview: () => void
  onNavigate: (screen: Screen) => void
  onBank: (bank: BankKey) => void
  onViewBank: (bank: BankKey) => void
  onOpenBookshelf: () => void
}) {
  const today = todayKey()
  const warmup = learning.warmups[today]
  const warmupAnswered = Object.keys(warmup?.answers || {}).length
  const warmupNeeded = totalLearned > 0 && !warmup?.completedAt
  const levelProgress = totalLearned % WORDS_PER_LEVEL
  const remaining = WORDS_PER_LEVEL - levelProgress
  const nextReward = REWARD_MILESTONES.find(
    (milestone) => milestone.level > activeLevel,
  )
  const bankMeta =
    learning.bank === "all" ? manifest.all : manifest.banks[learning.bank]
  const bankRemaining = Math.max(bankTotal - bankLearned, 0)
  const todayLabel = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date())
  const hour = new Date().getHours()
  const greeting =
    hour < 11
      ? "早上好"
      : hour < 14
        ? "中午好"
        : hour < 18
          ? "下午好"
          : "晚上好"
  const taskTotal = currentBatch?.wordKeys.length || newWordTarget
  const taskCompleted = currentBatch
    ? Math.max(taskTotal - currentBatchRemaining, 0)
    : 0
  const taskProgress = currentBatchComplete
    ? 100
    : Math.round((taskCompleted / Math.max(taskTotal, 1)) * 100)
  const wordsToNextReward = nextReward
    ? Math.max(nextReward.level * WORDS_PER_LEVEL - totalLearned, 0)
    : 0
  const heroRef = useHomeHeroMotion()

  return (
    <div className="screen screen--home">
      <header className="home-welcome">
        <div className="home-welcome__meta">
          <span className="home-welcome__date">
            <CalendarDays size={14} />
            {todayLabel}
          </span>
          <span className="home-welcome__level">LV.{activeLevel}</span>
        </div>
        <h1>
          {greeting}，{user.username}
        </h1>
        <p>
          {warmupNeeded
            ? "先花一分钟唤醒旧词，再开始今天的新词。"
            : "今天也按自己的节奏，记住几个算几个。"}
        </p>
      </header>

      <div className="home-system-line" aria-hidden="true">
        <span>DAILY / SYSTEM</span>
        <i />
        <span>{String(totalLearned).padStart(4, "0")} WORDS</span>
      </div>

      <section className="home-context" aria-label="今日与当前学习模块">
        <div className="home-context__module">
          <span className="home-context__label">
            <BookOpen size={14} />
            当前词库
          </span>
          <strong>{bankMeta.title}</strong>
          <p>
            已记住 {bankLearned.toLocaleString()} 词 · 还剩{" "}
            {bankRemaining.toLocaleString()} 词
          </p>
          <div className="home-context__meter">
            <span
              style={{
                width: `${Math.min(
                  100,
                  (bankLearned / Math.max(bankTotal, 1)) * 100,
                )}%`,
              }}
            />
          </div>
        </div>
        <button
          className="home-context__view"
          onClick={() => onViewBank(learning.bank)}
          type="button"
          aria-label={`查看${bankMeta.title}词汇表`}
        >
          <List size={17} />
          <span>词表</span>
        </button>
      </section>

      <section className="home-hero" ref={heroRef}>
        <div className="hero-lines" aria-hidden="true" />
        <div className="home-hero__sculpture" aria-hidden="true">
          <span />
          <span />
          <i />
        </div>
        <HomeParticleField />
        <span className="home-hero__pulse" aria-hidden="true" />
        <div className="home-hero__top">
          <span className="eyebrow">
            <Sparkles size={14} /> 今日任务
          </span>
          <span className="home-hero__tag">
            {currentBatchComplete
              ? "本轮完成"
              : currentBatch
                ? `第 ${currentBatch.round} 轮`
                : "新词轮次"}
          </span>
        </div>
        <div className="home-hero__body">
          <div className="home-hero__copy">
            <h1>
              {warmupNeeded
                ? "先做个短热身"
                : currentBatchComplete
                  ? "这一轮完成了"
                  : currentBatch
                    ? `还差 ${currentBatchRemaining} 个词`
                    : `今天先背 ${newWordTarget} 个`}
            </h1>
            <p>
              {warmupNeeded
                ? `从记住的单词里抽 ${warmup?.entries.length || DAILY_WARMUP_SIZE} 个，先听、先选、再拼写。`
                : currentBatchComplete
                  ? "本轮已经过关，可以再开一轮，或者把到期复习清掉。"
                  : "先看词、听发音，再统一默写；拼对才算真正记住。"}
            </p>
          </div>
          <div
            className="home-round-meter"
            style={
              {
                "--round-progress": `${taskProgress * 3.6}deg`,
              } as CSSProperties
            }
            aria-label={`本轮完成 ${taskProgress}%`}
          >
            <div className="home-round-meter__inner">
              <span>本轮</span>
              <strong>{currentBatchComplete ? "✓" : taskCompleted}</strong>
              <small>{currentBatchComplete ? "已完成" : `共 ${taskTotal} 词`}</small>
            </div>
          </div>
        </div>
        <div className="hero-actions">
          <PrimaryButton
            icon={BookOpen}
            onClick={warmupNeeded ? onWarmup : onStart}
          >
            {warmupNeeded
              ? "完成 5 词热身"
              : currentBatchComplete
                ? "再来一轮新词"
                : currentBatch
                  ? "继续本轮背诵"
                  : "开始背诵新词"}
          </PrimaryButton>
          <button
            className="text-button"
            onClick={warmupNeeded ? onStart : onReview}
            type="button"
          >
            {warmupNeeded ? (
              <>
                <BookOpen size={16} /> 直接背新词
              </>
            ) : (
              <>
                <RotateCcw size={16} /> 到期复习 {dueCount}
              </>
            )}
          </button>
        </div>
        <div className="home-level-strip">
          <div>
            <span>
              本级 {levelProgress} / {WORDS_PER_LEVEL}
            </span>
            <strong>
              {remaining
                ? `再记 ${remaining} 词升到 LV.${activeLevel + 1}`
                : "准备升级"}
            </strong>
          </div>
          <ProgressBar value={(levelProgress / WORDS_PER_LEVEL) * 100} />
        </div>
        <div className="home-hero__signature" aria-hidden="true">
          <span>HAPPY WORD</span>
          <i />
          <span>FOCUS / REVIEW / MASTERY</span>
        </div>
      </section>

      <section className="quick-stats">
        <div>
          <span className="stat-icon stat-icon--flame">
            <BookCheck size={19} />
          </span>
          <strong>{todayNewWords}</strong>
          <span>今日新记住</span>
        </div>
        <div>
          <span className="stat-icon stat-icon--green">
            <RotateCcw size={19} />
          </span>
          <strong>{dueCount}</strong>
          <span>待复习</span>
        </div>
        <div>
          <span className="stat-icon stat-icon--blue">
            <Clock3 size={19} />
          </span>
          <strong>{currentBatchComplete ? 0 : currentBatchRemaining}</strong>
          <span>本轮剩余</span>
        </div>
      </section>

      <section className="today-plan">
        <div className="section-heading">
          <div>
            <span className="eyebrow">今日路线</span>
            <h2>热身、背诵、默写</h2>
          </div>
          <BookOpen size={20} />
        </div>
        <button className="plan-row" onClick={onWarmup} type="button">
          <span className="plan-row__number">01</span>
          <span>
            <strong>每日 5 词热身</strong>
            <small>
              {warmup?.completedAt
                ? "今天已完成"
                : totalLearned
                  ? `${warmupAnswered} / ${warmup?.entries.length || DAILY_WARMUP_SIZE}`
                  : "第一轮学习从新词开始"}
            </small>
          </span>
          {warmup?.completedAt ? <Check size={19} /> : <ChevronRight size={19} />}
        </button>
        <button className="plan-row" onClick={onStart} type="button">
          <span className="plan-row__number">02</span>
          <span>
            <strong>先背诵，再默写</strong>
            <small>
              {currentBatch
                ? currentBatchComplete
                  ? `第 ${currentBatch.round} 轮已完成 · 本轮固定 ${currentBatch.wordKeys.length} 个 · 可继续加量`
                  : `第 ${currentBatch.round} 轮固定 ${currentBatch.wordKeys.length} 个 · 还剩 ${currentBatchRemaining} 个`
                : `本轮固定 ${newWordTarget} 个新词${
                    newWordTarget < DAILY_NEW_WORD_LIMIT
                      ? ` · 复习积压 ${dueCount}，已自动减量`
                      : " · 背完后统一默写"
                  }`}
            </small>
          </span>
          <ChevronRight size={19} />
        </button>
        <button className="plan-row" onClick={onReview} type="button">
          <span className="plan-row__number">03</span>
          <span>
            <strong>间隔复习</strong>
            <small>{dueCount ? `${dueCount} 个单词到期` : "今天没有到期单词"}</small>
          </span>
          <ChevronRight size={19} />
        </button>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow">学习词库</span>
            <h2>选择今天的路线</h2>
          </div>
          <BookOpen size={20} />
        </div>
        <div className="current-bank-bar" aria-live="polite">
          <span>当前选择</span>
          <strong>{bankMeta.title}</strong>
          <small>
            已记住 {bankLearned.toLocaleString()} 词 · 剩余{" "}
            {bankRemaining.toLocaleString()} 词 · 累计{" "}
            {totalLearned.toLocaleString()} 词
          </small>
        </div>
        <div className="bank-grid bank-grid--orbit">
          {bankEntries.map((key) => {
            const meta = key === "all" ? manifest.all : manifest.banks[key]
            return (
              <div
                key={key}
                className={`bank-card bank-card--${bankColors[key]} ${
                  learning.bank === key ? "selected" : ""
                }`}
              >
                <button
                  className="bank-card__select"
                  onClick={() => onBank(key)}
                  type="button"
                  aria-pressed={learning.bank === key}
                  aria-label={`选择${meta.title}`}
                >
                  <span className="bank-card__dot" />
                  <span className="bank-card__copy">
                    <strong>{meta.short}</strong>
                    <small>{meta.count.toLocaleString()} 词</small>
                  </span>
                  {learning.bank === key && (
                    <span className="bank-card__current">当前</span>
                  )}
                </button>
                <button
                  className="bank-card__view"
                  onClick={() => onViewBank(key)}
                  type="button"
                  aria-label={`查看${meta.title}词汇表`}
                  title={`查看${meta.title}词汇表`}
                >
                  <List size={14} />
                  <span>词表</span>
                </button>
              </div>
            )
          })}
        </div>
        <button
          className="bookshelf-entry"
          onClick={onOpenBookshelf}
          type="button"
        >
          <span className="bookshelf-entry__icon">
            <Library size={20} />
          </span>
          <span>
            <strong>教材书架</strong>
            <small>人教版 + 北师大版 · 初中与高中词表</small>
          </span>
          <ChevronRight size={18} />
        </button>
      </section>

      <button
        className="reward-peek"
        onClick={() => onNavigate("rewards")}
        type="button"
      >
        <span className="reward-peek__icon">
          <Gift size={22} />
        </span>
        <span>
          <strong>{nextReward ? `LV.${nextReward.level} 奖励` : "奖励阶段"}</strong>
          <small>{nextReward?.label || "全部奖励阶段已达成"}</small>
        </span>
        <span className="reward-peek__level">
          {nextReward
            ? `还差 ${wordsToNextReward} 词`
            : "完成"}
        </span>
        <ChevronRight size={19} />
      </button>
    </div>
  )
}

export function VocabularyScreen({
  title,
  bank,
  words,
  learning,
  accent,
  voiceGender,
  onBack,
}: {
  title: string
  bank: BankKey
  words: Word[]
  learning: LearningData
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  onBack: () => void
}) {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<"all" | "learned" | "unlearned">("all")
  const [visibleCount, setVisibleCount] = useState(80)
  const learnedKeys = useMemo(() => new Set(learning.learned), [learning.learned])
  const learnedIdentities = useMemo(
    () => new Set(learning.learned.map(wordIdentityFromProgressKey)),
    [learning.learned],
  )
  const isLearned = (word: Word) =>
    bank === "all"
      ? learnedIdentities.has(wordIdentityFromProgressKey(word.word))
      : learnedKeys.has(wordKey(bank, word.word))
  const filteredWords = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("en-US")
    return words.filter((word) => {
      const learned = isLearned(word)
      if (filter === "learned" && !learned) return false
      if (filter === "unlearned" && learned) return false
      if (!normalizedQuery) return true
      return `${word.word} ${word.meaning}`
        .toLocaleLowerCase("en-US")
        .includes(normalizedQuery)
    })
    // isLearned depends only on the memoized learning sets above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words, query, filter, bank, learnedKeys, learnedIdentities])
  const learnedCount = useMemo(
    () => words.reduce((count, word) => count + (isLearned(word) ? 1 : 0), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [words, bank, learnedKeys, learnedIdentities],
  )

  useEffect(() => {
    setVisibleCount(80)
  }, [query, filter, bank])

  const visibleWords = filteredWords.slice(0, visibleCount)

  return (
    <div className="screen screen--vocabulary">
      <PageHeader
        title="词汇表"
        description={`${title} · ${words.length.toLocaleString()} 个词 · 已掌握 ${learnedCount.toLocaleString()}`}
        onBack={onBack}
        action={<List size={22} />}
      />

      <section className="vocabulary-toolbar" aria-label="筛选词汇">
        <label className="vocabulary-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索英文或中文释义"
            aria-label="搜索词汇"
          />
        </label>
        <div className="vocabulary-filters" role="group" aria-label="掌握状态">
          {[
            ["all", "全部"],
            ["learned", "已掌握"],
            ["unlearned", "待学习"],
          ].map(([value, label]) => (
            <button
              key={value}
              className={filter === value ? "active" : ""}
              onClick={() => setFilter(value as typeof filter)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <div className="vocabulary-result-bar">
        <span>{filteredWords.length.toLocaleString()} 条结果</span>
        <small>浏览词表不会改变学习进度</small>
      </div>

      {visibleWords.length ? (
        <ol className="vocabulary-list">
          {visibleWords.map((word) => {
            const learned = isLearned(word)
            return (
              <li key={word.word} className="vocabulary-row">
                <div className="vocabulary-row__main">
                  <div className="vocabulary-row__word">
                    <strong>{word.word}</strong>
                    <PronunciationButton
                      word={word.word}
                      accent={accent}
                      voiceGender={voiceGender}
                      iconSize={17}
                    />
                  </div>
                  {word.phonetic && (
                    <span className="phonetic">{word.phonetic}</span>
                  )}
                  <WordSenseList
                    word={word}
                    accent={accent}
                    voiceGender={voiceGender}
                    showExamples={false}
                    className="word-sense-list--compact"
                  />
                </div>
                <span
                  className={`vocabulary-status ${
                    learned ? "vocabulary-status--learned" : ""
                  }`}
                >
                  {learned ? "已掌握" : "待学习"}
                </span>
              </li>
            )
          })}
        </ol>
      ) : (
        <EmptyState
          icon={Search}
          title="没有找到匹配单词"
          text="换一个关键词，或切换到其他掌握状态。"
        />
      )}

      {visibleCount < filteredWords.length && (
        <button
          className="vocabulary-load-more"
          onClick={() => setVisibleCount((count) => count + 80)}
          type="button"
        >
          再显示 80 词
          <ChevronRight size={17} />
        </button>
      )}
    </div>
  )
}

function TextbookCover({
  entry,
  className = "",
}: {
  entry: TextbookIndexBook
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const src = `${import.meta.env.BASE_URL}${entry.cover}`
  const coverClassName = [
    "textbook-cover",
    className,
    failed ? "textbook-cover--fallback" : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <span className={coverClassName}>
      {failed ? (
        <>
          <BookOpen size={27} />
          <small>{entry.shortTitle}</small>
        </>
      ) : (
        <img
          src={src}
          alt={`${entry.title}封面`}
          loading="lazy"
          onError={() => setFailed(true)}
        />
      )}
    </span>
  )
}

export function BookshelfScreen({
  accent,
  voiceGender,
  onBack,
}: {
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  onBack: () => void
}) {
  const [index, setIndex] = useState<TextbookIndex | null>(null)
  const [stage, setStage] = useState<TextbookStage>("junior")
  const [edition, setEdition] = useState<"all" | "pep" | "bnu">("all")
  const [activeEntry, setActiveEntry] = useState<TextbookIndexBook | null>(null)
  const [book, setBook] = useState<TextbookBook | null>(null)
  const [unit, setUnit] = useState<TextbookUnit | null>(null)
  const [unitQuery, setUnitQuery] = useState("")
  const [loadingBook, setLoadingBook] = useState(false)
  const [error, setError] = useState("")
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setError("")
    loadBookshelfIndex()
      .then((loaded) => {
        if (!cancelled) setIndex(loaded)
      })
      .catch((loadError) => {
        if (!cancelled) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "教材书架加载失败",
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [loadAttempt])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [activeEntry?.id, unit?.id])

  const stageBooks = useMemo(
    () => (index?.books || []).filter((entry) => entry.stage === stage),
    [index, stage],
  )
  const editionCounts = useMemo(
    () => ({
      all: stageBooks.length,
      pep: stageBooks.filter((entry) => textbookEditionOf(entry) === "pep")
        .length,
      bnu: stageBooks.filter((entry) => textbookEditionOf(entry) === "bnu")
        .length,
    }),
    [stageBooks],
  )
  const books = useMemo(
    () =>
      edition === "all"
        ? stageBooks
        : stageBooks.filter((entry) => textbookEditionOf(entry) === edition),
    [edition, stageBooks],
  )
  const unitWords = useMemo(() => {
    const normalizedQuery = unitQuery.trim().toLocaleLowerCase("en-US")
    return (unit?.words || []).filter(
      (word) =>
        !normalizedQuery ||
        `${word.en} ${word.zh}`
          .toLocaleLowerCase("en-US")
          .includes(normalizedQuery),
    )
  }, [unit, unitQuery])
  const isSupplemental = unit?.id === "supplemental"

  const openBook = async (entry: TextbookIndexBook) => {
    setActiveEntry(entry)
    setBook(null)
    setUnit(null)
    setLoadingBook(true)
    setError("")
    try {
      const loaded = await loadTextbook(entry)
      setBook(loaded)
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "教材词表加载失败",
      )
    } finally {
      setLoadingBook(false)
    }
  }

  const backFromBook = () => {
    setActiveEntry(null)
    setBook(null)
    setUnit(null)
    setError("")
  }

  if (unit && activeEntry && book) {
    return (
      <div className="screen screen--bookshelf">
        <PageHeader
          title={unit.title}
          description={`${book.edition} · ${activeEntry.shortTitle} · ${unit.words.length} 个词`}
          onBack={() => {
            setUnit(null)
            setUnitQuery("")
          }}
          action={<BookText size={22} />}
        />

        <section className="unit-vocabulary-head">
          <div>
            <span className="eyebrow">
              {isSupplemental ? "整册补充" : "单元词汇"}
            </span>
            <strong>{unit.title}</strong>
            <small>{unit.words.length} 个词条</small>
          </div>
          <label className="vocabulary-search">
            <Search size={17} />
            <input
              value={unitQuery}
              onChange={(event) => setUnitQuery(event.target.value)}
              placeholder={isSupplemental ? "在补充词汇中搜索" : "在本单元中搜索"}
              aria-label={`搜索${unit.title}词汇`}
            />
          </label>
        </section>

        {unitWords.length ? (
          <ol className="textbook-word-list">
            {unitWords.map((word, wordIndex) => (
              <li key={`${word.en}-${wordIndex}`} className="textbook-word-row">
                <span className="textbook-word-row__index">
                  {String(wordIndex + 1).padStart(2, "0")}
                </span>
                <div>
                  <div className="textbook-word-row__title">
                    <strong>{word.en}</strong>
                    <PronunciationButton
                      word={word.en}
                      accent={accent}
                      voiceGender={voiceGender}
                      iconSize={17}
                    />
                    {word.phonetic && (
                      <span className="phonetic">{word.phonetic}</span>
                    )}
                  </div>
                  <p>{word.zh}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <EmptyState
            icon={Search}
            title="本单元没有匹配词条"
            text="换一个关键词再试试。"
          />
        )}
      </div>
    )
  }

  if (activeEntry) {
    return (
      <div className="screen screen--bookshelf">
        <PageHeader
          title={activeEntry.shortTitle}
          description={`${activeEntry.edition} · ${activeEntry.units} 个单元 · ${activeEntry.words} 个词`}
          onBack={backFromBook}
          action={<BookOpen size={22} />}
        />

        {loadingBook && (
          <div className="bookshelf-loading">
            <LoaderCircle className="spin" size={25} />
            正在翻开教材...
          </div>
        )}

        {error && (
          <div className="bookshelf-error">
            <p>{error}</p>
            <SecondaryButton
              icon={RotateCcw}
              onClick={() => void openBook(activeEntry)}
            >
              重新加载
            </SecondaryButton>
          </div>
        )}

        {book && (
          <>
            <section className="textbook-detail">
              <TextbookCover entry={activeEntry} className="textbook-detail__cover" />
              <div>
                <span className="eyebrow">{book.edition}</span>
                <h2>{activeEntry.title}</h2>
                <p>
                  {`共 ${book.units.length} 个真实单元，${activeEntry.words} 个词条。点开单元查看完整词汇列表。`}
                </p>
              </div>
            </section>

            <section className="unit-section">
              <div className="section-heading">
                <div>
                  <span className="eyebrow">按单元浏览</span>
                  <h2>选择单元</h2>
                </div>
                <List size={20} />
              </div>
              <div className="unit-list">
                {book.units.map((bookUnit, unitIndex) => (
                  <button
                    key={bookUnit.id}
                    className="unit-row"
                    onClick={() => setUnit(bookUnit)}
                    type="button"
                  >
                    <span className="unit-row__index">
                      {String(unitIndex + 1).padStart(2, "0")}
                    </span>
                    <span className="unit-row__copy">
                      <strong>{bookUnit.title}</strong>
                      <small>
                        {bookUnit.words.length} 词 ·{" "}
                        {bookUnit.words
                          .slice(0, 3)
                          .map((word) => word.en)
                          .join(" / ")}
                      </small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </div>
            </section>

            {book.supplementalWords && book.supplementalWords.length > 0 && (
              <section className="unit-section unit-section--supplemental">
                <div className="section-heading">
                  <div>
                    <span className="eyebrow">未确认归属</span>
                    <h2>整册补充词汇</h2>
                  </div>
                  <BookOpen size={20} />
                </div>
                <div className="unit-list">
                  <button
                    className="unit-row"
                    onClick={() =>
                      setUnit({
                        id: "supplemental",
                        title: "整册补充词汇",
                        words: book.supplementalWords || [],
                      })
                    }
                    type="button"
                  >
                    <span className="unit-row__index">补</span>
                    <span className="unit-row__copy">
                      <strong>整册补充词汇</strong>
                      <small>
                        {book.supplementalWords.length} 词 · 保留无法确认单元归属的词条
                      </small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    )
  }

  return (
    <div className="screen screen--bookshelf">
      <PageHeader
        title="教材书架"
        description="人教版 + 北师大版 · 初中与高中教材词汇"
        onBack={onBack}
        action={<Library size={22} />}
      />

      <div className="bookshelf-stage-tabs" role="tablist" aria-label="教材学段">
        <button
          className={stage === "junior" ? "active" : ""}
          onClick={() => setStage("junior")}
          role="tab"
          aria-selected={stage === "junior"}
          type="button"
        >
          <School size={17} />
          初中
        </button>
        <button
          className={stage === "senior" ? "active" : ""}
          onClick={() => setStage("senior")}
          role="tab"
          aria-selected={stage === "senior"}
          type="button"
        >
          <BookText size={17} />
          高中
        </button>
      </div>

      <div className="bookshelf-edition-tabs" role="group" aria-label="教材版本">
        <span>教材版本</span>
        {(
          [
            ["all", "全部"],
            ["pep", "人教版"],
            ["bnu", "北师大版"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            className={edition === id ? "active" : ""}
            onClick={() => setEdition(id)}
            aria-pressed={edition === id}
            type="button"
          >
            {label}
            <b>{editionCounts[id]}</b>
          </button>
        ))}
      </div>

      {index && (
        <p className="bookshelf-notice">
          <BookCheck size={15} />
          {index.notice}
        </p>
      )}

      {!index && !error && (
        <div className="bookshelf-loading">
          <LoaderCircle className="spin" size={25} />
          正在整理书架...
        </div>
      )}

      {error && !activeEntry && (
        <div className="bookshelf-error">
          <p>{error}</p>
          <SecondaryButton
            icon={RotateCcw}
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
          >
            重新加载
          </SecondaryButton>
        </div>
      )}

      {index && (
        <div className="bookshelf-grid">
          {books.map((entry) => (
            <button
              key={entry.id}
              className="book-card"
              onClick={() => void openBook(entry)}
              type="button"
              aria-label={`打开${entry.title}`}
            >
              <TextbookCover entry={entry} />
              <span className="book-card__copy">
                <strong>{entry.shortTitle}</strong>
                <em>{entry.edition}</em>
                <small>
                  {entry.words} 词 · {entry.units} 单元
                </small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function StudyCardScreen({
  word,
  index,
  total,
  roundWords,
  moduleTitle,
  progress,
  accent,
  voiceGender,
  revealed,
  onReveal,
  onPrevious,
  onNext,
  onBack,
}: {
  word: Word
  index: number
  total: number
  roundWords: Word[]
  moduleTitle: string
  progress?: Partial<WordProgress>
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  revealed: boolean
  onReveal: () => void
  onPrevious: () => void
  onNext: () => void
  onBack: () => void
}) {
  const isLast = index >= total - 1

  useEffect(() => {
    const clips: PronunciationClip[] = []
    roundWords.forEach((entry) => {
      clips.push({ text: entry.word, mode: "word" })
      wordExampleTexts(entry).forEach((example) =>
        clips.push({ text: example, mode: "sentence" }),
      )
    })
    prewarmPronunciations(clips, accent, voiceGender)
  }, [accent, roundWords, voiceGender])

  useEffect(() => {
    const clips: PronunciationClip[] = [
      { text: word.word, mode: "word" },
    ]
    wordExampleTexts(word).forEach((example) =>
      clips.push({ text: example, mode: "sentence" }),
    )
    prewarmPronunciations(clips, accent, voiceGender)
  }, [accent, voiceGender, word])

  return (
    <div className="screen screen--session">
      <PageHeader
        title="背诵新词"
        description={`当前词库：${moduleTitle} · 先看这一轮，再统一默写 · ${index + 1}/${total}`}
        onBack={onBack}
      />
      <div className="session-command-bar" aria-hidden="true">
        <span>SESSION / {accent === "us" ? "US" : "UK"}</span>
        <i />
        <span>LEARN / {moduleTitle}</span>
      </div>
      <div className="session-meter">
        <ProgressBar value={(index / Math.max(total, 1)) * 100} />
        <span className="study-step">背诵阶段</span>
      </div>
      <AbilityStrip progress={progress} active="recognition" />

      <section className={`study-card ${revealed ? "study-card--revealed" : ""}`}>
        <div className="quiz-card__top">
          <span>新词 {index + 1}</span>
          <span>#{word.rank}</span>
        </div>
        <div className="study-card__word">
          <span className="eyebrow">先认出它</span>
          <h1>{word.word}</h1>
          <div className="word-prompt__tools">
            {word.phonetic && <span className="phonetic">{word.phonetic}</span>}
            <PronunciationButton
              word={word.word}
              accent={accent}
              voiceGender={voiceGender}
            />
          </div>
        </div>

        {!revealed ? (
          <div className="study-card__hint">
            <Eye size={19} />
            <span>先在心里回忆，再打开释义</span>
          </div>
        ) : (
          <div
            className="study-card__answer"
            role="region"
            aria-label="单词释义，内容较多时可向下滚动"
            tabIndex={0}
          >
            <div className="study-card__answer-heading">
              <span className="eyebrow">释义与例句</span>
              <span>{parseWordSenses(word).length} 个词性</span>
            </div>
            <WordSenseList
              word={word}
              accent={accent}
              voiceGender={voiceGender}
            />
          </div>
        )}
        <div className="study-card__bottom">
          <span>背诵不计入真正记住</span>
          <span>{revealed ? "下一词" : "等待揭晓"}</span>
        </div>
      </section>

      {!revealed && (
        <PrimaryButton icon={Eye} onClick={onReveal} full>
          显示释义
        </PrimaryButton>
      )}
      <SessionNavigation
        onPrevious={onPrevious}
        onNext={onNext}
        previousDisabled={index === 0}
        nextDisabled={!revealed}
        nextLabel={isLast ? "开始默写" : "下一个"}
      />
      <p className="session-tip">
        这一轮只用于熟悉单词，整轮结束后才开始默写。
      </p>
    </div>
  )
}

export function QuizScreen({
  title,
  description,
  word,
  kind,
  isRetry = false,
  progress,
  accent,
  voiceGender,
  pool,
  index,
  total,
  known,
  wrong,
  initialAnswer,
  initialDraft,
  onDraftChange,
  onAnswer,
  onPrevious,
  onAdvance,
  onBack,
  finalLabel = "完成本轮",
}: {
  title: string
  description: string
  word: Word
  kind: ExerciseKind
  isRetry?: boolean
  progress?: Partial<WordProgress>
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  pool: Word[]
  index: number
  total: number
  known: number
  wrong: number
  initialAnswer?: {
    answer: string
    correct: boolean
    skipped?: boolean
  }
  initialDraft?: string
  onDraftChange?: (answer: string) => void
  onAnswer: (correct: boolean, answer: string, skipped?: boolean) => void
  onPrevious: () => void
  onAdvance: () => void
  onBack: () => void
  finalLabel?: string
}) {
  const [answerText, setAnswerText] = useState(
    initialAnswer?.answer || initialDraft || "",
  )
  const [selectedMeaning, setSelectedMeaning] = useState(
    kind === "dictation" ? "" : initialAnswer?.answer || "",
  )
  const [checked, setChecked] = useState(Boolean(initialAnswer))
  const [correct, setCorrect] = useState(initialAnswer?.correct || false)
  const [skipped, setSkipped] = useState(initialAnswer?.skipped || false)
  const [celebrate, setCelebrate] = useState(false)
  const choices = useMemo(
    () => (kind === "dictation" ? [] : getMeaningChoices(word, pool)),
    [kind, pool, word],
  )
  const isLast = index >= total - 1
  const activeAbility = abilityForExercise(kind)
  const spellingDiff = useMemo(
    () =>
      kind === "dictation" && checked && !correct && !skipped
        ? getSpellingDiff(answerText, word.word)
        : null,
    [answerText, checked, correct, kind, skipped, word.word],
  )
  const fireworkParticles = useMemo(
    () =>
      Array.from({ length: 42 }, (_, particleIndex) => {
        const angle =
          (particleIndex / 42) * Math.PI * 2 + (particleIndex % 3) * 0.08
        const distance = 92 + (particleIndex % 8) * 13
        return {
          id: particleIndex,
          color: ["gold", "coral", "blue", "green"][particleIndex % 4],
          style: {
            "--fx": `${Math.cos(angle) * distance}px`,
            "--fy": `${Math.sin(angle) * distance}px`,
            "--delay": `${(particleIndex % 12) * 18}ms`,
            "--size": `${4 + (particleIndex % 4)}px`,
          } as CSSProperties,
        }
      }),
    [],
  )

  useEffect(() => {
    if (!celebrate) return
    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        setCelebrate(false)
      }
    }
    document.body.style.overflow = "hidden"
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [celebrate])

  const checkAnswer = (answer = answerText) => {
    if (checked) return
    const result =
      kind === "dictation"
        ? isAnswerCorrect(answer, word.word)
        : answer === word.meaning
    setSkipped(false)
    setCorrect(result)
    setChecked(true)
    setCelebrate(kind === "dictation" && result)
    onAnswer(result, answer)
  }

  const skipDictation = () => {
    if (checked || kind !== "dictation") return
    setSkipped(true)
    setCorrect(false)
    setChecked(true)
    setCelebrate(false)
    onAnswer(false, "", true)
  }

  return (
    <div className="screen screen--session">
      <PageHeader
        title={title}
        description={description}
        onBack={onBack}
      />
      <div className="session-command-bar" aria-hidden="true">
        <span>SESSION / {accent === "us" ? "US" : "UK"}</span>
        <i />
        <span>
          {String(index + 1).padStart(2, "0")} / {String(total).padStart(2, "0")}
        </span>
      </div>
      <div className="session-meter">
        <ProgressBar value={(index / Math.max(total, 1)) * 100} />
        <div className="session-counts">
          <span>
            <Check size={14} /> {known}
          </span>
          <span>
            <XCircle size={14} /> {wrong}
          </span>
        </div>
      </div>
      <AbilityStrip progress={progress} active={activeAbility} />

      <section className={`quiz-card quiz-card--${kind}`}>
        <div className="quiz-card__top">
          <span>
            {exerciseLabel(kind)}
            {isRetry && <em className="retry-badge">本轮复现</em>}
          </span>
          <span>
            {index + 1} / {total}
          </span>
        </div>

        {kind === "dictation" ? (
          <div className="dictation-prompt">
            <span className="eyebrow">中文释义</span>
            <h1>{word.meaning || "暂无释义"}</h1>
            <p>{word.phonetic || "根据释义写出英文单词"}</p>
            <PronunciationButton
              word={word.word}
              accent={accent}
              voiceGender={voiceGender}
            />
          </div>
        ) : kind === "en-to-cn" ? (
          <div className="word-prompt">
            <span className="eyebrow">英文单词</span>
            <h1>{word.word}</h1>
            <div className="word-prompt__tools">
              {word.phonetic && <span className="phonetic">{word.phonetic}</span>}
              <PronunciationButton
                word={word.word}
                accent={accent}
                voiceGender={voiceGender}
              />
            </div>
          </div>
        ) : (
          <div className="audio-prompt">
            <PronunciationButton
              word={word.word}
              accent={accent}
              voiceGender={voiceGender}
              className="audio-prompt__button"
              icon="headphones"
              iconSize={34}
            />
            <strong>
              听{accent === "us" ? "美式" : "英式"}
              {voiceGender === "male" ? "男声" : "女声"}，选择中文释义
            </strong>
            {checked && <span>发音单词：{word.word}</span>}
          </div>
        )}

        {kind === "dictation" ? (
          <form
            className="dictation-form"
            onSubmit={(event) => {
              event.preventDefault()
              checkAnswer()
            }}
          >
            <label>
              英文拼写
              <input
                value={answerText}
                onChange={(event) => {
                  const nextAnswer = event.target.value
                  setAnswerText(nextAnswer)
                  onDraftChange?.(nextAnswer)
                }}
                placeholder="输入完整英文单词"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                disabled={checked}
                autoFocus
              />
            </label>
            {!checked && (
              <div className="dictation-actions">
                <PrimaryButton
                  type="submit"
                  icon={BookCheck}
                  disabled={!answerText.trim()}
                  full
                >
                  检查拼写
                </PrimaryButton>
                <SecondaryButton icon={SkipForward} onClick={skipDictation} full>
                  暂时跳过
                </SecondaryButton>
              </div>
            )}
          </form>
        ) : (
          <div className="meaning-options" role="group" aria-label="选择中文释义">
            {choices.map((meaning) => (
              <button
                key={meaning}
                className={`${selectedMeaning === meaning ? "selected" : ""} ${
                  checked && meaning === word.meaning ? "correct" : ""
                } ${
                  checked && selectedMeaning === meaning && !correct ? "wrong" : ""
                }`}
                onClick={() => {
                  if (checked) return
                  setSelectedMeaning(meaning)
                  checkAnswer(meaning)
                }}
                disabled={checked}
                type="button"
              >
                {meaning}
              </button>
            ))}
          </div>
        )}

        {checked && (
          <div
            className={`quiz-feedback ${
              skipped
                ? "quiz-feedback--skipped"
                : correct
                  ? "quiz-feedback--correct"
                  : "quiz-feedback--wrong"
            }`}
            aria-live="polite"
          >
            <strong>
              {skipped ? "已暂时跳过" : correct ? "回答正确" : "这次还差一点"}
            </strong>
            <p>
              {skipped
                ? `正确答案：${word.word}。${
                    isRetry
                      ? "复现题仍未掌握，已保留到下次复习。"
                      : "本轮末尾会再出现一次，只有拼写正确才算记住。"
                  }`
                : correct
                ? kind === "dictation"
                  ? `拼写完成：${word.word}`
                  : `正确选择：${word.word}`
                : `正确答案：${word.word}。${
                    isRetry ? "复现仍未掌握，已保留到下次复习。" : "本轮末尾会再复现一次。"
                  }`}
            </p>
            {spellingDiff && (
              <div className="spelling-diff" aria-label="拼写逐字母对照">
                <div>
                  <span>正确拼写</span>
                  <code>
                    {spellingDiff.expected.map((part, partIndex) => (
                      <mark
                        key={`${part.text}-${partIndex}`}
                        className={part.changed ? "changed" : ""}
                      >
                        {part.text}
                      </mark>
                    ))}
                  </code>
                </div>
                <div>
                  <span>你的拼写</span>
                  <code>
                    {spellingDiff.answer.map((part, partIndex) => (
                      <mark
                        key={`${part.text}-${partIndex}`}
                        className={part.changed ? "changed" : ""}
                      >
                        {part.text}
                      </mark>
                    ))}
                  </code>
                </div>
                <small>标红处是漏写、多写或写错的字母。</small>
              </div>
            )}
            <WordSenseList
              word={word}
              accent={accent}
              voiceGender={voiceGender}
              className="word-sense-list--feedback"
            />
          </div>
        )}
      </section>

      <SessionNavigation
        onPrevious={onPrevious}
        onNext={onAdvance}
        previousDisabled={index === 0}
        nextDisabled={!checked}
        nextLabel={isLast ? finalLabel : "下一个"}
      />
      {checked &&
        correct &&
        celebrate &&
        kind === "dictation" &&
        createPortal(
          <div
            className="spelling-celebration-backdrop"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setCelebrate(false)
              }
            }}
          >
            <section
              className="spelling-celebration"
              role="dialog"
              aria-modal="true"
              aria-labelledby="spelling-celebration-title"
            >
              <div className="firework-burst" aria-hidden="true">
                {fireworkParticles.map((particle) => (
                  <i
                    key={particle.id}
                    className={`firework-particle firework-particle--${particle.color}`}
                    style={particle.style}
                  />
                ))}
                <span className="firework-ring" />
                <span className="firework-star">
                  <Sparkles size={28} />
                </span>
              </div>
              <span className="celebration-kicker">
                <Sparkles size={14} /> SPELLING CLEAR
              </span>
              <div className="celebration-medal">
                <Check size={30} />
              </div>
              <span className="eyebrow">拼写正确</span>
              <h2 id="spelling-celebration-title">恭喜你，拼对啦！</h2>
              <strong className="celebration-word">{word.word}</strong>
              <p>{word.meaning}</p>
              <span className="celebration-note">
                {isRetry
                  ? "复现一次就写对，这次真的记住了。"
                  : "只靠中文释义就写对了，拼写能力已经点亮。"}
              </span>
              <PrimaryButton icon={Sparkles} onClick={onAdvance} full>
                {isLast
                  ? finalLabel
                  : `收下祝福，继续第 ${index + 2} 词`}
              </PrimaryButton>
            </section>
          </div>,
          document.body,
        )}
      <p className="session-tip">
        {isRetry
          ? "这是本题唯一一次复现；仍然答错不会在本轮反复出现。"
          : kind === "dictation"
            ? "拼写完全正确才会计入已记住，大小写和首尾空格不影响判断。"
          : "根据客观题目作答，答错会缩短这道单词的下次复习间隔。"}
      </p>
    </div>
  )
}

export function SummaryScreen({
  session,
  learning,
  words,
  moduleTitle,
  tomorrowReviews,
  stubbornWords,
  totalLearned,
  activeLevel,
  onHome,
  onReview,
  onRetryMistakes,
}: {
  session: TrainingSession
  learning: LearningData
  words: Word[]
  moduleTitle: string
  tomorrowReviews: number
  stubbornWords: Array<{ word: Word; progress: WordProgress }>
  totalLearned: number
  activeLevel: number
  onHome: () => void
  onReview: () => void
  onRetryMistakes: () => void
}) {
  const initialResults = session.results.filter((result) => !result.isRetry)
  const retryResults = session.results.filter((result) => result.isRetry)
  const skipped = initialResults.filter((result) => result.skipped).length
  const mistakes = initialResults.filter(
    (result) => !result.correct && !result.skipped,
  ).length
  const retryPassed = retryResults.filter((result) => result.correct).length
  const practiceWordCount = new Set(
    initialResults
      .filter((result) => !result.correct || result.skipped)
      .map((result) => result.wordKey),
  ).size
  const newlyMastered = Math.max(
    0,
    getUniqueLearnedCount(learning.learned) - session.initialLearnedCount,
  )
  const levelProgress = totalLearned % WORDS_PER_LEVEL
  const remaining = WORDS_PER_LEVEL - levelProgress
  const nextReward = REWARD_MILESTONES.find(
    (milestone) => milestone.level > activeLevel,
  )
  const nextRewardDistance = nextReward
    ? Math.max(0, (nextReward.level - 1) * WORDS_PER_LEVEL - totalLearned)
    : 0
  const abilityStats = abilityMeta.map((ability) => {
    let testedWords = 0
    let correct = 0
    let wrong = 0
    let mastered = 0
    const learned = new Set(learning.learned)
    words.forEach((word) => {
      const key = wordKey(learning.bank, word.word)
      if (ability.key === "spelling" && learned.has(key)) mastered += 1
      const progress = normalizeWordProgress(
        learning.progress[key],
      )
      const state = progress?.abilities[ability.key]
      if (!state || (!state.correct && !state.wrong)) return
      testedWords += 1
      correct += state.correct
      wrong += state.wrong
      if (ability.key !== "spelling" && state.lastResult === "known") {
        mastered += 1
      }
    })
    return {
      ...ability,
      testedWords,
      correct,
      wrong,
      mastered,
      accuracy:
        correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0,
    }
  })

  return (
    <div className="screen summary-screen">
      <PageHeader
        title="本轮结算"
        description={`${moduleTitle} · ${
          session.reason === "mistakes"
            ? "错词重练"
            : session.mode === "study"
              ? "新词学习"
              : "间隔复习"
        }`}
        onBack={onHome}
      />

      <section className="summary-hero">
        <span className="summary-hero__icon">
          <Trophy size={28} />
        </span>
        <div>
          <span className="eyebrow">本轮完成</span>
          <h1>
            {newlyMastered
              ? `新掌握 ${newlyMastered} 个单词`
              : session.masteredKeys.length
                ? `确认掌握 ${session.masteredKeys.length} 个单词`
                : "这一轮先留下复习线索"}
          </h1>
          <p>拼写正确是最终掌握标准；认词和听音答题不会单独计入已记住。</p>
        </div>
      </section>

      <section className="summary-metrics" aria-label="本轮结果">
        <div>
          <strong>{session.masteredKeys.length}</strong>
          <span>拼写掌握</span>
        </div>
        <div>
          <strong>{mistakes}</strong>
          <span>答错</span>
        </div>
        <div>
          <strong>{skipped}</strong>
          <span>跳过</span>
        </div>
        <div>
          <strong>
            {retryPassed}/{session.retryKeys.length}
          </strong>
          <span>复现通过</span>
        </div>
      </section>

      <section className="summary-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">三种能力</span>
            <h2>当前模块能力状态</h2>
          </div>
          <Sparkles size={20} />
        </div>
        <div className="ability-summary-grid">
          {abilityStats.map((ability) => {
            const Icon = ability.icon
            return (
              <article
                key={ability.key}
                className={`ability-summary-card ability-summary-card--${ability.key}`}
              >
                <span className="ability-summary-card__icon">
                  <Icon size={18} />
                </span>
                <strong>{ability.label}</strong>
                <small>
                  {ability.testedWords
                    ? `${ability.testedWords} 词练过 · 正确率 ${ability.accuracy}%`
                    : "尚未练习"}
                </small>
                <span>
                  {ability.key === "spelling"
                    ? `${ability.mastered} 词拼写掌握`
                    : `${ability.mastered} 词最近答对`}
                </span>
              </article>
            )
          })}
        </div>
      </section>

      <section className="summary-forecast">
        <div>
          <span className="eyebrow">明日复习预测</span>
          <strong>{tomorrowReviews} 个单词</strong>
          <p>包含截至明天结束前到期的已记住单词。</p>
        </div>
        <Clock3 size={28} />
      </section>

      <section className="summary-level">
        <div>
          <span className="eyebrow">距离下一级</span>
          <strong>还需 {remaining} 个不同单词</strong>
          <p>
            当前 LV.{activeLevel}
            {nextReward
              ? ` · 距 LV.${nextReward.level} 的「${nextReward.label}」还差 ${nextRewardDistance} 词`
              : " · 奖励阶段已经全部解锁"}
          </p>
        </div>
        <ProgressBar value={(levelProgress / WORDS_PER_LEVEL) * 100} />
      </section>

      <section className="summary-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">顽固词</span>
            <h2>累计错 {STUBBORN_WRONG_THRESHOLD} 次及以上</h2>
          </div>
          <Flame size={20} />
        </div>
        {stubbornWords.length ? (
          <div className="stubborn-list">
            {stubbornWords.map(({ word, progress }) => (
              <div className="stubborn-row" key={word.word}>
                <div>
                  <strong>{word.word}</strong>
                  <span>{word.meaning}</span>
                </div>
                <span className="stubborn-row__count">
                  错 {progress.wrong} 次
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Check}
            title="暂时没有顽固词"
            text={`累计错 ${STUBBORN_WRONG_THRESHOLD} 次以上的词会集中出现在这里。`}
          />
        )}
      </section>

      <div className="summary-actions">
        <PrimaryButton icon={Check} onClick={onHome} full>
          回到今日
        </PrimaryButton>
        {practiceWordCount > 0 && (
          <SecondaryButton icon={RotateCcw} onClick={onRetryMistakes} full>
            重练本轮 {practiceWordCount} 个易错词
          </SecondaryButton>
        )}
        <SecondaryButton icon={RotateCcw} onClick={onReview} full>
          查看复习任务
        </SecondaryButton>
      </div>
    </div>
  )
}

export function ReviewScreen({
  learning,
  words,
  moduleTitle,
  dueCount,
  accent,
  voiceGender,
  onStart,
  onBack,
}: {
  learning: LearningData
  words: Word[]
  moduleTitle: string
  dueCount: number
  accent: PronunciationAccent
  voiceGender: PronunciationGender
  onStart: () => void
  onBack: () => void
}) {
  const [previewEntry, setPreviewEntry] = useState<{
    word: Word
    progress: WordProgress
  } | null>(null)
  const dueEntries = words
    .flatMap((word) => {
      const progress = learning.progress[wordKey(learning.bank, word.word)]
      return isDue(progress) && progress ? [{ word, progress }] : []
    })
    .sort((left, right) => left.progress.dueAt - right.progress.dueAt)
    .slice(0, 8)
  const batchSize = Math.min(dueCount, REVIEW_BATCH_SIZE)
  const remainingAfterBatch = Math.max(0, dueCount - batchSize)
  const overdueLabel = (dueAt: number) => {
    const elapsed = Math.max(0, Date.now() - dueAt)
    const minutes = Math.floor(elapsed / 60_000)
    if (minutes < 1) return "刚刚到期"
    if (minutes < 60) return `${minutes} 分钟前到期`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours} 小时前到期`
    return `${Math.floor(hours / 24)} 天前到期`
  }

  return (
    <div className="screen">
      <PageHeader
        title="间隔复习"
        description={`当前词库：${moduleTitle} · 到期单词会混合三种题目`}
        onBack={onBack}
      />
      <section className="review-banner">
        <div className="review-banner__number">{dueCount}</div>
        <div>
          <span className="eyebrow">待复习单词</span>
          <h2>{dueCount ? "现在适合过一遍" : "今天的复习清空了"}</h2>
          <p>
            {dueCount
              ? `每批最多 ${REVIEW_BATCH_SIZE} 个，完成复习后会自动安排下一次出现时间。`
              : "新词记住后，这里会自动出现后续复习任务。"}
          </p>
          {dueCount > REVIEW_BATCH_SIZE && (
            <small className="review-batch-note">
              本批 {batchSize} 个，完成后还剩 {remainingAfterBatch} 个可继续。
            </small>
          )}
        </div>
      </section>
      <PrimaryButton
        icon={RotateCcw}
        onClick={onStart}
        disabled={!dueCount}
        full
      >
        {dueCount ? `开始本批复习 · ${batchSize} 词` : "暂时没有任务"}
      </PrimaryButton>
      <section className="section-block section-block--spaced">
        <div className="section-heading">
          <div>
            <span className="eyebrow">复习队列</span>
            <h2>本轮待复习</h2>
          </div>
          <Clock3 size={19} />
        </div>
        {dueEntries.length ? (
          <div className="word-list">
            {dueEntries.map(({ word, progress }) => (
              <button
                className="word-row word-row--button"
                key={word.word}
                onClick={() => setPreviewEntry({ word, progress })}
                type="button"
                aria-label={`查看 ${word.word} 的复习详情`}
              >
                <span className="word-row__copy">
                  <strong>{word.word}</strong>
                  <span>{word.meaning}</span>
                </span>
                <span className="word-row__due">
                  <Clock3 size={13} />
                  {overdueLabel(progress.dueAt)}
                </span>
                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Check}
            title="暂时不用复习"
            text="继续默写新词，到期后会自动排进这里。"
          />
        )}
      </section>

      {previewEntry && (
        <Modal
          title="复习单词"
          onClose={() => setPreviewEntry(null)}
          footer={
            <>
              <SecondaryButton onClick={() => setPreviewEntry(null)}>
                先看看
              </SecondaryButton>
              <PrimaryButton
                icon={RotateCcw}
                onClick={() => {
                  setPreviewEntry(null)
                  onStart()
                }}
              >
                开始复习
              </PrimaryButton>
            </>
          }
        >
          <div className="review-word-preview">
            <span className="eyebrow">本轮待复习</span>
            <h2>{previewEntry.word.word}</h2>
            <div className="review-word-preview__voice">
              {previewEntry.word.phonetic && (
                <span className="phonetic">{previewEntry.word.phonetic}</span>
              )}
              <PronunciationButton
                word={previewEntry.word.word}
                accent={accent}
                voiceGender={voiceGender}
              />
            </div>
            <WordSenseList
              word={previewEntry.word}
              accent={accent}
              voiceGender={voiceGender}
              className="word-sense-list--preview"
            />
            <div className="review-word-preview__time">
              <Clock3 size={15} />
              {overdueLabel(previewEntry.progress.dueAt)}
              <span>复习后会自动安排下次出现时间</span>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function RewardsScreen({
  learning,
  activeLevel,
  onChoice,
  onRecords,
  onBack,
}: {
  learning: LearningData
  activeLevel: number
  onChoice: (level: number, title: string) => void
  onRecords: () => void
  onBack: () => void
}) {
  return (
    <div className="screen">
      <PageHeader
        title="奖励清单"
        description={`每 ${WORDS_PER_LEVEL} 个单词升一级`}
        onBack={onBack}
        action={
          <button
            className="icon-button"
            onClick={onRecords}
            title="查看奖励记录"
            aria-label="查看奖励记录"
            type="button"
          >
            <Trophy size={19} />
          </button>
        }
      />
      <section className="reward-summary">
        <span className="reward-summary__icon">
          <Gift size={23} />
        </span>
        <div>
          <strong>当前 LV.{activeLevel}</strong>
          <span>达到奖励阶段时会立即提示</span>
        </div>
        <span className="reward-summary__count">
          {learning.records.length} 份已解锁
        </span>
      </section>

      <section className="reward-list">
        {REWARD_MILESTONES.map((milestone) => {
          const record = learning.records.find(
            (item) => item.milestoneId === milestone.id,
          )
          const reached = activeLevel >= milestone.level
          const selected =
            record?.title ||
            learning.rewardChoices[milestone.level] ||
            milestone.options[0]
          return (
            <article
              className={`reward-row reward-row--milestone ${
                reached ? "reached" : ""
              }`}
              key={milestone.id}
            >
              <div className="reward-row__level">LV.{milestone.level}</div>
              <div className="reward-row__copy">
                <strong>{milestone.label}</strong>
                <p>
                  {(milestone.level - 1) * WORDS_PER_LEVEL} 词解锁 ·{" "}
                  {milestone.note}
                </p>
                {milestone.options.length > 1 && (
                  <div className="reward-choice" aria-label="选择奖励内容">
                    {milestone.options.map((option) => (
                      <button
                        key={option}
                        className={selected === option ? "active" : ""}
                        onClick={() => onChoice(milestone.level, option)}
                        disabled={Boolean(record)}
                        type="button"
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <span className="reward-row__status">
                {record ? (
                  <Check size={18} />
                ) : reached ? (
                  <Gift size={18} />
                ) : (
                  <LockKeyhole size={17} />
                )}
              </span>
            </article>
          )
        })}
      </section>

      <button className="records-link" onClick={onRecords} type="button">
        <Trophy size={19} />
        <span>
          <strong>查看奖励记录</strong>
          <small>已经到达的阶段都会保留在这里</small>
        </span>
        <ChevronRight size={19} />
      </button>
    </div>
  )
}

export function CalendarScreen({
  learning,
  onBack,
}: {
  learning: LearningData
  onBack: () => void
}) {
  const today = new Date()
  const [month, setMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1),
  )
  const [selectedDate, setSelectedDate] = useState(todayKey())
  const [lunarLabels, setLunarLabels] = useState<Record<string, LunarDateLabel>>(
    {},
  )
  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const leading = (new Date(year, monthIndex, 1).getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: Array<number | null> = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, index) => index + 1),
  ]
  while (cells.length % 7 !== 0) cells.push(null)

  const monthPrefix = currentMonthKey(month)
  const todayDateKey = todayKey()
  const todayLunar = lunarLabels[todayDateKey]
  const monthNewWords = Object.entries(learning.dailyStats)
    .filter(([date]) => date.startsWith(monthPrefix))
    .reduce((sum, [, stat]) => sum + stat.newWords, 0)
  const monthStudyDays = Object.entries(learning.dailyStats).filter(
    ([date, stat]) => date.startsWith(monthPrefix) && stat.newWords > 0,
  ).length
  const selectedStat = learning.dailyStats[selectedDate]
  let streak = 0
  const cursor = new Date(today)
  if (!learning.dailyStats[todayKey(cursor)]?.newWords) {
    cursor.setDate(cursor.getDate() - 1)
  }
  while (learning.dailyStats[todayKey(cursor)]?.newWords) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  const changeMonth = (offset: number) => {
    setMonth(new Date(year, monthIndex + offset, 1))
  }

  useEffect(() => {
    let cancelled = false
    const dateKeys = cells
      .filter((day): day is number => Boolean(day))
      .map((day) => `${monthPrefix}-${String(day).padStart(2, "0")}`)
    if (!dateKeys.includes(todayDateKey)) dateKeys.push(todayDateKey)

    lunarDateLabels(dateKeys)
      .then((labels) => {
        if (!cancelled) {
          setLunarLabels((current) => ({ ...current, ...labels }))
        }
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [monthPrefix, daysInMonth])

  return (
    <div className="screen">
      <PageHeader
        title="学习日历"
        description={`每天真正记住的单词数${
          todayLunar ? ` · 今天农历${todayLunar.short}` : ""
        }`}
        onBack={onBack}
      />
      <section className="calendar-summary">
        <div>
          <span>本月新记住</span>
          <strong>{monthNewWords}</strong>
        </div>
        <div>
          <span>本月学习</span>
          <strong>{monthStudyDays} 天</strong>
        </div>
        <div>
          <span>连续学习</span>
          <strong>{streak} 天</strong>
        </div>
      </section>

      <section className="calendar-card">
        <div className="calendar-card__header">
          <button
            className="icon-button"
            onClick={() => changeMonth(-1)}
            title="上个月"
            aria-label="上个月"
            type="button"
          >
            <ChevronLeft size={19} />
          </button>
          <strong>
            {year} 年 {monthIndex + 1} 月
          </strong>
          <button
            className="icon-button"
            onClick={() => changeMonth(1)}
            title="下个月"
            aria-label="下个月"
            type="button"
          >
            <ChevronRight size={19} />
          </button>
        </div>
        <div className="calendar-weekdays">
          {weekdays.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="calendar-grid">
          {cells.map((day, index) => {
            if (!day) return <span className="calendar-day calendar-day--empty" key={`empty-${index}`} />
            const key = `${monthPrefix}-${String(day).padStart(2, "0")}`
            const stat = learning.dailyStats[key]
            const isToday = key === todayKey()
            const lunar = lunarLabels[key]
            return (
              <button
                className={`calendar-day ${stat?.newWords ? "has-words" : ""} ${
                  selectedDate === key ? "selected" : ""
                } ${isToday ? "today" : ""}`}
                key={key}
                onClick={() => setSelectedDate(key)}
                type="button"
                aria-label={`${monthIndex + 1}月${day}日，${
                  lunar ? `农历${lunar.full}，` : ""
                }记住 ${stat?.newWords || 0} 个单词`}
              >
                <span className="calendar-day__solar">{day}</span>
                <small
                  className={`calendar-day__lunar ${
                    lunar?.festival ? "calendar-day__lunar--festival" : ""
                  }`}
                  title={
                    lunar
                      ? lunar.festival
                        ? `${lunar.full} · ${lunar.festival}`
                        : lunar.full
                      : "农历日期"
                  }
                >
                  {lunar?.short || "\u00a0"}
                </small>
                {stat?.newWords ? (
                  <strong className="calendar-day__count">{stat.newWords}</strong>
                ) : (
                  <i />
                )}
              </button>
            )
          })}
        </div>
        <p className="calendar-legend">
          <span />
          有学习记录的日期
        </p>
      </section>

      <SelectedDayCard
        date={selectedDate}
        stat={selectedStat}
        lunar={lunarLabels[selectedDate]}
      />
    </div>
  )
}

function SelectedDayCard({
  date,
  stat,
  lunar,
}: {
  date: string
  stat?: DailyStat
  lunar?: LunarDateLabel
}) {
  const parsed = dateFromKey(date)
  return (
    <section className="day-detail">
      <div className="section-heading">
        <div>
          <span className="eyebrow">当日记录</span>
          <h2>
            {parsed.getMonth() + 1} 月 {parsed.getDate()} 日
          </h2>
          <p className="day-detail__lunar">
            农历 {lunar?.full || "加载中..."}
            {lunar?.festival ? ` · ${lunar.festival}` : ""}
          </p>
        </div>
        <CalendarDays size={19} />
      </div>
      <div className="day-detail__stats">
        <div>
          <strong>{stat?.newWords || 0}</strong>
          <span>新记住</span>
        </div>
        <div>
          <strong>{stat?.warmups || 0}</strong>
          <span>热身答题</span>
        </div>
        <div>
          <strong>{stat?.reviews || 0}</strong>
          <span>复习答题</span>
        </div>
      </div>
    </section>
  )
}

export function RecordsScreen({
  learning,
  onBack,
}: {
  learning: LearningData
  onBack: () => void
}) {
  const records = [...learning.records].sort((a, b) => b.earnedAt - a.earnedAt)

  return (
    <div className="screen">
      <PageHeader
        title="奖励记录"
        description="到达阶段后自动留档"
        onBack={onBack}
      />
      <section className="record-overview">
        <div>
          <strong>{records.length}</strong>
          <span>奖励阶段</span>
        </div>
        <div>
          <strong>{getUniqueLearnedCount(learning.learned)}</strong>
          <span>真正记住</span>
        </div>
        <div>
          <strong>{learning.totalSpellingPass}</strong>
          <span>默写通过</span>
        </div>
      </section>
      {records.length ? (
        <div className="record-list">
          {records.map((record) => (
            <div className="record-row" key={record.id}>
              <span className="record-icon">
                <Gift size={17} />
              </span>
              <div className="record-row__copy">
                <strong>{record.title}</strong>
                <p>
                  第 {record.level} 级 ·{" "}
                  {new Intl.DateTimeFormat("zh-CN", {
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(record.earnedAt)}
                </p>
                {record.note && <small>{record.note}</small>}
              </div>
              <span className="status-pill">已解锁</span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Trophy}
          title="第一份奖励还在路上"
          text={`真正记住 ${(3 - 1) * WORDS_PER_LEVEL} 个单词后，会解锁第 3 级奖励。`}
        />
      )}
    </div>
  )
}

export function SettingsScreen({
  user,
  onAccentChange,
  onVoiceGenderChange,
  onAvatarChange,
  onBack,
  onLogout,
  onReset,
}: {
  user: UserAccount
  onAccentChange: (accent: PronunciationAccent) => void
  onVoiceGenderChange: (voiceGender: PronunciationGender) => void
  onAvatarChange: (avatar: string) => void
  onBack: () => void
  onLogout: () => void
  onReset: () => void
}) {
  const avatarInput = useRef<HTMLInputElement>(null)
  const [avatarError, setAvatarError] = useState("")
  const [avatarBusy, setAvatarBusy] = useState(false)

  const changeAvatar = async (file: File | undefined) => {
    if (!file) return
    setAvatarError("")
    if (!file.type.startsWith("image/")) {
      setAvatarError("请选择图片文件。")
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setAvatarError("图片不能超过 10 MB。")
      return
    }
    setAvatarBusy(true)
    const objectUrl = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = objectUrl
      await image.decode()
      const canvas = document.createElement("canvas")
      const outputSize = 160
      canvas.width = outputSize
      canvas.height = outputSize
      const context = canvas.getContext("2d")
      if (!context) throw new Error("图片处理失败")
      const scale = Math.max(
        outputSize / image.naturalWidth,
        outputSize / image.naturalHeight,
      )
      const width = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      context.drawImage(
        image,
        (outputSize - width) / 2,
        (outputSize - height) / 2,
        width,
        height,
      )
      onAvatarChange(canvas.toDataURL("image/jpeg", 0.82))
    } catch {
      setAvatarError("头像处理失败，请换一张图片。")
    } finally {
      URL.revokeObjectURL(objectUrl)
      setAvatarBusy(false)
      if (avatarInput.current) avatarInput.current.value = ""
    }
  }

  return (
    <div className="screen">
      <PageHeader title="我的账户" description="学习记录会同步到云端账户" onBack={onBack} />
      <section className="account-card">
        <button
          className={`account-avatar ${user.avatar ? "account-avatar--image" : ""}`}
          onClick={() => avatarInput.current?.click()}
          aria-label="更换头像"
          title="更换头像"
          disabled={avatarBusy}
          type="button"
        >
          {user.avatar ? (
            <img src={user.avatar} alt="" />
          ) : (
            <UserRound size={28} />
          )}
          <span className="account-avatar__edit">
            {avatarBusy ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <Camera size={14} />
            )}
          </span>
        </button>
        <input
          ref={avatarInput}
          className="visually-hidden"
          type="file"
          accept="image/*"
          onChange={(event) => void changeAvatar(event.target.files?.[0])}
          aria-label="选择头像图片"
        />
        <div>
          <span className="eyebrow">当前账户</span>
          <h2>{user.username}</h2>
          <p>
            创建于{" "}
            {new Intl.DateTimeFormat("zh-CN", {
              year: "numeric",
              month: "long",
              day: "numeric",
            }).format(user.createdAt)}
          </p>
          {avatarError && <small className="account-card__error">{avatarError}</small>}
        </div>
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">发音设置</span>
            <h2>选择朗读口音</h2>
          </div>
          <Headphones size={19} />
        </div>
        <div className="accent-options" role="group" aria-label="选择发音口音">
          <button
            className={user.accent === "uk" ? "active" : ""}
            onClick={() => onAccentChange("uk")}
            aria-pressed={user.accent === "uk"}
            type="button"
          >
            <strong>英式</strong>
            <small>British English</small>
          </button>
          <button
            className={user.accent === "us" ? "active" : ""}
            onClick={() => onAccentChange("us")}
            aria-pressed={user.accent === "us"}
            type="button"
          >
            <strong>美式</strong>
            <small>American English</small>
          </button>
        </div>
        <p className="settings-note">
          当前使用{user.accent === "us" ? "美式" : "英式"}发音，单词和例句朗读都会同步切换。
        </p>
        <span className="settings-control-label">声音性别</span>
        <div
          className="accent-options accent-options--gender"
          role="group"
          aria-label="选择声音性别"
        >
          <button
            className={user.voiceGender === "female" ? "active" : ""}
            onClick={() => onVoiceGenderChange("female")}
            aria-pressed={user.voiceGender === "female"}
            type="button"
          >
            <strong>女声</strong>
            <small>Female voice</small>
          </button>
          <button
            className={user.voiceGender === "male" ? "active" : ""}
            onClick={() => onVoiceGenderChange("male")}
            aria-pressed={user.voiceGender === "male"}
            type="button"
          >
            <strong>男声</strong>
            <small>Male voice</small>
          </button>
        </div>
        <p className="settings-note">
          当前使用{user.accent === "us" ? "美式" : "英式"}
          {user.voiceGender === "male" ? "男声" : "女声"}，单词和例句朗读会保持一致。
        </p>
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">学习规则</span>
            <h2>固定节奏</h2>
          </div>
          <BookCheck size={19} />
        </div>
        <div className="rule-list">
          <div>
            <strong>{WORDS_PER_LEVEL}</strong>
            <span>个新词升一级</span>
          </div>
          <div>
            <strong>{DAILY_NEW_WORD_LIMIT}</strong>
            <span>个新词为一轮</span>
          </div>
          <div>
            <strong>{DAILY_WARMUP_SIZE}</strong>
            <span>个旧词每天热身</span>
          </div>
        </div>
        <p className="settings-note">
          只有默写拼写完全正确，单词才会进入“真正记住”并计入升级进度。答错会留在新词队列中。
        </p>
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">账户操作</span>
            <h2>数据与登录</h2>
          </div>
          <LockKeyhole size={19} />
        </div>
        <SecondaryButton icon={LogOut} onClick={onLogout} full>
          退出当前账户
        </SecondaryButton>
        <button className="link-danger" onClick={onReset} type="button">
          清空当前账户的学习记录
        </button>
        <p className="settings-note">
          使用同一用户名和密码，可以在手机和电脑之间继续同一份学习记录。
        </p>
      </section>

      <p className="version-note">{APP_NAME} · 云端账户版 · v3</p>
    </div>
  )
}

export function OnboardingModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="开始真正的记忆"
      onClose={onClose}
      tone="reward"
      footer={
        <PrimaryButton onClick={onClose} full>
          开始今天的学习
        </PrimaryButton>
      }
    >
      <div className="onboarding-mark">
        <BrandMark compact />
        <Sparkles size={35} />
      </div>
      <p className="modal-copy">
        每 {WORDS_PER_LEVEL} 个默写正确的单词升一级。每天学习新词前，先完成 5
        个旧词热身。
      </p>
      <div className="onboarding-points">
        <span>
          <BookCheck size={16} /> 拼写完全正确才算记住
        </span>
        <span>
          <Headphones size={16} /> 热身混合拼写、词义和听力
        </span>
        <span>
          <Gift size={16} /> 第 3、7、11、15 级有奖励提示
        </span>
      </div>
    </Modal>
  )
}

export function RewardModal({
  record,
  onClose,
  onRecords,
}: {
  record: RewardRecord
  onClose: () => void
  onRecords: () => void
}) {
  return (
    <Modal
      title="奖励解锁！"
      onClose={onClose}
      tone="reward"
      footer={
        <>
          <SecondaryButton onClick={onClose}>继续学习</SecondaryButton>
          <PrimaryButton icon={Trophy} onClick={onRecords}>
            查看记录
          </PrimaryButton>
        </>
      }
    >
      <div className="reward-unlock">
        <div className="reward-unlock__badge">
          <Gift size={34} />
        </div>
        <span className="eyebrow">第 {record.level} 级奖励</span>
        <h2>{record.title}</h2>
        <p>{record.note || "记得兑现给自己的承诺。"}</p>
        <div className="reward-unlock__stamp">
          <Check size={16} /> 奖励记录已保存
        </div>
      </div>
    </Modal>
  )
}
