let activeAudio: HTMLAudioElement | null = null
let activeUtterance: SpeechSynthesisUtterance | null = null
let activeCleanup: (() => void) | null = null

const PRONUNCIATION_ENDPOINT =
  "https://dict.youdao.com/dictvoice?type=1&audio="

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

const playAudio = (word: string, onStarted: () => void) =>
  new Promise<void>((resolve, reject) => {
    const audio = new Audio(`${PRONUNCIATION_ENDPOINT}${encodeURIComponent(word)}`)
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

const playSpeech = (word: string, onStarted: () => void) =>
  new Promise<void>((resolve, reject) => {
    if (!("speechSynthesis" in window)) {
      reject(new Error("当前浏览器不支持语音播放"))
      return
    }

    const utterance = new SpeechSynthesisUtterance(word)
    const voices = window.speechSynthesis.getVoices()
    const englishVoice =
      voices.find((voice) => /^en-GB/i.test(voice.lang)) ||
      voices.find((voice) => /^en/i.test(voice.lang))
    let settled = false
    activeUtterance = utterance
    utterance.lang = englishVoice?.lang || "en-GB"
    utterance.voice = englishVoice || null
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
) => {
  stopActivePlayback()
  try {
    await playAudio(word, onStarted)
  } catch {
    stopActivePlayback()
    await playSpeech(word, onStarted)
  }
}

export const playSentence = async (
  sentence: string,
  onStarted: () => void,
) => {
  stopActivePlayback()
  await playSpeech(sentence, onStarted)
}

export const stopPronunciation = stopActivePlayback
