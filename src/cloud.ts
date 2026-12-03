import { normalizeStoredUser } from "./state"
import type { UserAccount } from "./types"

const CLOUD_DOCUMENT = "https://api.npoint.io/2b1621f45ceff8e57160"
const CLOUD_VERSION = 3
const SYNC_ATTEMPTS = 3

export interface CloudSnapshot {
  version: typeof CLOUD_VERSION
  app: "happy-word"
  updatedAt: number
  users: UserAccount[]
}

const normalizeSnapshot = (value: unknown): CloudSnapshot => {
  if (!value || typeof value !== "object") {
    throw new Error("云端账户数据格式不正确")
  }

  const candidate = value as Partial<CloudSnapshot>
  const users = Array.isArray(candidate.users)
    ? candidate.users
        .filter(
          (user): user is UserAccount =>
            Boolean(
              user &&
                typeof user.id === "string" &&
                typeof user.username === "string" &&
                typeof user.usernameKey === "string" &&
                typeof user.passwordHash === "string" &&
                user.learning,
            ),
        )
        .map(normalizeStoredUser)
    : []

  return {
    version: CLOUD_VERSION,
    app: "happy-word",
    updatedAt:
      typeof candidate.updatedAt === "number" ? candidate.updatedAt : 0,
    users,
  }
}

const userVersion = (user: UserAccount) =>
  Math.max(user.updatedAt || 0, user.lastLoginAt || 0, user.createdAt || 0)

export const mergeUsers = (...groups: UserAccount[][]): UserAccount[] => {
  const users = new Map<string, UserAccount>()

  for (const group of groups) {
    for (const rawUser of group) {
      const user = normalizeStoredUser(rawUser)
      const key = user.usernameKey || user.username.trim().toLocaleLowerCase("en-US")
      const existing = users.get(key)
      if (!existing || userVersion(user) >= userVersion(existing)) {
        users.set(key, user)
      }
    }
  }

  return [...users.values()]
}

export const fetchCloudStore = async (): Promise<CloudSnapshot> => {
  const response = await fetch(
    `${CLOUD_DOCUMENT}?sync=${Date.now()}-${Math.random().toString(36).slice(2)}`,
    { cache: "no-store" },
  )
  if (!response.ok) {
    throw new Error(`云端账户暂时不可用（${response.status}）`)
  }
  return normalizeSnapshot(await response.json())
}

const matchesExpectedVersions = (
  actual: CloudSnapshot,
  expected: CloudSnapshot,
) => {
  const actualByKey = new Map(
    actual.users.map((user) => [user.usernameKey, userVersion(user)]),
  )
  return expected.users.every(
    (user) => actualByKey.get(user.usernameKey) === userVersion(user),
  )
}

let syncQueue = Promise.resolve()

export const syncCloudUsers = (localUsers: UserAccount[]) => {
  const task = syncQueue.then(async () => {
    let lastError: unknown = new Error("云端同步失败")

    for (let attempt = 0; attempt < SYNC_ATTEMPTS; attempt += 1) {
      try {
        const current = await fetchCloudStore()
        const users = mergeUsers(current.users, localUsers)
        const snapshot: CloudSnapshot = {
          version: CLOUD_VERSION,
          app: "happy-word",
          updatedAt: Date.now(),
          users,
        }
        const response = await fetch(CLOUD_DOCUMENT, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: JSON.stringify(snapshot),
        })
        if (!response.ok) {
          throw new Error(`云端同步暂时不可用（${response.status}）`)
        }

        const verified = await fetchCloudStore()
        if (matchesExpectedVersions(verified, snapshot)) {
          return verified
        }
        lastError = new Error("云端记录刚刚被其他设备更新，正在重新合并")
      } catch (error) {
        lastError = error
      }

      await new Promise((resolve) => window.setTimeout(resolve, 350 * (attempt + 1)))
    }

    throw lastError instanceof Error ? lastError : new Error("云端同步失败")
  })

  syncQueue = task.then(
    () => undefined,
    () => undefined,
  )
  return task
}
