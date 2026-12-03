import emailjs from "@emailjs/browser"
import { APP_NAME, NOTIFICATION_EMAIL } from "./config"
import type { RewardMilestone, RewardRecord } from "./types"

const SERVICE_ID = "service_pfi2rrg"
const TEMPLATE_ID = "template_jaibets"
const PUBLIC_KEY = "CGDohKKrrQW9wNpyQ"

export interface MilestoneResult {
  record: RewardRecord
  error?: string
}

export const createRewardRecord = (
  milestone: RewardMilestone,
  rewardTitle: string,
): RewardRecord => ({
  id: `reward-${milestone.id}-${Date.now()}`,
  milestoneId: milestone.id,
  level: milestone.level,
  title: rewardTitle,
  note: milestone.note,
  earnedAt: Date.now(),
  notification: "pending",
})

export const sendRewardEmail = async (
  username: string,
  milestone: RewardMilestone,
  rewardTitle: string,
  learnedCount: number,
  pendingRecord = createRewardRecord(milestone, rewardTitle),
): Promise<MilestoneResult> => {
  try {
    await emailjs.send(
      SERVICE_ID,
      TEMPLATE_ID,
      {
        to_email: NOTIFICATION_EMAIL,
        to_name: `${APP_NAME}奖励提醒`,
        subject: `【${APP_NAME}】${username} 达到第 ${milestone.level} 级`,
        message: `${username} 已达到第 ${milestone.level} 级，累计记住 ${learnedCount} 个单词。本次奖励：${rewardTitle}。请按约定兑现。`,
        user_name: username,
        reward_name: rewardTitle,
        reward_note: milestone.note,
        progress: `累计记住 ${learnedCount} 个单词`,
        milestone: `第 ${milestone.level} 级`,
        app_name: APP_NAME,
      },
      { publicKey: PUBLIC_KEY },
    )
    return { record: { ...pendingRecord, notification: "sent" } }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      record: {
        ...pendingRecord,
        notification: "failed",
        notificationError: message,
      },
      error: message,
    }
  }
}
