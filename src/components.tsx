import { useState } from "react"
import type { Dispatch, SetStateAction } from "react"
import {
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  Eye,
  Gift,
  Languages,
  Mail,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  XCircle,
} from "lucide-react"
import { sendTestEmail } from "./email"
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
  EmptyState,
  Modal,
  PageHeader,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
} from "./ui"
import { isDue, wordKey } from "./words"

const bankKeys = ["gaokao", "cet4", "cet6", "tem8"] as const
const bankColors: Record<BankKey, string> = {
  gaokao: "yellow",
  cet4: "green",
  cet6: "blue",
  tem8: "coral",
  all: "ink",
}

export function ProfileSwitch({
  profile,
  onSwitch,
}: {
  profile: Profile
  onSwitch: (id: Profile["id"]) => void
}) {
  return (
    <div className="profile-switch" aria-label="切换使用者">
      {(["me", "wife"] as const).map((id) => (
        <button
          key={id}
          className={profile.id === id ? "active" : ""}
          onClick={() => onSwitch(id)}
          type="button"
        >
          <span>{id === "me" ? "我" : "媳妇"}</span>
        </button>
      ))}
    </div>
  )
}

export function HomeScreen({
  profile,
  manifest,
  activeLevel,
  totalLearned,
  bankTotal,
  dueCount,
  dailyCount,
  onStart,
  onReview,
  onNavigate,
  onBank,
}: {
  profile: Profile
  manifest: Manifest
  activeLevel: number
  totalLearned: number
  bankTotal: number
  dueCount: number
  dailyCount: number
  onStart: () => void
  onReview: () => void
  onNavigate: (screen: Screen) => void
  onBank: (bank: BankKey) => void
}) {
  const currentProgress = totalLearned % profile.wordsPerLevel
  const remaining = profile.wordsPerLevel - currentProgress
  const nextReward = profile.rewards.find((reward) => reward.level > activeLevel)
  const bankMeta = profile.bank === "all" ? manifest.all : manifest.banks[profile.bank]

  return (
    <div className="screen screen--home">
      <PageHeader
        title={`${profile.id === "me" ? "你好" : "媳妇好"}，${profile.name}`}
        description="今天也只刷一小步"
      />

      <section className="home-hero">
        <div className="hero-lines" aria-hidden="true" />
        <div className="home-hero__copy">
          <span className="eyebrow">
            <Sparkles size={14} /> 今日小冒险
          </span>
          <h1>
            {profile.id === "wife"
              ? "今天也来闯两关"
              : "把单词变成你的小胜利"}
          </h1>
          <p>
            {bankMeta.title} · 已掌握{" "}
            {totalLearned.toLocaleString()} / {bankTotal.toLocaleString()}
          </p>
          <div className="hero-actions">
            <PrimaryButton icon={BookOpen} onClick={onStart}>
              开始刷词
            </PrimaryButton>
            <button className="text-button" onClick={onReview} type="button">
              <RotateCcw size={16} /> 复习 {dueCount}
            </button>
          </div>
        </div>
        <div className="level-orbit" aria-label={`当前第 ${activeLevel + 1} 关`}>
          <div className="level-orbit__sun">
            <span>LV.</span>
            <strong>{activeLevel + 1}</strong>
          </div>
          <div className="level-orbit__ring" />
          <span className="level-orbit__star">✦</span>
        </div>
      </section>

      <section className="home-progress">
        <div>
          <small>当前关卡进度</small>
          <strong>
            {currentProgress} / {profile.wordsPerLevel}
          </strong>
        </div>
        <ProgressBar value={(currentProgress / profile.wordsPerLevel) * 100} />
        <span>下一关还差 {remaining} 词</span>
      </section>

      <section className="quick-stats">
        <div>
          <span className="stat-icon stat-icon--flame">
            <Sparkles size={19} />
          </span>
          <strong>{profile.studyDates.length}</strong>
          <span>学习天数</span>
        </div>
        <div>
          <span className="stat-icon stat-icon--green">
            <Check size={19} />
          </span>
          <strong>{dailyCount}</strong>
          <span>今日记录</span>
        </div>
        <div>
          <span className="stat-icon stat-icon--blue">
            <Clock3 size={19} />
          </span>
          <strong>{dueCount}</strong>
          <span>待复习</span>
        </div>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow">切换路线</span>
            <h2>我的词库</h2>
          </div>
          <Languages size={20} />
        </div>
        <div className="bank-grid">
          {bankKeys.map((key) => {
            const meta = manifest.banks[key]
            return (
              <button
                key={key}
                className={`bank-card bank-card--${bankColors[key]} ${
                  profile.bank === key ? "selected" : ""
                }`}
                onClick={() => onBank(key)}
                type="button"
              >
                <span className="bank-card__dot" />
                <span className="bank-card__copy">
                  <strong>{meta.short}</strong>
                  <small>{meta.count.toLocaleString()} 词</small>
                </span>
                {profile.bank === key && <Check size={17} />}
              </button>
            )
          })}
          <button
            className={`bank-card bank-card--${bankColors.all} ${
              profile.bank === "all" ? "selected" : ""
            }`}
            onClick={() => onBank("all")}
            type="button"
          >
            <span className="bank-card__dot" />
            <span className="bank-card__copy">
              <strong>综合</strong>
              <small>{manifest.all.count.toLocaleString()} 词</small>
            </span>
            {profile.bank === "all" && <Check size={17} />}
          </button>
        </div>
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
          <strong>下一份奖励</strong>
          <small>{nextReward?.title || "全部奖励已解锁"}</small>
        </span>
        <span className="reward-peek__level">
          {nextReward ? `LV.${nextReward.level}` : "完成"}
        </span>
        <ChevronRight size={19} />
      </button>
    </div>
  )
}

