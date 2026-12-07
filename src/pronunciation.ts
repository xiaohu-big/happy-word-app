import type {
  PronunciationAccent,
  PronunciationGender,
} from "./types"

export type PronunciationMode = "word" | "sentence"

export interface PronunciationClip {
  text: string
  mode: PronunciationMode
}

let activeAudio: HTMLAudioElement | null = null
let activeCleanup: (() => void) | null = null
let activeNeuralRequest: AbortController | null = null
let playbackGeneration = 0

const NEURAL_ENDPOINT =
  "https://innoai-edge-tts-text-to-speech.hf.space/gradio_api/call/tts_interface"
const STATIC_CACHE_ORIGINS = [
  "https://cdn.jsdelivr.net/gh/xiaohu-big/happy-word-app@audio-cache",
  "https://fastly.jsdelivr.net/gh/xiaohu-big/happy-word-app@audio-cache",
  "https://raw.githubusercontent.com/xiaohu-big/happy-word-app/audio-cache",
]
const STATIC_CACHE_RETRY_MS = 5 * 60_000
const STATIC_AUDIO_TIMEOUT_MS = 5_000
const AUDIO_CACHE = "happy-word-neural-tts-v2"
const AUDIO_CACHE_PREFIX = "https://happy-word.invalid/neural-tts/"
const MAX_MEMORY_CLIPS = 100
const MAX_CACHED_CLIPS = 480
const PREFETCH_CONCURRENCY = 2
const GENERATION_TIMEOUT = 15_000
const PLAYBACK_TIMEOUT = 10_000

const createSilentAudioUrl = () => {
  const sampleRate = 8_000
  const sampleCount = 800
  const bytes = new Uint8Array(44 + sampleCount)
  const view = new DataView(bytes.buffer)
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) {
      view.setUint8(offset + index, text.charCodeAt(index))
    }
  }

  writeText(0, "RIFF")
  view.setUint32(4, 36 + sampleCount, true)
  writeText(8, "WAVEfmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate, true)
  view.setUint16(32, 1, true)
  view.setUint16(34, 8, true)
  writeText(36, "data")
  view.setUint32(40, sampleCount, true)
  bytes.fill(128, 44)
  return `data:audio/wav;base64,${btoa(
    String.fromCharCode(...bytes),
  )}`
}

const SILENT_AUDIO_URL = createSilentAudioUrl()

const neuralVoices: Record<
  PronunciationAccent,
  Record<PronunciationGender, string>
> = {
  uk: {
    female: "en-GB-SoniaNeural - en-GB (Female)",
    male: "en-GB-RyanNeural - en-GB (Male)",
  },
  us: {
    female: "en-US-AvaNeural - en-US (Female)",
    male: "en-US-AndrewNeural - en-US (Male)",
  },
}

interface ClipDelivery {
  rate: number
  pitch: number
}

interface PreparedClip extends ClipDelivery {
  text: string
  mode: PronunciationMode
  voice: string
  cacheKey: string
  cacheRequest: string
}

const u32Hex = (value: number) =>
  (value >>> 0).toString(16).padStart(8, "0")

export const staticAudioHash = (value: string) => {
  let first = 0x811c9dc5
  let second = 0x9e3779b9
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    first = Math.imul(first ^ code, 0x01000193)
    second = Math.imul(second ^ code, 0x85ebca6b)
  }
  return `${u32Hex(first)}${u32Hex(second)}`
}

const staticAudioUrl = (hash: string, origin: string) =>
  `${origin}/audio/${hash.slice(0, 2)}/${hash}.mp3`

const probeStaticOrigin = async (origin: string) => {
  const response = await fetch(`${origin}/enabled.json`, {
    cache: "no-cache",
    signal: AbortSignal.timeout(4_000),
  })
  if (!response.ok) return false
  const enabled = (await response.json()) as { version?: unknown }
  return enabled.version === 1
}

const resolveStaticAudioOrigins = () => {
  const now = Date.now()
  if (
    staticOrigins.checkedAt &&
    now - staticOrigins.checkedAt < STATIC_CACHE_RETRY_MS
  ) {
    return Promise.resolve(staticOrigins.urls)
  }
  if (staticOrigins.pending) return staticOrigins.pending

  staticOrigins.pending = Promise.all(
    STATIC_CACHE_ORIGINS.map(async (origin) => {
      try {
        return (await probeStaticOrigin(origin)) ? origin : null
      } catch {
        return null
      }
    }),
  )
    .then((origins) => {
      staticOrigins.urls = origins.filter(
        (origin): origin is string => Boolean(origin),
      )
      staticOrigins.checkedAt = Date.now()
      return staticOrigins.urls
    })
    .finally(() => {
      staticOrigins.pending = null
    })
  return staticOrigins.pending
}

