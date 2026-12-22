import { useEffect, useRef, useState, type FormEvent } from 'react'
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  Activity,
  ArrowUpRight,
  Bell,
  Bot,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Command,
  FileText,
  Grid2X2,
  History,
  Eye,
  EyeOff,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Menu,
  Mic,
  Mic2,
  MoreHorizontal,
  Search,
  Send,
  Settings,
  Sparkles,
  Square,
  UserRound,
  Volume2,
  X,
  Zap,
} from 'lucide-react'
import { getSession, login, logout, register, sendChatMessage, type AuthUser, type ChatMessage, type LanguagePreference } from './api'
import { CREATOR_PROFILE } from './profile'

type CoreState = 'idle' | 'listening' | 'processing' | 'speaking' | 'error'
type VoiceMode = 'normal' | 'analytical' | 'alert' | 'playful' | 'serious' | 'cinematic'
type ConversationMessage = ChatMessage & { id: string; error?: boolean }
type ConversationRecord = { id: string; title: string; updatedAt: string; messages: ConversationMessage[] }

type SpeechRecognitionEventLike = Event & { results: { [index: number]: { [index: number]: { transcript: string } } } }
type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort?: () => void
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: Event & { error?: string }) => void) | null
  onend: (() => void) | null
}

function isUnreachableFallback(content: string) {
  return /ai backend is currently unreachable/i.test(content)
}

const navItems = [
  { label: 'Overview', icon: LayoutDashboard, path: '/' },
  { label: 'AI Chat', icon: Bot, path: '/chat' },
  { label: 'Voice Assistant', icon: Mic2, path: '/voice' },
  { label: 'Tasks', icon: ListTodo, path: '/tasks' },
  { label: 'Documents', icon: FileText, path: '/documents' },
  { label: 'Intelligence', icon: BrainCircuit, path: '/intelligence' },
  { label: 'History', icon: History, path: '/history' },
]

const activities = [
  { title: 'Morning briefing generated', meta: 'Today, 08:42', icon: Sparkles, tone: 'red' },
  { title: 'Quarterly report indexed', meta: 'Yesterday, 17:18', icon: FileText, tone: 'slate' },
  { title: 'Reminder marked complete', meta: 'Yesterday, 15:06', icon: CheckCircle2, tone: 'green' },
]

