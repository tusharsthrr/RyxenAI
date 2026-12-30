import { useEffect, useRef, useState } from 'react'
import type { LanguagePreference } from './api'

export const languages = {
  auto: 'Auto',
  english: 'English',
  hindi: 'Hindi',
  hinglish: 'Hinglish',
  german: 'German',
  french: 'French',
  spanish: 'Spanish',
  japanese: 'Japanese',
}
const locales = {
  auto: 'en-IN',
  english: 'en-US',
  hindi: 'hi-IN',
  hinglish: 'en-IN',
  german: 'de-DE',
  french: 'fr-FR',
  spanish: 'es-ES',
  japanese: 'ja-JP',
}
type Recognition = {
  lang: string
  start(): void
  abort(): void
  stop(): void
  onstart: () => void
  onend: () => void
  onerror: (event: { error: string }) => void
  onresult: (event: { results: { 0: { 0: { transcript: string } } } }) => void
}

export function useVoice(
  language: LanguagePreference,
  append: (text: string) => void,
  warn: (error: string) => void,
) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [selected, select] = useState(() => localStorage.getItem('ryxen.voice') || '')
  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth) return
    const refresh = () => setVoices(synth.getVoices())
    refresh()
    synth.addEventListener('voiceschanged', refresh)
    return () => synth.removeEventListener('voiceschanged', refresh)
  }, [])
  const mic = useRef<Recognition | null>(null)
  const speech = useRef<SpeechSynthesisUtterance | null>(null)
  const [listening, listen] = useState(false)
  const [speaking, say] = useState<number | null>(null)
  function stop() {
    const current = mic.current
    mic.current = null
    current?.abort()
    listen(false)
    speech.current = null
    window.speechSynthesis?.cancel()
    say(null)
  }
  function dictate() {
    if (mic.current) {
      mic.current.stop()
      return
    }
    stop()
    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Engine || !window.isSecureContext)
      return warn('Dictation requires a supported browser on HTTPS or localhost. You can still type.')
    warn('')
    const rec = new Engine()
    mic.current = rec
    rec.lang = locales[language]
    rec.onstart = () => {
      if (rec === mic.current) listen(true)
    }
    rec.onresult = (e) => {
      if (rec === mic.current) append(e.results[0][0].transcript)
    }
    rec.onend = () => {
      if (rec === mic.current) {
        mic.current = null
        listen(false)
      }
    }
    rec.onerror = (e) => {
      if (rec === mic.current)
        warn(
          e.error === 'not-allowed'
            ? 'Microphone permission denied. You can still type.'
            : 'Dictation failed (' + e.error + '). You can still type.',
        )
      rec.onend()
    }
    try {
      rec.start()
    } catch {
      rec.onend()
      warn('Microphone unavailable. You can still type.')
    }
  }
  function read(text: string, index: number, mode?: string) {
    stop()
    if (speaking === index) return
    if (!window.speechSynthesis) return warn('Voice playback unavailable in this browser.')
    const line = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ''))
    line.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : locales[language]
    const matching = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(line.lang.slice(0, 2)))
    line.voice =
      voices.find((v) => v.voiceURI === selected) ??
      matching.find((v) => v.lang === line.lang && /natural|neural|premium/i.test(v.name)) ??
      matching.find((v) => v.lang === line.lang) ??
      matching[0] ??
      null
    line.rate = mode === 'analytical' || mode === 'serious' ? 0.93 : 1
    speech.current = line
    line.onstart = () => {
      if (speech.current === line) say(index)
    }
    line.onend = () => {
      if (speech.current === line) say(null)
    }
    line.onerror = () => {
      if (speech.current === line) {
        say(null)
        warn('Voice unavailable. Try another device voice.')
      }
    }
    speechSynthesis.speak(line)
  }
  return { voices, selected, select, stop, dictate, read, listening, speaking }
}
