import type { PronunciationAccent } from "./types"

let activeAudio: HTMLAudioElement | null = null
let activeUtterance: SpeechSynthesisUtterance | null = null
let activeCleanup: (() => void) | null = null

const PRONUNCIATION_ENDPOINT = "https://dict.youdao.com/dictvoice"

const accentLocale = (accent: PronunciationAccent) =>
  accent === "us" ? "en-US" : "en-GB"

const stopActivePlayback = () => {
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
  word: string,
  onStarted: () => void,
  accent: PronunciationAccent,
) =>
  new Promise<void>((resolve, reject) => {
    if (!("speechSynthesis" in window)) {
      reject(new Error("当前浏览器不支持语音播放"))
      return
    }

    const utterance = new SpeechSynthesisUtterance(word)
    const voices = window.speechSynthesis.getVoices()
    const locale = accentLocale(accent)
    const preferredVoice = voices.find((voice) =>
      new RegExp(`^${locale}`, "i").test(voice.lang),
    )
    let settled = false
    activeUtterance = utterance
    utterance.lang = preferredVoice?.lang || locale
    utterance.voice = preferredVoice || null
    utterance.rate = 0.82
    utterance.pitch = 1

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
    const timeout = window.setTimeout(
      () => fail(new Error("语音播放超时")),
      8_000,
    )

    utterance.onend = finish
    utterance.onerror = () => fail()
    activeCleanup = finish
    window.speechSynthesis.cancel()
    window.speechSynthesis.resume()
    window.speechSynthesis.speak(utterance)
    onStarted()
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
  await playSpeech(sentence, onStarted, accent)
}

export const stopPronunciation = stopActivePlayback