function App() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showBoot, setShowBoot] = useState(true)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [coreState, setCoreState] = useState<CoreState>('idle')
  const [command, setCommand] = useState('')
  const [messages, setMessages] = useState<ConversationMessage[]>([])
  const [conversationId, setConversationId] = useState<string>(() => crypto.randomUUID())
  const [conversationHistory, setConversationHistory] = useState<ConversationRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [voiceOutput, setVoiceOutput] = useState(true)
  const [languagePreference, setLanguagePreference] = useState<LanguagePreference>(() => (localStorage.getItem('ultron.language') as LanguagePreference | null) ?? 'auto')
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null)
  const speechRef = useRef<SpeechRecognitionLike | null>(null)
  const microphoneStreamRef = useRef<MediaStream | null>(null)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => { getSession().then(setUser).catch(() => setUser(null)).finally(() => setAuthChecking(false)) }, [])
  useEffect(() => {
    if (!user) return
    try {
      const storedMessages = JSON.parse(localStorage.getItem(`ultron.messages.${user.username}`) ?? '[]') as ConversationMessage[]
      const storedHistory = JSON.parse(localStorage.getItem(`ultron.history.${user.username}`) ?? '[]') as ConversationRecord[]
      setMessages(storedMessages.filter((message) => !isUnreachableFallback(message.content)))
      setConversationHistory(storedHistory)
      setConversationId(localStorage.getItem(`ultron.conversationId.${user.username}`) ?? crypto.randomUUID())
    } catch { setMessages([]); setConversationHistory([]) }
  }, [user])

  const pageTitle = location.pathname === '/' ? 'Overview' : navItems.find((item) => item.path === location.pathname)?.label ?? 'Overview'

  useEffect(() => { if (user) localStorage.setItem(`ultron.conversationId.${user.username}`, conversationId) }, [conversationId, user])
  useEffect(() => {
    if (!user) return
    localStorage.setItem(`ultron.messages.${user.username}`, JSON.stringify(messages))
    if (messages.length === 0) return
    const firstUser = messages.find((message) => message.role === 'user')
    setConversationHistory((current) => {
      const record: ConversationRecord = { id: conversationId, title: firstUser?.content.slice(0, 48) ?? 'Untitled conversation', updatedAt: new Date().toISOString(), messages }
      return [record, ...current.filter((item) => item.id !== conversationId)].slice(0, 30)
    })
  }, [messages, conversationId])
  useEffect(() => { localStorage.setItem('ultron.language', languagePreference) }, [languagePreference])
  useEffect(() => { if (user) localStorage.setItem(`ultron.history.${user.username}`, JSON.stringify(conversationHistory)) }, [conversationHistory, user])

  const speak = (text: string, mode: VoiceMode = 'normal', messageId: string) => {
    if (!voiceOutput || !('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    setSpeakingMessageId(null)
    const utterance = new SpeechSynthesisUtterance(text)
    const voices = window.speechSynthesis.getVoices()
    const englishVoice = voices.find((voice) => /en-IN|en-GB|en-US/i.test(voice.lang) && /male|david|daniel|george|guy|mark/i.test(voice.name))
      ?? voices.find((voice) => /en-IN|en-GB|en-US/i.test(voice.lang))
    if (englishVoice) utterance.voice = englishVoice
    const delivery: Record<VoiceMode, { rate: number; pitch: number }> = {
      normal: { rate: 0.94, pitch: 0.78 }, analytical: { rate: 0.9, pitch: 0.74 }, alert: { rate: 1.02, pitch: 0.82 },
      playful: { rate: 0.98, pitch: 0.86 }, serious: { rate: 0.86, pitch: 0.7 }, cinematic: { rate: 0.84, pitch: 0.68 },
    }
    utterance.rate = delivery[mode].rate
    utterance.pitch = delivery[mode].pitch
    const languagePattern = languagePreference === 'hindi' || /\b(hindi|hinglish)\b/i.test(text) || /[\u0900-\u097F]/.test(text)
    if (languagePattern) {
      const hindiVoice = voices.find((voice) => /hi-IN/i.test(voice.lang))
      if (hindiVoice) utterance.voice = hindiVoice
    }
    const languageVoice = languagePreference === 'german' ? /de-DE/i : languagePreference === 'french' ? /fr-FR/i : languagePreference === 'spanish' ? /es-ES/i : languagePreference === 'japanese' ? /ja-JP/i : null
    if (languageVoice) { const selected = voices.find((voice) => languageVoice.test(voice.lang)); if (selected) utterance.voice = selected }
    utterance.onstart = () => { setSpeakingMessageId(messageId); setCoreState('speaking') }
    utterance.onend = () => { setSpeakingMessageId(null); setCoreState('idle') }
    utterance.onerror = () => { setSpeakingMessageId(null); setCoreState('error') }
    window.speechSynthesis.speak(utterance)
  }

  const submitCommand = async (value = command) => {
    const content = value.trim()
    if (!content || isLoading) return
    const userMessage: ConversationMessage = { id: crypto.randomUUID(), role: 'user', content }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setCommand('')
    setIsLoading(true)
    setCoreState('processing')
    try {
      const response = await sendChatMessage(conversationId, nextMessages.map(({ role, content: messageContent }) => ({ role, content: messageContent })), languagePreference)
      if (isUnreachableFallback(response.message)) throw new Error('The AI service returned an unreachable fallback instead of a model response.')
      const assistantId = crypto.randomUUID()
      setMessages((current) => [...current, { id: assistantId, role: 'assistant', content: response.message }])
      if (voiceOutput) speak(response.message, response.voiceMode, assistantId)
      else setCoreState('idle')
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'The AI service could not be reached.'
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: detail, error: true }])
      setCoreState('error')
    } finally { setIsLoading(false) }
  }

  const retryLast = () => {
    const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user')
    if (lastUserMessage) submitCommand(lastUserMessage.content)
  }

  const toggleListening = () => {
    if (coreState === 'listening') { speechRef.current?.stop(); return }
    if (!window.isSecureContext && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      setCoreState('error')
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: 'Microphone requires HTTPS or localhost. Open ULTRON from its secure local address and retry.', error: true }])
      return
    }
    const Recognition = (window as Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
      ?? (window as Window & { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition
    if (!Recognition) { setCoreState('error'); setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: 'Speech recognition is not supported in this browser. Use a current Chrome or Edge browser, or type your message instead.', error: true }]); return }
    const recognition = new Recognition()
    recognition.continuous = false; recognition.interimResults = false; recognition.lang = 'en-US'
    recognition.onresult = (event) => { const transcript = event.results[0][0].transcript.trim(); setCommand(transcript); setCoreState('idle'); microphoneStreamRef.current?.getTracks().forEach((track) => track.stop()); microphoneStreamRef.current = null }
    recognition.onerror = (event) => {
      const errorCode = event.error ?? 'unknown'
      const messagesByCode: Record<string, string> = {
        network: 'The browser speech service is unreachable. This is a Web Speech remote-service error, not an AI backend error. Check network access, try Chrome or Edge on localhost/HTTPS, and retry.',
        'not-allowed': 'Microphone permission was denied. Allow microphone access for this site, then retry.',
        'service-not-allowed': 'This browser has disabled its speech recognition service. Try a current Chrome or Edge browser.',
        'audio-capture': 'No microphone audio stream is available. Check that a microphone is connected and not occupied by another application.',
        'no-speech': 'No speech was detected. Move closer to the microphone and try again.',
        aborted: 'Listening was cancelled. Press the microphone button to retry.',
      }
      setCoreState('error')
      microphoneStreamRef.current?.getTracks().forEach((track) => track.stop()); microphoneStreamRef.current = null
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: messagesByCode[errorCode] ?? `Microphone error (${errorCode}). Check the microphone and browser speech settings, then retry.`, error: true }])
    }
    recognition.onend = () => { microphoneStreamRef.current?.getTracks().forEach((track) => track.stop()); microphoneStreamRef.current = null; setCoreState((current) => current === 'listening' ? 'idle' : current) }
    speechRef.current = recognition
    setCoreState('listening')
    navigator.mediaDevices?.getUserMedia({ audio: true }).then((stream) => {
      microphoneStreamRef.current = stream
      try { recognition.start() } catch { recognition.abort?.(); setCoreState('error'); stream.getTracks().forEach((track) => track.stop()); microphoneStreamRef.current = null }
    }).catch((error: DOMException) => {
      setCoreState('error')
      const detail = error.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow microphone access for this site, then retry.' : error.name === 'NotFoundError' ? 'No microphone was found. Connect a microphone and retry.' : 'The microphone could not be opened. Check browser permissions and connected audio devices.'
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', content: detail, error: true }])
    })
  }

  return <div className="app-shell">
    <AnimatePresence>{showBoot && <BootSequence onComplete={() => setShowBoot(false)} />}</AnimatePresence>
    {(!authChecking && !user) ? <AuthPage onAuthenticated={setUser} /> : <><Sidebar mobileOpen={mobileOpen} onClose={() => setMobileOpen(false)} user={user} onLogout={async () => { await logout(); setUser(null); setMessages([]); setConversationHistory([]); navigate('/') }} /><main className="main-shell">
      <Topbar pageTitle={pageTitle} onMenu={() => setMobileOpen(true)} user={user} onLogout={async () => { await logout(); setUser(null); setMessages([]); setConversationHistory([]); navigate('/') }} />
      <AnimatePresence mode="wait"><Routes location={location}>
        <Route path="/" element={<Dashboard coreState={coreState} setCoreState={setCoreState} command={command} setCommand={setCommand} submitCommand={submitCommand} retryLast={retryLast} toggleListening={toggleListening} messages={messages} isLoading={isLoading} voiceOutput={voiceOutput} setVoiceOutput={setVoiceOutput} speakingMessageId={speakingMessageId} />} />
        <Route path="/chat" element={<ChatPage messages={messages} command={command} setCommand={setCommand} submitCommand={submitCommand} retryLast={retryLast} isLoading={isLoading} voiceOutput={voiceOutput} setVoiceOutput={setVoiceOutput} languagePreference={languagePreference} setLanguagePreference={setLanguagePreference} speakingMessageId={speakingMessageId} />} />
        <Route path="/voice" element={<VoicePage coreState={coreState} toggleListening={toggleListening} voiceOutput={voiceOutput} setVoiceOutput={setVoiceOutput} />} />
        <Route path="/history" element={<HistoryPage records={conversationHistory} activeId={conversationId} onOpen={(record) => { setConversationId(record.id); setMessages(record.messages); navigate('/chat') }} onNew={() => { setConversationId(crypto.randomUUID()); setMessages([]); navigate('/chat') }} onDelete={(id) => setConversationHistory((current) => current.filter((record) => record.id !== id))} />} />
        <Route path="*" element={<ModulePage title={pageTitle} />} />
      </Routes></AnimatePresence>
    </main></>}
  </div>
}

