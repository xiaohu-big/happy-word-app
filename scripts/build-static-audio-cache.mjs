import fs from "node:fs"
import path from "node:path"
import { execFileSync, spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const NEURAL_ENDPOINT =
  "https://innoai-edge-tts-text-to-speech.hf.space/gradio_api/call/tts_interface"
const DEFAULT_OUTPUT = path.join(ROOT, ".audio-cache")

const voices = {
  "uk-female": "en-GB-SoniaNeural - en-GB (Female)",
  "uk-male": "en-GB-RyanNeural - en-GB (Male)",
  "us-female": "en-US-AvaNeural - en-US (Female)",
  "us-male": "en-US-AndrewNeural - en-US (Male)",
}

const args = process.argv.slice(2)
const normalizeText = (value) => value.replace(/\s+/g, " ").trim()
const readArg = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 ? args[index + 1] : fallback
}
const output = path.resolve(readArg("output", DEFAULT_OUTPUT))
const limit = Number(readArg("limit", "1200"))
const concurrency = Math.max(1, Number(readArg("concurrency", "5")))
const budgetMinutes = Math.max(1, Number(readArg("budget-minutes", "45")))
const checkpointEvery = Math.max(
  0,
  Number(readArg("checkpoint-every", "0")),
)
const checkpointBranch = readArg("checkpoint-branch", "").trim()
const requestedVoices = readArg(
  "voices",
  "uk-female,uk-male,us-female,us-male",
)
  .split(",")
  .map((value) => value.trim())
  .filter((value) => voices[value])

const u32Hex = (value) => (value >>> 0).toString(16).padStart(8, "0")

export const staticAudioHash = (value) => {
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193)
    second = Math.imul(second ^ code, 0x85ebca6b)
  }
  return `${u32Hex(first)}${u32Hex(second)}`
}

const sentenceDelivery = (sentence) => {
  const normalized = sentence.replace(/\s+/g, " ").trim()
  const isLong = normalized.split(" ").length > 24
  const isGentle =
    /\b(sorry|sadly|afraid|gently|quietly|unfortunately|regret|miss)\b/i.test(
      normalized,
    )
  const isExcited =
    /[!]\s*["']?$/.test(normalized) ||
    /\b(amazing|wonderful|great|delighted|excited|finally|hurray)\b/i.test(
      normalized,
    )

  if (isExcited && !isGentle) return { rate: 3, pitch: 3 }
  if (isGentle) return { rate: -7, pitch: -2 }
  if (/[?]\s*["']?$/.test(normalized)) return { rate: -3, pitch: 3 }
  if (isLong) return { rate: -6, pitch: 0 }
  return { rate: -4, pitch: 1 }
}

const bankOrder = ["gaokao", "cet4", "cet6", "tem8"]
const wordFiles = fs
  .readdirSync(path.join(ROOT, "public", "data"))
  .filter((name) => /^words-.*\.json$/.test(name))
  .sort((left, right) => {
    const leftKey = left.slice(6, -5)
    const rightKey = right.slice(6, -5)
    return bankOrder.indexOf(leftKey) - bankOrder.indexOf(rightKey)
  })

const phraseTasks = []
const seenWords = new Set()
const seenSentences = new Set()
for (const file of wordFiles) {
  const rows = JSON.parse(
    fs.readFileSync(path.join(ROOT, "public", "data", file), "utf8"),
  )
  for (const row of rows) {
    if (!seenWords.has(row.word)) {
      seenWords.add(row.word)
      phraseTasks.push({ text: normalizeText(row.word), mode: "word" })
    }
    if (row.example?.trim()) {
      const example = normalizeText(row.example)
      if (!seenSentences.has(example)) {
        seenSentences.add(example)
        phraseTasks.push({ text: example, mode: "sentence" })
      }
    }
    for (const sense of row.senses || []) {
      if (sense.example?.trim()) {
        const example = normalizeText(sense.example)
        if (!seenSentences.has(example)) {
          seenSentences.add(example)
          phraseTasks.push({ text: example, mode: "sentence" })
        }
      }
    }
  }
}

const tasks = []
for (const phrase of phraseTasks) {
  for (const voiceName of requestedVoices) {
    const voice = voices[voiceName]
    const delivery =
      phrase.mode === "sentence"
        ? sentenceDelivery(phrase.text)
        : { rate: -5, pitch: 0 }
    const cacheKey = `${voice}|${phrase.mode}|${delivery.rate}|${delivery.pitch}|${phrase.text}`
    const hash = staticAudioHash(cacheKey)
    tasks.push({
      ...phrase,
      ...delivery,
      voice,
      voiceName,
      cacheKey,
      hash,
      relativePath: path.join("audio", hash.slice(0, 2), `${hash}.mp3`),
    })
  }
}

const pending = []
let generatedAtStart = 0
for (const task of tasks) {
  if (fs.existsSync(path.join(output, task.relativePath))) {
    generatedAtStart += 1
  } else {
    pending.push(task)
  }
}
const selected = pending.slice(0, limit)
const startedAt = Date.now()
const deadline = startedAt + budgetMinutes * 60_000
let cursor = 0
let completed = 0
let failed = 0

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const writeCacheMetadata = (status) => {
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(
    path.join(output, "README.md"),
    [
      "# Generated pronunciation cache",
      "",
      "This branch is generated automatically for 今日有芬.",
      "Files are addressed by content hash and are not edited by hand.",
      "",
    ].join("\n"),
  )
  fs.writeFileSync(
    path.join(output, "enabled.json"),
    `${JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
    })}\n`,
  )
  fs.writeFileSync(
    path.join(output, "state.json"),
    `${JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        status,
        taskTotal: tasks.length,
        voiceOrder: requestedVoices,
        generatedFiles: generatedAtStart + completed,
        processedThisRun: completed + failed,
        selectedThisRun: selected.length,
        failedThisRun: failed,
      },
      null,
      2,
    )}\n`,
  )
}

const runGit = (args) =>
  execFileSync("git", args, {
    cwd: output,
    stdio: "inherit",
    timeout: 120_000,
  })

const pushCheckpoint = (status) => {
  writeCacheMetadata(status)
  if (!checkpointEvery || !checkpointBranch) return

  const paths = ["README.md", "enabled.json", "state.json"]
  if (fs.existsSync(path.join(output, "audio"))) paths.push("audio")
  runGit(["add", ...paths])
  const diff = spawnSync("git", ["diff", "--cached", "--quiet"], {
    cwd: output,
  })
  if (diff.status === 0) return

  runGit([
    "commit",
    "-m",
    `chore: cache pronunciation checkpoint (${generatedAtStart + completed}/${tasks.length})`,
  ])

  let lastError
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      runGit(["push", "origin", `HEAD:${checkpointBranch}`])
      console.log(
        `checkpoint pushed: ${generatedAtStart + completed}/${tasks.length}`,
      )
      return
    } catch (error) {
      lastError = error
      console.error(`checkpoint push attempt ${attempt} failed`)
      if (attempt < 3) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2_000)
      }
    }
  }
  throw lastError
}

