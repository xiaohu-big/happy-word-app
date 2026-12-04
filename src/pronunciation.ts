import type { PronunciationAccent } from "./types"

let activeAudio: HTMLAudioElement | null = null
let activeUtterance: SpeechSynthesisUtterance | null = null
let activeCleanup: (() => void) | null = null
let playbackGeneration = 0

const PRONUNCIATION_ENDPOINT = "https://dict.youdao.com/dictvoice"

const accentLocale = (accent: PronunciationAccent) =>
  accent === "us" ? "en-US" : "en-GB"

const accentVoicePreferences: Record<PronunciationAccent, string[]> = {
  uk: [
    "google uk english",
    "microsoft libby",
    "microsoft sonia",
    "microsoft ryan",
    "daniel",
    "serena",
    "kate",
    "arthur",
  ],
  us: [
    "google us english",
    "microsoft aria",
    "microsoft jenny",
    "microsoft guy",
    "samantha",
    "alex",
    "ava",
  ],
}

const waitForVoices = async () => {
  const synthesis = window.speechSynthesis
  const loaded = synthesis.getVoices()
  if (loaded.length) return loaded

  return new Promise<SpeechSynthesisVoice[]>((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      window.clearTimeout(timeout)
      synthesis.removeEventListener("voiceschanged", finish)
      resolve(synthesis.getVoices())
    }
    const timeout = window.setTimeout(finish, 1_500)
    synthesis.addEventListener("voiceschanged", finish, { once: true })
  })
}

const chooseAccentVoice = (
  voices: SpeechSynthesisVoice[],
  accent: PronunciationAccent,
) => {
  const locale = accentLocale(accent).toLowerCase()
  const exactMatches = voices.filter((voice) =>
    voice.lang.replace("_", "-").toLowerCase().startsWith(locale),
  )
  if (!exactMatches.length) {
    return voices.find((voice) =>
      voice.lang.toLowerCase().startsWith("en"),
    )
  }

  const preferences = accentVoicePreferences[accent]
  return exactMatches.sort((left, right) => {
    const score = (voice: SpeechSynthesisVoice) => {
      const name = `${voice.name} ${voice.voiceURI}`.toLowerCase()
      const preferredIndex = preferences.findIndex((item) =>
        name.includes(item),
      )
      return (
        (preferredIndex >= 0 ? 100 - preferredIndex : 0) +
        (/natural|neural|premium|enhanced/i.test(name) ? 20 : 0)
      )
    }
    return score(right) - score(left)
  })[0]
}

const splitSentenceForAudio = (sentence: string, maxLength = 180) => {
  const normalized = sentence.replace(/\s+/g, " ").trim()
  const fragments = normalized.match(/[^.!?;:]+[.!?;:]*/g) || [normalized]
  const chunks: string[] = []

  for (const fragment of fragments) {
    let remaining = fragment.trim()
    while (remaining.length > maxLength) {
      const space = remaining.lastIndexOf(" ", maxLength)
      const comma = remaining.lastIndexOf(", ", maxLength)
      const splitAt = comma > maxLength * 0.55 ? comma + 1 : space
      const safeSplit = splitAt > 0 ? splitAt : maxLength
      chunks.push(remaining.slice(0, safeSplit).trim())
      remaining = remaining.slice(safeSplit).trim()
    }
    if (remaining) chunks.push(remaining)
  }

  return chunks.filter(Boolean)
}

const stopActivePlayback = () => {
  playbackGeneration += 1
  const cleanup = activeCleanup
  activeCleanup = null
  cleanup?.()
  if (activeAudio) {
    activeAudio.pause()
    activeAudio.currentTime = 0
    activeAudio = null
  }
  if (activeUtterance && "speechSynthesis" in window) {
    window.speechSynthesis.cancel()
    activeUtterance = null
  }
}

const playAudio = (
  word: string,
  onStarted: () => void,
  accent: PronunciationAccent,
) =>
  new Promise<void>((resolve, reject) => {
    const audioType = accent === "us" ? 2 : 1
    const audio = new Audio(
      `${PRONUNCIATION_ENDPOINT}?type=${audioType}&audio=${encodeURIComponent(word)}`,
    )
    let settled = false
    activeAudio = audio
    audio.preload = "auto"
    audio.volume = 1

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
      if (activeAudio === audio) activeAudio = null
      if (activeCleanup === finish) activeCleanup = null
      reject(error instanceof Error ? error : new Error("音频播放失败"))
    }
    const timeout = window.setTimeout(
      () => fail(new Error("音频加载超时")),
      12_000,
    )

    audio.addEventListener("ended", finish, { once: true })
    audio.addEventListener("error", () => fail(), { once: true })
    activeCleanup = finish
    audio
      .play()
      .then(onStarted)
      .catch((error) => fail(error))
  })

const playSpeech = (
  text: string,
  onStarted: () => void,
  accent: PronunciationAccent,
  mode: "word" | "sentence" = "word",
) =>
  new Promise<void>((resolve, reject) => {
    if (!("speechSynthesis" in window)) {
      reject(new Error("当前浏览器不支持语音播放"))
      return
    }

    const generation = playbackGeneration
    let utterance: SpeechSynthesisUtterance | null = null
    let settled = false
    let timeout: number | undefined

    const finish = () => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (activeUtterance === utterance) activeUtterance = null
      if (activeCleanup === finish) activeCleanup = null
      resolve()
    }
    const fail = (error?: unknown) => {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      if (activeUtterance === utterance) activeUtterance = null
      if (activeCleanup === finish) activeCleanup = null
      reject(error instanceof Error ? error : new Error("语音播放失败"))
    }

    void waitForVoices()
      .then((voices) => {
        if (settled) return
        if (generation !== playbackGeneration) {
          finish()
          return
        }
        const locale = accentLocale(accent)
        const preferredVoice = chooseAccentVoice(voices, accent)
        utterance = new SpeechSynthesisUtterance(text)
        activeUtterance = utterance
        utterance.lang = locale
        utterance.voice = preferredVoice || null
        utterance.rate = mode === "sentence" ? 0.92 : 0.82
        utterance.pitch = 1
        utterance.onend = finish
        utterance.onerror = () => fail()
        timeout = window.setTimeout(
          () => fail(new Error("语音播放超时")),
          Math.max(8_000, Math.min(30_000, text.length * 120)),
        )
        activeCleanup = finish
        window.speechSynthesis.cancel()
        window.speechSynthesis.resume()
        window.speechSynthesis.speak(utterance)
        onStarted()
      })
      .catch(fail)
  })

export const playPronunciation = async (
  word: string,
  onStarted: () => void,
  accent: PronunciationAccent = "uk",
) => {
  stopActivePlayback()
  try {
    await playAudio(word, onStarted, accent)
  } catch {
    stopActivePlayback()
    await playSpeech(word, onStarted, accent)
  }
}

export const playSentence = async (
  sentence: string,
  onStarted: () => void,
  accent: PronunciationAccent = "uk",
) => {
  stopActivePlayback()
  const generation = playbackGeneration
  let started = false
  const markStarted = () => {
    if (started) return
    started = true
    onStarted()
  }

  try {
    for (const chunk of splitSentenceForAudio(sentence)) {
      if (generation !== playbackGeneration) return
      await playAudio(chunk, markStarted, accent)
    }
  } catch {
    if (generation !== playbackGeneration) return
    stopActivePlayback()
    await playSpeech(sentence, markStarted, accent, "sentence")
  }
}

export const stopPronunciation = stopActivePlayback