export function SessionScreen({
  profile,
  words,
  index,
  revealed,
  mode,
  known,
  again,
  onReveal,
  onAnswer,
  onBack,
}: {
  profile: Profile
  words: Word[]
  index: number
  revealed: boolean
  mode: "study" | "review"
  known: number
  again: number
  onReveal: () => void
  onAnswer: (correct: boolean) => void
  onBack: () => void
}) {
  const word = words[index]
  const speak = (text: string) => {
    if (!("speechSynthesis" in window)) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = "en-US"
    utterance.rate = 0.82
    window.speechSynthesis.speak(utterance)
  }

  if (!word) {
    return (
      <EmptyState
        icon={BookOpen}
        title="这一轮结束了"
        text="回到今日页，看看下一步。"
      />
    )
  }

  const progress = profile.progress[wordKey(profile.bank, word.word)]

  return (
    <div className="screen screen--session">
      <PageHeader
        title={mode === "review" ? "复习一下" : "刷词时间"}
        description={`${
          profile.bank === "all" ? "综合" : profile.bank.toUpperCase()
        } · ${index + 1} / ${words.length}`}
        onBack={onBack}
      />
      <div className="session-meter">
        <ProgressBar value={(index / Math.max(words.length, 1)) * 100} />
        <div className="session-counts">
          <span>
            <Check size={14} /> {known}
          </span>
          <span>
            <XCircle size={14} /> {again}
          </span>
        </div>
      </div>

      <section
        className={`flashcard ${revealed ? "flashcard--revealed" : ""}`}
        onClick={onReveal}
      >
        <div className="flashcard__top">
          <span>{word.level ? word.level.toUpperCase() : "WORD"}</span>
          <span>#{word.rank}</span>
        </div>
        <div className="flashcard__word">
          <h1>{word.word}</h1>
          {word.phonetic && <p className="phonetic">{word.phonetic}</p>}
          <button
            className="speaker-button"
            onClick={(event) => {
              event.stopPropagation()
              speak(word.word)
            }}
            aria-label="朗读单词"
            type="button"
          >
            <Volume2 size={21} />
          </button>
        </div>
        {!revealed ? (
          <div className="flashcard__hint">
            <Eye size={18} />
            <span>点一下，看看它是什么意思</span>
          </div>
        ) : (
          <div className="flashcard__answer">
            <span className="eyebrow">释义</span>
            <p>{word.meaning || "这个词还没有中文释义。"}</p>
            {word.example && (
              <div className="example">
                <strong>{word.example}</strong>
                {word.exampleCn && <span>{word.exampleCn}</span>}
              </div>
            )}
          </div>
        )}
        <div className="flashcard__bottom">
          <span>{progress ? `复习阶段 ${progress.stage + 1} / 6` : "新词"}</span>
          <span>{revealed ? "已揭晓" : "点击揭晓"}</span>
        </div>
      </section>

      {revealed ? (
        <div className="answer-actions">
          <SecondaryButton icon={RotateCcw} onClick={() => onAnswer(false)} full>
            还不熟
          </SecondaryButton>
          <PrimaryButton icon={Check} onClick={() => onAnswer(true)} full>
            记住了
          </PrimaryButton>
        </div>
      ) : (
        <PrimaryButton icon={Eye} onClick={onReveal} full>
          看释义
        </PrimaryButton>
      )}
      <p className="session-tip">
        答对 {profile.wordsPerLevel} 个新词升一级，达到奖励关卡会自动通知。
      </p>
    </div>
  )
}