function BootSequence({ onComplete }: { onComplete: () => void }) {
  const [progress, setProgress] = useState(0)
  const [serviceStatus, setServiceStatus] = useState('CHECKING SERVICES')
  const completed = useRef(false)

  useEffect(() => {
    const startedAt = performance.now()
    const health = async () => {
      try {
        const response = await fetch('/api/health', { cache: 'no-store' })
        const body = await response.json() as { status?: string; ai?: { status?: string; providerReachable?: boolean } }
        setServiceStatus(body.status === 'ok' && body.ai?.status === 'ok' && body.ai.providerReachable
          ? 'OPERATIONAL'
          : 'DEGRADED / CHECK SERVICE LINK')
      } catch {
        setServiceStatus('SERVICE LINK UNAVAILABLE')
      }
    }
    void health()
    const timer = window.setInterval(() => {
      const next = Math.min(100, ((performance.now() - startedAt) / 3000) * 100)
      setProgress(next)
      if (next >= 100 && !completed.current) {
        completed.current = true
        window.clearInterval(timer)
        window.setTimeout(onComplete, 280)
      }
    }, 40)
    return () => window.clearInterval(timer)
  }, [onComplete])

  const stage = progress < 20 ? 'SYSTEM OFFLINE' : progress < 40 ? 'INITIALIZING CORE' : progress < 60 ? 'SYSTEMS ACTIVATING' : progress < 80 ? 'ESTABLISHING CONNECTION' : progress < 100 ? 'LOADING INTELLIGENCE' : 'ULTRON ONLINE'
  const operational = serviceStatus === 'OPERATIONAL'
  return <motion.div className="boot-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .22 }} aria-live="polite">
    <div className="boot-ambient" />
    <div className="boot-content">
      <div className="boot-kicker">ULTRON // POWER CORE</div>
      <div className="boot-core" aria-hidden="true"><span className="boot-ring boot-ring-one" /><span className="boot-ring boot-ring-two" /><span className="boot-ring boot-ring-three" /><span className="boot-core-symbol"><i /><i /><i /></span></div>
      <div className="boot-stage">{stage}</div>
      <div className="boot-progress"><span style={{ width: `${progress}%` }} /></div>
      <div className="boot-progress-label"><span>{Math.round(progress).toString().padStart(3, '0')}%</span><span>{serviceStatus}</span></div>
      {progress >= 100 && <div className="boot-footer"><strong>ULTRON ONLINE</strong><span>{operational ? 'ALL SYSTEMS OPERATIONAL' : 'SERVICE LINK DEGRADED'}</span><span>WELCOME BACK, CREATOR.</span></div>}
    </div>
  </motion.div>
}