interface RememberedClip {
  url: string
  objectUrl: boolean
}

const rememberedClips = new Map<string, RememberedClip>()
const prefetchQueue: PreparedClip[] = []
const prefetchKeys = new Set<string>()
const activePrefetchKeys = new Set<string>()
const generationRequests = new Map<string, Promise<string>>()
const staticOrigins: {
  checkedAt: number
  pending: Promise<string[]> | null
  urls: string[]
} = {
  checkedAt: 0,
  pending: null,
  urls: [],
}
let prefetchActive = 0
let cachePromise: Promise<Cache | null> | null = null

const sentenceDelivery = (sentence: string): ClipDelivery => {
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

const prepareClip = (
  clip: PronunciationClip,
  accent: PronunciationAccent,
  gender: PronunciationGender,
): PreparedClip => {
  const text = clip.text.replace(/\s+/g, " ").trim()
  const delivery =
    clip.mode === "sentence" ? sentenceDelivery(text) : { rate: -5, pitch: 0 }
  const voice = neuralVoices[accent][gender]
  const cacheKey = `${voice}|${clip.mode}|${delivery.rate}|${delivery.pitch}|${text}`
  return {
    ...delivery,
    text,
    mode: clip.mode,
    voice,
    cacheKey,
    cacheRequest: `${AUDIO_CACHE_PREFIX}${encodeURIComponent(cacheKey)}`,
  }
}

const getAudioCache = () => {
  if (!("caches" in window)) return Promise.resolve(null)
  cachePromise ||= caches.open(AUDIO_CACHE).catch(() => null)
  return cachePromise
}

const rememberClip = (key: string, url: string, objectUrl: boolean) => {
  const previous = rememberedClips.get(key)
  if (previous?.objectUrl && previous.url !== url) {
    URL.revokeObjectURL(previous.url)
  }
  if (!previous && rememberedClips.size >= MAX_MEMORY_CLIPS) {
    const oldest = rememberedClips.entries().next().value
    if (oldest) {
      rememberedClips.delete(oldest[0])
      if (oldest[1].objectUrl) URL.revokeObjectURL(oldest[1].url)
    }
  }
  rememberedClips.set(key, { url, objectUrl })
}

const trimAudioCache = async (cache: Cache) => {
  const keys = await cache.keys()
  const managedKeys = keys.filter((request) =>
    request.url.startsWith(AUDIO_CACHE_PREFIX),
  )
  const excess = managedKeys.length - MAX_CACHED_CLIPS
  if (excess <= 0) return
  await Promise.all(
    managedKeys.slice(0, excess).map((request) => cache.delete(request)),
  )
}

const getCachedClipUrl = async (clip: PreparedClip) => {
  const remembered = rememberedClips.get(clip.cacheKey)
  if (remembered) return remembered.url

  const cache = await getAudioCache()
  if (!cache) return null
  try {
    const response = await cache.match(clip.cacheRequest)
    if (!response) return null
    const url = URL.createObjectURL(await response.blob())
    rememberClip(clip.cacheKey, url, true)
    return url
  } catch {
    return null
  }
}

const getStaticClipUrl = async (clip: PreparedClip) => {
  const origins = await resolveStaticAudioOrigins()
  if (!origins.length) return null
  const hash = staticAudioHash(clip.cacheKey)
  for (const origin of origins) {
    try {
      const response = await fetch(staticAudioUrl(hash, origin), {
        cache: "force-cache",
        signal: AbortSignal.timeout(STATIC_AUDIO_TIMEOUT_MS),
      })
      if (!response.ok) continue
      const blob = await response.blob()
      if (!blob.size) continue
      const cache = await getAudioCache()
      if (cache) {
        await cache.put(
          clip.cacheRequest,
          new Response(blob, {
            headers: {
              "Content-Type": blob.type || "audio/mpeg",
              "Cache-Control": "public, max-age=31536000, immutable",
            },
          }),
        )
        await trimAudioCache(cache)
      }
      const url = URL.createObjectURL(blob)
      rememberClip(clip.cacheKey, url, true)
      return url
    } catch {
      // Try the next static mirror before falling back to live generation.
    }
  }
  return null
}

const generateClipUrl = async (
  clip: PreparedClip,
  foreground: boolean,
) => {
  const controller = new AbortController()
  if (foreground) {
    activeNeuralRequest?.abort()
    activeNeuralRequest = controller
  }
  const timeout = window.setTimeout(
    () => controller.abort(),
    GENERATION_TIMEOUT,
  )

  try {
    const createdResponse = await fetch(NEURAL_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        data: [clip.text, clip.voice, clip.rate, clip.pitch],
      }),
      signal: controller.signal,
    })
    if (!createdResponse.ok) {
      throw new Error(`语音生成请求失败：${createdResponse.status}`)
    }
    const created = (await createdResponse.json()) as { event_id?: string }
    if (!created.event_id) throw new Error("语音生成任务创建失败")

    const eventResponse = await fetch(`${NEURAL_ENDPOINT}/${created.event_id}`, {
      headers: { Accept: "text/event-stream" },
      signal: controller.signal,
    })
    if (!eventResponse.ok) {
      throw new Error(`语音生成失败：${eventResponse.status}`)
    }
    const events = await eventResponse.text()
    let audioUrl = ""
    for (const line of events.split(/\r?\n/)) {
      if (!line.startsWith("data: ")) continue
      try {
        const payload = JSON.parse(line.slice(6)) as unknown
        const items = Array.isArray(payload)
          ? payload
          : Array.isArray(
                (payload as { output?: { data?: unknown } }).output?.data,
              )
            ? (payload as { output: { data: unknown[] } }).output.data
            : []
        const file = items.find(
          (item): item is { url: string } =>
            Boolean(
              item &&
                typeof item === "object" &&
                typeof (item as { url?: unknown }).url === "string",
            ),
        )
        if (file?.url) audioUrl = file.url
      } catch {}
    }
    if (!audioUrl) throw new Error("语音服务没有返回音频")
    return audioUrl
  } finally {
    window.clearTimeout(timeout)
    if (foreground && activeNeuralRequest === controller) {
      activeNeuralRequest = null
    }
  }
}