export function ReviewScreen({
  profile,
  words,
  dueCount,
  onStart,
  onBack,
}: {
  profile: Profile
  words: Word[]
  dueCount: number
  onStart: () => void
  onBack: () => void
}) {
  const dueWords = words
    .filter((word) => isDue(profile.progress[wordKey(profile.bank, word.word)]))
    .slice(0, 8)

  return (
    <div className="screen">
      <PageHeader
        title="间隔复习"
        description="今天到期，明天轻松"
        onBack={onBack}
      />
      <section className="review-banner">
        <div className="review-banner__number">{dueCount}</div>
        <div>
          <span className="eyebrow">待复习单词</span>
          <h2>{dueCount ? "现在适合过一遍" : "今天的复习清空了"}</h2>
          <p>
            {dueCount
              ? "答对会拉开下次复习间隔，答错会尽快再见。"
              : "新词学完后，这里会自动出现复习任务。"}
          </p>
        </div>
      </section>
      <PrimaryButton
        icon={RotateCcw}
        onClick={onStart}
        disabled={!dueCount}
        full
      >
        {dueCount ? "开始复习" : "暂时没有任务"}
      </PrimaryButton>
      <section className="section-block">
        <div className="section-heading">
          <div>
            <span className="eyebrow">复习队列</span>
            <h2>最近到期</h2>
          </div>
          <Clock3 size={19} />
        </div>
        {dueWords.length ? (
          <div className="word-list">
            {dueWords.map((word) => (
              <div className="word-row" key={word.word}>
                <strong>{word.word}</strong>
                <span>{word.meaning}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Check}
            title="复习干干净净"
            text="学新词时选择“还不熟”，它会重新回到这里。"
          />
        )}
      </section>
    </div>
  )
}

export function RewardsScreen({
  profile,
  level,
  onUpdate,
}: {
  profile: Profile
  level: number
  onUpdate: (rewards: Reward[]) => void
}) {
  const [title, setTitle] = useState("")
  const [note, setNote] = useState("")
  const [levelInput, setLevelInput] = useState(String(level + 3))
  const [formError, setFormError] = useState("")
  const [pendingDelete, setPendingDelete] = useState<Reward | null>(null)

  const addReward = () => {
    const target = Number(levelInput)
    if (!title.trim()) {
      setFormError("先写下想给自己的奖励。")
      return
    }
    if (!Number.isFinite(target) || target <= level) {
      setFormError(`解锁关卡需要高于当前第 ${level + 1} 关。`)
      return
    }
    onUpdate(
      [
        ...profile.rewards,
        {
          id: `r-${Date.now()}`,
          level: Math.round(target),
          title: title.trim(),
          note: note.trim(),
        },
      ].sort((a, b) => a.level - b.level),
    )
    setTitle("")
    setNote("")
    setLevelInput(String(Math.round(target) + 3))
    setFormError("")
  }

  const removeReward = () => {
    if (!pendingDelete) return
    onUpdate(profile.rewards.filter((reward) => reward.id !== pendingDelete.id))
    setPendingDelete(null)
  }

  return (
    <div className="screen">
      <PageHeader title="奖励清单" description="自己定目标，到了就兑现" />
      <section className="reward-summary">
        <span className="reward-summary__icon">
          <Gift size={23} />
        </span>
        <div>
          <strong>当前第 {level + 1} 关</strong>
          <span>每 {profile.wordsPerLevel} 个新词升一级</span>
        </div>
        <span className="reward-summary__count">
          {profile.records.length} 份已获得
        </span>
      </section>
      <section className="reward-list">
        {profile.rewards.map((reward) => {
          const reached = level >= reward.level
          return (
            <div
              className={`reward-row ${reached ? "reached" : ""}`}
              key={reward.id}
            >
              <div className="reward-row__level">LV.{reward.level}</div>
              <div className="reward-row__copy">
                <strong>{reward.title}</strong>
                <p>{reward.note || "到点兑现"}</p>
              </div>
              <span className="reward-row__status">
                {reached ? <Check size={18} /> : <Trophy size={18} />}
              </span>
              <button
                className="icon-button icon-button--quiet"
                onClick={() => setPendingDelete(reward)}
                aria-label={`删除奖励 ${reward.title}`}
                type="button"
              >
                <Trash2 size={16} />
              </button>
            </div>
          )
        })}
        {!profile.rewards.length && (
          <EmptyState
            icon={Gift}
            title="还没有奖励"
            text="在下面写下第一个让你期待的小目标。"
          />
        )}
      </section>

      <section className="form-card">
        <div className="section-heading">
          <div>
            <span className="eyebrow">新奖励</span>
            <h2>给自己一个盼头</h2>
          </div>
          <Sparkles size={19} />
        </div>
        <label>
          奖励内容
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：一顿火锅"
            maxLength={40}
          />
        </label>
        <label>
          奖励说明
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="写点让你期待的"
            maxLength={80}
          />
        </label>
        <label>
          解锁关卡
          <input
            type="number"
            min={level + 1}
            value={levelInput}
            onChange={(event) => setLevelInput(event.target.value)}
          />
        </label>
        {formError && <p className="form-error">{formError}</p>}
        <PrimaryButton icon={Plus} onClick={addReward} full>
          加入奖励清单
        </PrimaryButton>
      </section>

      {pendingDelete && (
        <Modal
          title="删除这份奖励？"
          onClose={() => setPendingDelete(null)}
          tone="danger"
          footer={
            <>
              <SecondaryButton onClick={() => setPendingDelete(null)}>
                保留
              </SecondaryButton>
              <PrimaryButton onClick={removeReward}>删除</PrimaryButton>
            </>
          }
        >
          <p className="modal-copy">
            “{pendingDelete.title}”会从奖励清单移除，已获得的记录仍会保留。
          </p>
        </Modal>
      )}
    </div>
  )
}

export function RecordsScreen({ profile }: { profile: Profile }) {
  const records = [...profile.records].sort((a, b) => b.earnedAt - a.earnedAt)

  return (
    <div className="screen">
      <PageHeader title="奖励记录" description={`${profile.name}的成就存档`} />
      <section className="record-overview">
        <div>
          <strong>{records.length}</strong>
          <span>已获得奖励</span>
        </div>
        <div>
          <strong>{profile.studyDates.length}</strong>
          <span>学习天数</span>
        </div>
        <div>
          <strong>{profile.totalKnown.toLocaleString()}</strong>
          <span>答对次数</span>
        </div>
      </section>
      {records.length ? (
        <div className="record-list">
          {records.map((record) => (
            <div className="record-row" key={record.id}>
              <span className={`record-icon record-icon--${record.email}`}>
                {record.email === "sent" ? (
                  <Mail size={17} />
                ) : (
                  <Gift size={17} />
                )}
              </span>
              <div className="record-row__copy">
                <strong>{record.title}</strong>
                <p>
                  第 {record.level} 关 ·{" "}
                  {new Intl.DateTimeFormat("zh-CN", {
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(record.earnedAt)}
                </p>
                {record.note && <small>{record.note}</small>}
              </div>
              <span className={`status-pill status-pill--${record.email}`}>
                {record.email === "sent"
                  ? "已通知"
                  : record.email === "off"
                    ? "仅记录"
                    : record.email === "failed"
                      ? "通知失败"
                      : "发送中"}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={Trophy}
          title="第一份奖励还在路上"
          text="完成一个奖励关卡后，这里会留下记录。"
        />
      )}
    </div>
  )
}

export function SettingsScreen({
  state,
  setState,
  onBack,
  onReset,
}: {
  state: AppState
  setState: Dispatch<SetStateAction<AppState>>
  onBack: () => void
  onReset: () => void
}) {
  const [emailSending, setEmailSending] = useState(false)
  const [emailMessage, setEmailMessage] = useState("")
  const active = state.profiles[state.settings.activeProfile]

  const sendTest = async () => {
    setEmailSending(true)
    setEmailMessage("")
    try {
      await sendTestEmail(state.settings.notificationEmail)
      setEmailMessage("测试邮件已发出，请检查收件箱。")
    } catch {
      setEmailMessage("测试邮件发送失败，请检查 EmailJS 模板配置。")
    } finally {
      setEmailSending(false)
    }
  }

  const updateActive = (update: (profile: Profile) => Profile) =>
    setState((current) => ({
      ...current,
      profiles: {
        ...current.profiles,
        [current.settings.activeProfile]: update(
          current.profiles[current.settings.activeProfile],
        ),
      },
    }))

  return (
    <div className="screen">
      <PageHeader
        title="设置"
        description="把冒险调成你喜欢的样子"
        onBack={onBack}
      />
      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">档案</span>
            <h2>当前使用人</h2>
          </div>
          <Pencil size={18} />
        </div>
        <div className="profile-choices">
          {(["me", "wife"] as const).map((id) => (
            <button
              key={id}
              className={state.settings.activeProfile === id ? "selected" : ""}
              onClick={() =>
                setState((current) => ({
                  ...current,
                  settings: { ...current.settings, activeProfile: id },
                }))
              }
              type="button"
            >
              <span>{id === "me" ? "我" : "媳妇"}</span>
              <small>{state.profiles[id].name}</small>
            </button>
          ))}
        </div>
        <label>
          名字
          <input
            value={active.name}
            onChange={(event) =>
              updateActive((current) => ({
                ...current,
                name: event.target.value,
              }))
            }
            maxLength={20}
          />
        </label>
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">节奏</span>
            <h2>学习设置</h2>
          </div>
          <Save size={18} />
        </div>
        <div className="field-grid">
          <label>
            每关单词数
            <input
              type="number"
              min="5"
              max="100"
              value={active.wordsPerLevel}
              onChange={(event) => {
                const value = Math.max(
                  5,
                  Math.min(100, Number(event.target.value) || 20),
                )
                updateActive((current) => ({
                  ...current,
                  wordsPerLevel: value,
                }))
              }}
            />
          </label>
          <label>
            每日目标
            <input
              type="number"
              min="5"
              max="100"
              value={active.dailyGoal}
              onChange={(event) => {
                const value = Math.max(
                  5,
                  Math.min(100, Number(event.target.value) || 20),
                )
                updateActive((current) => ({
                  ...current,
                  dailyGoal: value,
                }))
              }}
            />
          </label>
        </div>
      </section>

      <section className="settings-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">通知</span>
            <h2>奖励邮件</h2>
          </div>
          <Mail size={18} />
        </div>
        <label className="switch-row">
          <span>
            <strong>达到关卡时发邮件</strong>
            <small>默认发送到 1165872335@qq.com</small>
          </span>
          <input
            type="checkbox"
            checked={state.settings.emailEnabled}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                settings: {
                  ...current.settings,
                  emailEnabled: event.target.checked,
                },
              }))
            }
          />
        </label>
        <label>
          通知邮箱
          <input
            type="email"
            value={state.settings.notificationEmail}
            onChange={(event) =>
              setState((current) => ({
                ...current,
                settings: {
                  ...current.settings,
                  notificationEmail: event.target.value,
                },
              }))
            }
          />
        </label>
        <SecondaryButton
          icon={Mail}
          onClick={sendTest}
          disabled={emailSending || !state.settings.notificationEmail}
          full
        >
          {emailSending ? "正在发送..." : "发送测试邮件"}
        </SecondaryButton>
        {emailMessage && <p className="form-note">{emailMessage}</p>}
      </section>

      <section className="settings-section danger-zone">
        <button className="link-danger" onClick={onReset} type="button">
          <Trash2 size={17} /> 清空所有学习记录
        </button>
        <small>不会删除词库和邮件配置。</small>
      </section>
      <p className="version-note">词汇冒险 · 初版 · 数据保存在当前浏览器</p>
    </div>
  )
}

export function OnboardingModal({
  profile,
  notificationEmail,
  onClose,
}: {
  profile: Profile
  notificationEmail: string
  onClose: () => void
}) {
  return (
    <Modal
      title="欢迎来到词汇冒险"
      onClose={onClose}
      tone="reward"
      footer={
        <PrimaryButton onClick={onClose} full>
          开始今天的小冒险
        </PrimaryButton>
      }
    >
      <div className="onboarding-mark">
        <BrandMark compact />
        <Sparkles size={35} />
      </div>
      <p className="modal-copy">
        每答对一批新词就升一级。达到你设置的关卡，会弹出奖励提示，并把记录留在“记录”页。
      </p>
      <div className="onboarding-points">
        <span>
          <Check size={16} /> 四套考试词库
        </span>
        <span>
          <Clock3 size={16} /> 错词会回来
        </span>
        <span>
          <Gift size={16} /> 奖励可自定义
        </span>
      </div>
      <p className="modal-fine">
        {profile.name}的奖励提醒会发送到 {notificationEmail}。
      </p>
    </Modal>
  )
}

export function RewardModal({
  record,
  profile,
  onClose,
  onRecords,
}: {
  record: RewardRecord
  profile: Profile
  onClose: () => void
  onRecords: () => void
}) {
  const mailText =
    record.email === "sent"
      ? "奖励邮件已发送"
      : record.email === "off"
        ? "邮件提醒已关闭，奖励已记录"
        : "邮件发送失败，奖励已记录"

  return (
    <Modal
      title="奖励解锁！"
      onClose={onClose}
      tone="reward"
      footer={
        <>
          <SecondaryButton onClick={onClose}>继续刷词</SecondaryButton>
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
        <span className="eyebrow">第 {record.level} 关奖励</span>
        <h2>{record.title}</h2>
        <p>{record.note || "记得兑现给自己的承诺。"}</p>
        <div className="reward-unlock__mail">
          <Mail size={16} />
          <span>
            {profile.name} · {mailText}
          </span>
        </div>
      </div>
    </Modal>
  )
}