function AuthPage({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState(''); const [username, setUsername] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [identifier, setIdentifier] = useState(''); const [showPassword, setShowPassword] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState('')
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('')
    if (mode === 'register' && password !== confirm) { setError('Password confirmation does not match.'); return }
    setBusy(true)
    try { onAuthenticated(mode === 'login' ? await login(identifier, password) : await register(name, username, email, password)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Authentication failed.') }
    finally { setBusy(false) }
  }
  return <motion.div className="auth-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><div className="auth-energy"><div className="auth-ring auth-ring-a" /><div className="auth-ring auth-ring-b" /><div className="auth-core"><span /><span /><span /></div></div><div className="auth-panel"><div className="auth-brand"><div className="brand-mark"><span /><span /><span /></div><span>ULTRON // RESTRICTED ACCESS</span></div><div className="eyebrow"><span className="eyebrow-line" /> IDENTITY VERIFICATION</div><h1>{mode === 'login' ? 'ACCESS ULTRON' : 'CREATE YOUR ACCESS ID'}<span className="red-dot">.</span></h1><p>{mode === 'login' ? 'Authenticate to initialize your command session.' : 'Register a new authorized command identity.'}</p><form onSubmit={submit}>{mode === 'register' && <><label>FULL NAME<input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required /></label><label>USERNAME<input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required /></label><label>EMAIL<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label></>}{mode === 'login' && <label>USERNAME OR EMAIL<input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" required /></label>}<label>PASSWORD<div className="password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={10} required /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>{mode === 'register' && <><label>CONFIRM PASSWORD<input type={showPassword ? 'text' : 'password'} value={confirm} onChange={(event) => setConfirm(event.target.value)} minLength={10} required /></label><div className="password-strength"><span style={{ width: `${Math.min(100, password.length * 10)}%` }} /></div></>}{error && <div className="auth-error">{error}</div>}<button className="auth-submit" disabled={busy}>{busy ? <span className="spinner" /> : mode === 'login' ? 'INITIALIZE SESSION' : 'CREATE ACCOUNT'}</button></form><button className="auth-switch" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'Need an access ID? Register' : 'Already authorized? Return to login'}</button></div></motion.div>
}

function Sidebar({ mobileOpen, onClose, user, onLogout }: { mobileOpen: boolean; onClose: () => void; user: AuthUser | null; onLogout: () => void }) {
  return (
    <>
      {mobileOpen && <button className="scrim" aria-label="Close menu" onClick={onClose} />}
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-row">
          <div className="brand-mark"><span /><span /><span /></div>
          <div><div className="brand-name">ULTRON</div><div className="brand-subtitle">INTELLIGENCE SYSTEM</div></div>
          <button className="icon-button mobile-close" onClick={onClose} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="system-pill"><span className="status-dot" /> System online <span className="pill-version">v1.0</span></div>
        <div className="nav-label">Command modules</div>
        <nav className="nav-stack">
          {navItems.map(({ label, icon: Icon, path }) => (
            <NavLink key={label} to={path} end={path === '/'} onClick={onClose} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>{label === 'AI Chat' && <span className="nav-live">3</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="nav-label">System</div>
          <NavLink to="/settings" onClick={onClose} className="nav-item"><Settings size={17} strokeWidth={1.8} /><span>Settings</span></NavLink>
          <div className="profile-card"><div className="avatar">{(user?.displayName ?? CREATOR_PROFILE.displayName).slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{(user?.displayName ?? CREATOR_PROFILE.displayName).toUpperCase()}</strong><span>{CREATOR_PROFILE.role}</span></div><button className="icon-button" onClick={onLogout} aria-label="Log out"><LogOut size={15} /></button></div>
        </div>
      </aside>
    </>
  )
}

function Topbar({ pageTitle, onMenu, user, onLogout }: { pageTitle: string; onMenu: () => void; user: AuthUser | null; onLogout: () => void }) {
  return <header className="topbar">
    <button className="icon-button menu-button" onClick={onMenu} aria-label="Open navigation"><Menu size={20} /></button>
    <div className="breadcrumb"><span>Command centre</span><span className="crumb-slash">/</span><strong>{pageTitle}</strong></div>
    <div className="top-actions">
      <div className="date-stamp"><Clock3 size={15} /> <span>{new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: '2-digit', month: 'short' }).format(new Date())}</span></div>
      <button className="icon-button search-button" aria-label="Search"><Search size={18} /></button>
      <button className="icon-button notification-button" aria-label="Notifications"><Bell size={18} /><i /></button>
      <button className="account-chip" onClick={onLogout} title="Log out"><div className="top-avatar">{(user?.displayName ?? 'T').slice(0, 2).toUpperCase()}</div><span>{user?.displayName ?? CREATOR_PROFILE.displayName}</span><ChevronDown size={14} /></button>
    </div>
  </header>
}

function Dashboard({ coreState, setCoreState, command, setCommand, submitCommand, retryLast, toggleListening, messages, isLoading, voiceOutput, setVoiceOutput, speakingMessageId }: { coreState: CoreState; setCoreState: (state: CoreState) => void; command: string; setCommand: (value: string) => void; submitCommand: (value?: string) => void; retryLast: () => void; toggleListening: () => void; messages: ConversationMessage[]; isLoading: boolean; voiceOutput: boolean; setVoiceOutput: (value: boolean) => void; speakingMessageId: string | null }) {
  return <motion.div className="page-content" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: .28 }}>
    <section className="hero-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> PERSONAL COMMAND CENTRE</div><h1>Good morning, {CREATOR_PROFILE.displayName}<span className="red-dot">.</span></h1><p>Your intelligence layer is ready. What would you like to accomplish?</p></div><div className="heading-actions"><button className="secondary-button"><Activity size={15} /> System diagnostics</button><button className="icon-button"><MoreHorizontal size={18} /></button></div></section>

    <section className="dashboard-grid">
      <div className="core-panel panel">
        <div className="panel-header"><div><span className="section-kicker">CENTRAL INTELLIGENCE</span><h2>How can I assist?</h2></div><div className={`state-badge state-${coreState}`}><span /> {coreState}</div></div>
        <div className="core-stage"><AICore state={coreState} /><div className="core-orbit-label orbit-left">NEURAL CORE <span>01</span></div><div className="core-orbit-label orbit-right">READY <span className="mini-live" /></div></div>
        <div className="command-bar"><Command size={17} className="command-icon" /><input value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && submitCommand()} placeholder="Ask ULTRON anything..." aria-label="Command input" disabled={isLoading} /><button className={`voice-trigger ${coreState === 'listening' ? 'voice-active' : ''}`} onClick={toggleListening} aria-label="Activate voice"><Mic size={17} /></button><button className="submit-trigger" onClick={() => submitCommand()} aria-label="Submit command" disabled={isLoading}>{isLoading ? <span className="spinner" /> : <ArrowUpRight size={18} />}</button></div>
        <div className="suggestions"><span>Try asking</span><button onClick={() => setCommand('Summarize my priorities for today')}>Summarize my priorities</button><button onClick={() => setCommand('What should I focus on next?')}>Focus recommendation</button></div>
        {messages.length > 0 && <ConversationPreview messages={messages} isLoading={isLoading} voiceOutput={voiceOutput} setVoiceOutput={setVoiceOutput} retryLast={retryLast} speakingMessageId={speakingMessageId} />}
      </div>
      <div className="side-stack"><StatusCard /><QuickActions /></div>
    </section>

    <section className="lower-grid"><ActivityPanel /><TasksPanel /></section>
  </motion.div>
}

function ConversationPreview({ messages, isLoading, voiceOutput, setVoiceOutput, retryLast, speakingMessageId }: { messages: ConversationMessage[]; isLoading: boolean; voiceOutput: boolean; setVoiceOutput: (value: boolean) => void; retryLast: () => void; speakingMessageId: string | null }) {
  return <div className="conversation-preview"><div className="conversation-title"><span>LIVE CONVERSATION</span><button onClick={() => setVoiceOutput(!voiceOutput)} title="Toggle voice output">{voiceOutput ? <Volume2 size={14} /> : <Square size={12} />} Voice {voiceOutput ? 'on' : 'off'}</button></div>{messages.slice(-4).map((message) => <motion.div initial={{ opacity: 0, x: message.role === 'user' ? 10 : -10 }} animate={{ opacity: 1, x: 0 }} className={`message-row ${message.role} ${message.error ? 'message-error' : ''} ${message.id === speakingMessageId ? 'speaking-message' : ''}`} key={message.id}><span className="message-role">{message.role === 'user' ? 'YOU' : 'ULTRON'}</span><div className="message-copy"><MessageContent content={message.content} />{message.error && <button className="retry-button" onClick={retryLast}>Retry</button>}</div></motion.div>)}{isLoading && <div className="message-row assistant"><span className="message-role">ULTRON</span><p className="typing-dots"><i /><i /><i /></p></div>}</div>
}

function ChatPage({ messages, command, setCommand, submitCommand, retryLast, isLoading, voiceOutput, setVoiceOutput, languagePreference, setLanguagePreference, speakingMessageId }: { messages: ConversationMessage[]; command: string; setCommand: (value: string) => void; submitCommand: (value?: string) => void; retryLast: () => void; isLoading: boolean; voiceOutput: boolean; setVoiceOutput: (value: boolean) => void; languagePreference: LanguagePreference; setLanguagePreference: (value: LanguagePreference) => void; speakingMessageId: string | null }) {
  return <motion.div className="page-content chat-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><section className="hero-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> CONVERSATION CHANNEL</div><h1>AI Chat<span className="red-dot">.</span></h1><p>Talk to the ULTRON intelligence layer through the connected provider.</p></div><div className="heading-actions"><select className="language-select" value={languagePreference} onChange={(event) => setLanguagePreference(event.target.value as LanguagePreference)} aria-label="Response language"><option value="auto">Auto detect</option><option value="english">English</option><option value="hindi">Hindi</option><option value="hinglish">Hinglish</option><option value="german">German</option><option value="french">French</option><option value="spanish">Spanish</option><option value="japanese">Japanese</option></select><button className="secondary-button" onClick={() => setVoiceOutput(!voiceOutput)}><Volume2 size={15} /> Voice {voiceOutput ? 'enabled' : 'disabled'}</button></div></section><div className="panel chat-panel"><div className="chat-thread">{messages.length === 0 && <div className="empty-chat"><Sparkles size={22} /><strong>ULTRON is ready.</strong><span>Send a message to begin a real conversation.</span></div>}{messages.map((message) => <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .24 }} className={`chat-bubble ${message.role} ${message.error ? 'message-error' : ''} ${message.id === speakingMessageId ? 'speaking-message' : ''}`} key={message.id}><span>{message.role === 'user' ? 'YOU' : 'ULTRON'}</span><div className="message-copy"><MessageContent content={message.content} />{message.error && <button className="retry-button" onClick={retryLast}>Retry</button>}</div></motion.div>)}{isLoading && <div className="chat-bubble assistant"><span>ULTRON</span><div className="message-copy"><p className="typing-dots"><i /><i /><i /></p></div></div>}</div><div className="chat-composer"><input value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && submitCommand()} placeholder="Write a message..." aria-label="Chat message" disabled={isLoading} /><button onClick={() => submitCommand()} disabled={isLoading} aria-label="Send message">{isLoading ? <span className="spinner" /> : <Send size={17} />}</button></div></div></motion.div>
}