const requestGeneratedClipUrl = (
  clip: PreparedClip,
  foreground: boolean,
) => {
  const pending = generationRequests.get(clip.cacheKey)
  if (pending) return pending
  const request = generateClipUrl(clip, foreground).finally(() => {
    generationRequests.delete(clip.cacheKey)
  })
  generationRequests.set(clip.cacheKey, request)
  return request
}

const cacheRemoteClip = async (clip: PreparedClip, remoteUrl: string) => {
  const cache = await getAudioCache()
  if (!cache) return
  try {
    const response = await fetch(remoteUrl, { cache: "force-cache" })
    if (!response.ok) return
    const blob = await response.blob()
    if (!blob.size) return
    await cache.put(
      clip.cacheRequest,
      new Response(blob, {
        headers: {
          "Content-Type": blob.type || "audio/mpeg",
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      }),
    )
    await trimAudioCache(cache)
    rememberClip(
      clip.cacheKey,
      URL.createObjectURL(blob),
      true,
    )
  } catch {}
}

const runPrefetchQueue = () => {
  while (
    prefetchActive < PREFETCH_CONCURRENCY &&
    prefetchQueue.length > 0
  ) {
    const clip = prefetchQueue.shift()
    if (!clip) return
    prefetchActive += 1
    activePrefetchKeys.add(clip.cacheKey)
    void (async () => {
      try {
        if (await getCachedClipUrl(clip)) return
        if (await getStaticClipUrl(clip)) return
        const remoteUrl = await requestGeneratedClipUrl(clip, false)
        await cacheRemoteClip(clip, remoteUrl)
      } catch {
        // Background preparation is best-effort and never interrupts study.
      } finally {
        activePrefetchKeys.delete(clip.cacheKey)
        prefetchKeys.delete(clip.cacheKey)
        prefetchActive -= 1
        runPrefetchQueue()
      }
    })()
  }
}

export const prewarmPronunciations = (
  clips: PronunciationClip[],
  accent: PronunciationAccent = "uk",
  gender: PronunciationGender = "female",
) => {
  if (navigator.onLine === false) return
  if (navigator.storage?.persist) {
    void navigator.storage.persist().catch(() => false)
  }

  for (const clip of clips) {
    if (!clip.text.trim()) continue
    const prepared = prepareClip(clip, accent, gender)
    if (
      rememberedClips.has(prepared.cacheKey) ||
      prefetchKeys.has(prepared.cacheKey)
    ) {
      if (
        prefetchKeys.has(prepared.cacheKey) &&
        !activePrefetchKeys.has(prepared.cacheKey)
      ) {
        const queuedIndex = prefetchQueue.findIndex(
          (item) => item.cacheKey === prepared.cacheKey,
        )
        if (queuedIndex >= 0) {
          const [queued] = prefetchQueue.splice(queuedIndex, 1)
          prefetchQueue.unshift(queued)
        }
      }
      continue
    }
    prefetchKeys.add(prepared.cacheKey)
    prefetchQueue.push(prepared)
  }
  runPrefetchQueue()
}

const stopActivePlayback = () => {
  playbackGeneration += 1
  activeNeuralRequest?.abort()
  activeNeuralRequest = null
  const cleanup = activeCleanup
  activeCleanup = null
  cleanup?.()
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.currentTime = 0
    activeAudio = null
  }
}

