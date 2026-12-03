import emailjs from "@emailjs/browser"
import type { Profile, Reward, RewardRecord } from "./types"

const SERVICE_ID = "service_pfi2rrg"
const TEMPLATE_ID = "template_jaibets"
const PUBLIC_KEY = "CGDohKKrrQW9wNpyQ"

export interface MilestoneResult {
  record: RewardRecord
  error?: string
}

const messageFor = (profile: Profile, reward: Reward, level: number) =>
  `${profile.name} 已完成「${reward.level} 关」，当前触发奖励：${reward.title}。奖励说明：${reward.note || "无"}。完成关卡：${level}。请按约定兑现这份奖励。`

export const sendRewardEmail = async (
  profile: Profile,
  reward: Reward,
  level: number,
  notificationEmail: string,
): Promise<MilestoneResult> => {
  const record: RewardRecord = {
    id: `reward-${reward.id}-${Date.now()}`,
    rewardId: reward.id,
    level: reward.level,
    title: reward.title,
    note: reward.note,
    earnedAt: Date.now(),
    email: "pending",
  }
  try {
    await emailjs.send(
      SERVICE_ID,
      TEMPLATE_ID,
      {
        to_email: notificationEmail,
        to_name: "词汇冒险奖励提醒",
        subject: `【词汇冒险】${profile.name} 完成第 ${reward.level} 关`,
        message: messageFor(profile, reward, level),
        user_name: profile.name,
        reward_name: reward.title,
        reward_note: reward.note,
        progress: `完成第 ${level} 关`,
        milestone: `第 ${reward.level} 关`,
        app_name: "词汇冒险",
      },
      { publicKey: PUBLIC_KEY },
    )
    return { record: { ...record, email: "sent" } }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { record: { ...record, email: "failed", emailError: message }, error: message }
  }
}

export const sendTestEmail = async (notificationEmail: string) => {
  await emailjs.send(
    SERVICE_ID,
    TEMPLATE_ID,
    {
      to_email: notificationEmail,
      to_name: "词汇冒险奖励提醒",
      subject: "【词汇冒险】邮件通知测试",
      message: "邮件通道连接成功。以后达到奖励关卡时，这里会收到提醒。",
      user_name: "测试",
      reward_name: "邮件通知测试",
      progress: "连接正常",
      milestone: "测试邮件",
      app_name: "词汇冒险",
    },
    { publicKey: PUBLIC_KEY },
  )
}