function MessageContent({ content }: { content: string }) {
  return <div className="markdown-content"><ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown></div>
}

function HistoryPage({ records, activeId, onOpen, onNew, onDelete }: { records: ConversationRecord[]; activeId: string; onOpen: (record: ConversationRecord) => void; onNew: () => void; onDelete: (id: string) => void }) {
  return <motion.div className="page-content history-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><section className="hero-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> MEMORY ARCHIVE</div><h1>History<span className="red-dot">.</span></h1><p>Saved conversations remain separate from the active command channel.</p></div><button className="secondary-button" onClick={onNew}><Sparkles size={15} /> New conversation</button></section><div className="panel history-panel">{records.length === 0 ? <div className="empty-chat"><History size={22} /><strong>No archived conversations.</strong><span>Your completed conversations will appear here.</span></div> : records.map((record) => <div className={`history-row ${record.id === activeId ? 'history-active' : ''}`} key={record.id}><button className="history-open" onClick={() => onOpen(record)}><span className="history-marker" /><span><strong>{record.title}</strong><small>{new Date(record.updatedAt).toLocaleString()}</small></span></button><button className="history-delete" onClick={() => onDelete(record.id)} aria-label={`Delete ${record.title}`}><X size={15} /></button></div>)}</div></motion.div>
}