const prepareAudioElement = () => {
  const audio = new Audio(SILENT_AUDIO_URL)
  audio.loop = true
  audio.preload = "auto"
  audio.volume = 1
  audio.setAttribute("playsinline", "true")
  audio.setAttribute("webkit-playsinline", "true")
  activeAudio = audio
  void audio.play().catch(() => undefined)
  return audio
}

const playAudioUrl = (
  audio: HTMLAudioElement,
  url: string,
  onStarted: () => void,
) =>
  new Promise<void>((resolve, reject) => {
    let settled = false
    audio.pause()
    audio.loop = false
    audio.src = url
    audio.load()

    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (activeAudio === audio) activeAudio = null
      if (activeCleanup === finish) activeCleanup = null
      resolve()
    }
    const fail = (error?: unknown) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (activeAudio === audio) {
        audio.pause()
        activeAudio = null
      }
      if (activeCleanup === finish) activeCleanup = null
      reject(error instanceof Error ? error : new Error("音频播放失败"))
    }
    const timeout = window.setTimeout(
      () => fail(new Error("音频播放超时")),
      PLAYBACK_TIMEOUT,
    )

    audio.addEventListener("ended", finish, { once: true })
    audio.addEventListener("error", () => fail(), { once: true })
    activeCleanup = finish
    audio
      .play()
      .then(onStarted)
      .catch((error) => fail(error))
  })

const playNeuralClip = async (
  clip: PronunciationClip,
  onStarted: () => void,
  accent: PronunciationAccent,
  gender: PronunciationGender,
) => {
  stopActivePlayback()
  const generation = playbackGeneration
  const prepared = prepareClip(clip, accent, gender)
  const audio = prepareAudioElement()
  try {
    const cachedUrl =
      (await getCachedClipUrl(prepared)) ||
      (await getStaticClipUrl(prepared))
    if (generation !== playbackGeneration) return

    if (cachedUrl) {
      rememberClip(prepared.cacheKey, cachedUrl, cachedUrl.startsWith("blob:"))
      await playAudioUrl(audio, cachedUrl, onStarted)
      return
    }

    const temporaryUrl = await requestGeneratedClipUrl(prepared, true)
    if (generation !== playbackGeneration) return
    rememberClip(prepared.cacheKey, temporaryUrl, false)
    const playback = playAudioUrl(audio, temporaryUrl, onStarted)
    void cacheRemoteClip(prepared, temporaryUrl)
    await playback
  } catch (error) {
    if (activeAudio === audio) {
      audio.pause()
      activeAudio = null
    }
    throw error
  }
}

export const playPronunciation = async (
  word: string,
  onStarted: () => void,
  accent: PronunciationAccent = "uk",
  gender: PronunciationGender = "female",
) => {
  await playNeuralClip({ text: word, mode: "word" }, onStarted, accent, gender)
}

export const playSentence = async (
  sentence: string,
  onStarted: () => void,
  accent: PronunciationAccent = "uk",
  gender: PronunciationGender = "female",
) => {
  await playNeuralClip(
    { text: sentence, mode: "sentence" },
    onStarted,
    accent,
    gender,
  )
}

export const stopPronunciation = stopActivePlayback