const generateAudio = async (task) => {
  const response = await fetch(NEURAL_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      data: [task.text, task.voice, task.rate, task.pitch],
    }),
    signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) {
    throw new Error(`语音任务创建失败：${response.status}`)
  }
  const created = await response.json()
  if (!created.event_id) throw new Error("语音任务缺少 event_id")

  const eventResponse = await fetch(`${NEURAL_ENDPOINT}/${created.event_id}`, {
    headers: { Accept: "text/event-stream" },
    signal: AbortSignal.timeout(60_000),
  })
  if (!eventResponse.ok) {
    throw new Error(`语音任务失败：${eventResponse.status}`)
  }
  const events = await eventResponse.text()
  let audioUrl = ""
  for (const line of events.split(/\r?\n/)) {
    if (!line.startsWith("data: ")) continue
    try {
      const payload = JSON.parse(line.slice(6))
      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.output?.data)
          ? payload.output.data
          : []
      const file = items.find(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof item.url === "string",
      )
      if (file?.url) audioUrl = file.url
    } catch {}
  }
  if (!audioUrl) throw new Error("语音服务没有返回音频")

  const audioResponse = await fetch(audioUrl, {
    signal: AbortSignal.timeout(60_000),
  })
  if (!audioResponse.ok) {
    throw new Error(`音频下载失败：${audioResponse.status}`)
  }
  const bytes = Buffer.from(await audioResponse.arrayBuffer())
  if (bytes.length < 200) throw new Error("音频文件为空")
  const target = path.join(output, task.relativePath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, bytes)
}

const worker = async () => {
  while (Date.now() < deadline) {
    const index = cursor
    cursor += 1
    const task = selected[index]
    if (!task) return
    try {
      await generateAudio(task)
      completed += 1
    } catch (error) {
      failed += 1
      console.error(
        `failed ${task.voiceName} ${task.mode} ${task.text}: ${error.message}`,
      )
      await sleep(800)
    }
    if ((completed + failed) % 50 === 0) {
      console.log(
        `progress ${completed + failed}/${selected.length}; ok=${completed}; failed=${failed}`,
      )
    }
    if (checkpointEvery && (completed + failed) % checkpointEvery === 0) {
      pushCheckpoint("running")
    }
  }
}

writeCacheMetadata("starting")

console.log(
  JSON.stringify(
    {
      output,
      taskTotal: tasks.length,
      pendingBefore: pending.length,
      selected: selected.length,
      voices: requestedVoices,
      concurrency,
      budgetMinutes,
    },
    null,
    2,
  ),
)

await Promise.all(Array.from({ length: concurrency }, () => worker()))
pushCheckpoint("complete")
console.log(
  JSON.stringify(
    {
      generatedFiles: generatedAtStart + completed,
      taskTotal: tasks.length,
      completed,
      failed,
    },
    null,
    2,
  ),
)