function VoicePage({ coreState, toggleListening, voiceOutput, setVoiceOutput }: { coreState: CoreState; toggleListening: () => void; voiceOutput: boolean; setVoiceOutput: (value: boolean) => void }) {
  return <motion.div className="page-content module-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><div className="module-icon"><Mic2 size={21} /></div><div className="eyebrow"><span className="eyebrow-line" /> VOICE INTERFACE</div><h1>Voice Assistant<span className="red-dot">.</span></h1><p>Use your microphone for input and the browser speech adapter for spoken responses.</p><div className="voice-page-actions"><button className="secondary-button" onClick={toggleListening}><Mic size={15} /> {coreState === 'listening' ? 'Stop listening' : 'Start listening'}</button><button className="secondary-button" onClick={() => setVoiceOutput(!voiceOutput)}><Volume2 size={15} /> Voice output {voiceOutput ? 'on' : 'off'}</button></div></motion.div>
}

function AICore({ state }: { state: CoreState }) {
  const bars = Array.from({ length: 24 })
  return <div className={`ai-core core-${state}`} aria-label={`ULTRON ${state}`}>
    <div className="core-glow" /><div className="core-ring ring-outer" /><div className="core-ring ring-mid" /><div className="core-ring ring-inner" />
    <div className="core-arc arc-one" /><div className="core-arc arc-two" /><div className="core-center"><div className="core-symbol"><span /><span /><span /></div><div className="core-state-label">{state === 'idle' ? 'AWAITING INPUT' : state.toUpperCase()}</div></div>
    <div className="audio-bars">{bars.map((_, index) => <i key={index} style={{ '--i': index } as React.CSSProperties} />)}</div>
  </div>
}

function StatusCard() {
  const [health, setHealth] = useState<{ java: boolean; ai: boolean; provider: boolean; providerReachable: boolean } | null>(null)
  useEffect(() => { fetch('/api/health').then((response) => response.json()).then((body) => setHealth({ java: body.status === 'ok', ai: body.ai?.status === 'ok', provider: body.ai?.providerConfigured === true, providerReachable: body.ai?.providerReachable === true })).catch(() => setHealth({ java: false, ai: false, provider: false, providerReachable: false })) }, [])
  const rows = [['Java gateway', health?.java ? 'Connected' : health ? 'Offline' : 'Checking', health?.java ? 'live' : '—'], ['Python service', health?.ai ? 'Ready' : health ? 'Offline' : 'Checking', health?.ai ? 'live' : '—'], ['AI provider', health?.providerReachable ? 'Connected' : health?.provider ? 'Unreachable' : health ? 'Needs key' : 'Checking', health?.providerReachable ? 'live' : '—'], ['Voice interface', 'Browser adapter', 'local']]
  const nominal = health?.java && health?.ai && health?.providerReachable
  return <div className="panel status-panel"><div className="panel-header compact"><div><span className="section-kicker">SYSTEM STATUS</span><h3>{nominal ? 'All systems nominal' : health ? 'Action required' : 'Checking services'}</h3></div><div className="status-check"><CheckCircle2 size={18} /></div></div><div className="status-list">{rows.map(([name, status, value]) => <div className="status-row" key={name}><span className={`status-dot ${status === 'Offline' || status === 'Needs key' || status === 'Unreachable' ? 'status-bad' : ''}`} /><span className="status-name">{name}</span><span className="status-value">{value}</span><span className={`status-ok ${status === 'Offline' || status === 'Needs key' || status === 'Unreachable' ? 'status-text-bad' : ''}`}>{status}</span></div>)}</div><button className="text-link" onClick={() => window.location.reload()}>Refresh diagnostics <ArrowUpRight size={14} /></button></div>
}
function QuickActions() { return <div className="panel quick-panel"><div className="panel-header compact"><div><span className="section-kicker">QUICK ACTIONS</span><h3>Launch a workflow</h3></div><Zap size={17} className="accent-icon" /></div><div className="quick-actions"><button><FileText size={16} /><span>Analyse document</span><ArrowUpRight size={14} /></button><button><ListTodo size={16} /><span>Create a task</span><ArrowUpRight size={14} /></button></div></div> }
function ActivityPanel() { return <div className="panel activity-panel"><div className="panel-header compact"><div><span className="section-kicker">RECENT ACTIVITY</span><h3>System memory</h3></div><button className="text-link">View all <ArrowUpRight size={14} /></button></div><div className="activity-list">{activities.map(({ title, meta, icon: Icon, tone }) => <div className="activity-row" key={title}><div className={`activity-icon ${tone}`}><Icon size={16} /></div><div><strong>{title}</strong><span>{meta}</span></div><MoreHorizontal size={16} className="muted-icon activity-more" /></div>)}</div></div> }
function TasksPanel() { return <div className="panel tasks-panel"><div className="panel-header compact"><div><span className="section-kicker">ACTIVE QUEUE</span><h3>Today's focus</h3></div><span className="task-count">03</span></div><div className="focus-progress"><span style={{ width: '66%' }} /></div><div className="focus-copy"><span>2 of 3 tasks complete</span><strong>66%</strong></div><div className="next-task"><div className="task-check"><CheckCircle2 size={16} /></div><div><strong>Review product roadmap</strong><span>Due today · High priority</span></div><ArrowUpRight size={15} className="muted-icon" /></div></div> }
function ModulePage({ title }: { title: string }) { return <motion.div className="page-content module-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}><div className="module-icon"><Grid2X2 size={21} /></div><div className="eyebrow"><span className="eyebrow-line" /> ULTRON MODULE</div><h1>{title}<span className="red-dot">.</span></h1><p>This workspace is scaffolded and ready for the next integration milestone.</p><button className="secondary-button"><Sparkles size={15} /> Intelligence layer ready</button></motion.div> }

export default App
