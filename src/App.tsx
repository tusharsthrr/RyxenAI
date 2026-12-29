import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUp,
  Bookmark,
  ChevronDown,
  CodeXml,
  Compass,
  Globe2,
  Lightbulb,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  PanelLeft,
  PenLine,
  Plus,
  RefreshCw,
  Settings2,
  Shield,
  Square,
  Trash2,
  UserRound,
  Volume2,
  X,
} from 'lucide-react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {
  getSession,
  health,
  logout,
  sendChatMessage,
  type AuthUser,
  type ChatMessage,
  type LanguagePreference,
} from './api'
import { Core, Field, Mark } from './Core'
import { AuthPage } from './Auth'
import { languages, useVoice } from './Voice'

type Entry = ChatMessage & { voiceMode?: string; error?: boolean }
type Thread = { id: string; title: string; messages: Entry[]; updatedAt: string }
type Panel = 'login' | 'save' | 'settings' | 'history' | null
const empty = (): Thread => ({
  id: crypto.randomUUID(),
  title: 'Current session',
  messages: [],
  updatedAt: '',
})
const key = (account: AuthUser) => 'ultron.history.' + account.username
const suggestions = [
  [Lightbulb, 'Brainstorm', 'Help me brainstorm ideas for '],
  [CodeXml, 'Code', 'Help me write code that '],
  [PenLine, 'Write', 'Help me draft '],
  [Compass, 'Plan', 'Build a step-by-step plan for '],
] as const
function Modal({ children, close, label }: { children: ReactNode; close: () => void; label: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet">
        <button className="close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  )
}
function Boot({ finish }: { finish: () => void }) {
  const [progress, set] = useState(0)
  useEffect(() => {
    const short = matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    const interval = setInterval(
      () => set(short ? 100 : Math.min(100, Math.floor((performance.now() - start) / 27))),
      30,
    )
    const timer = setTimeout(finish, short ? 60 : 2950)
    return () => {
      clearInterval(interval)
      clearTimeout(timer)
    }
  }, [])
  return (
    <div className="boot">
      <Core state="starting" />
      <strong>ULTRON</strong>
      <div className="meter">
        <i style={{ transform: 'scaleX(' + progress / 100 + ')' }} />
      </div>
      <div className="diagnostic">
        <span>
          {progress < 35 ? 'Initializing core' : progress < 80 ? 'Loading interface' : 'Opening channel'}
        </span>
        {progress}%
      </div>
      <button autoFocus onClick={finish}>
        Skip intro
      </button>
    </div>
  )
}

export default function App() {
  const [boot, setBoot] = useState(true)
  const [panel, open] = useState<Panel>(() =>
    location.pathname === '/history'
      ? 'history'
      : ['/settings', '/voice'].includes(location.pathname)
        ? 'settings'
        : null,
  )
  const [collapsed, collapse] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [history, setHistory] = useState<Thread[]>([])
  const [thread, setThread] = useState(empty)
  const [temporary, temp] = useState(true)
  const [draft, edit] = useState('')
  const [busy, loading] = useState(false)
  const [warning, warn] = useState('')
  const [failure, fail] = useState('')
  const [status, statusTo] = useState<'checking' | 'online' | 'offline'>('checking')
  const [language, choose] = useState<LanguagePreference>(() => {
    const value = localStorage.getItem('ultron.language')
    return value && Object.prototype.hasOwnProperty.call(languages, value)
      ? (value as LanguagePreference)
      : 'auto'
  })
  const [audio, toggle] = useState(false)
  const [light, setLight] = useState(() => localStorage.getItem('ultron.theme') === 'light')
  const [pending, setPending] = useState('')
  const accountRef = useRef<AuthUser | null>(null)
  const loginAttempt = useRef(0)
  function dismiss() {
    loginAttempt.current++
    open(null)
  }
  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    localStorage.setItem('ultron.theme', light ? 'light' : 'dark')
  }, [light])
  const voice = useVoice(language, (text) => edit((old) => (old + ' ' + text).trim()), warn)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const epoch = useRef(0)
  const check = useRef(0)
  const channel = useRef<BroadcastChannel | null>(null)
  const { messages } = thread
  const active = messages.length > 0 || busy || !!failure
  const state = voice.listening
    ? 'listening'
    : busy
      ? 'processing'
      : voice.speaking !== null
        ? 'replying'
        : status === 'online'
          ? 'idle'
          : status
  async function probe() {
    const seq = ++check.current
    const result = await health()
    if (seq === check.current) statusTo(result)
  }
  function reset(next = empty(), unsaved = !user) {
    epoch.current++
    voice.stop()
    setPending('')
    setThread(next)
    temp(unsaved)
    edit('')
    fail('')
    warn('')
    loading(false)
    open(null)
  }
  function forget() {
    accountRef.current = null
    reset(empty(), true)
    setUser(null)
    setHistory([])
    toggle(false)
  }
  function persist(account: AuthUser, records: Thread[]) {
    try {
      localStorage.setItem(key(account), JSON.stringify(records))
      setHistory(records)
      return true
    } catch {
      warn('Browser storage unavailable or full. Changes were not saved.')
      return false
    }
  }
  function save(account: AuthUser, item: Thread, records = history) {
    const entry = { ...item, updatedAt: new Date().toISOString() }
    const saved = persist(account, [entry, ...records.filter((r) => r.id !== item.id)].slice(0, 30))
    temp(!saved)
  }
  function authenticate(account: AuthUser, importChat = false, initial = false) {
    let records: Thread[] = []
    try {
      const raw = JSON.parse(localStorage.getItem(key(account)) || '[]') as Thread[]
      records = raw.map((r) => ({
        ...r,
        messages: r.messages.filter(
          (m) => !m.error && !/ai backend is currently unreachable/i.test(m.content),
        ),
      }))
    } catch {
      warn('Existing local history could not be read.')
    }
    accountRef.current = account
    setHistory(records)
    setUser(account)
    if (!initial) {
      open(null)
      channel.current?.postMessage('changed')
    }
    if (importChat) save(account, thread, records)
    else if (!messages.length && !busy && !failure) temp(false)
  }
  useEffect(() => {
    let alive = true
    const bc = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('ultron-auth')
    channel.current = bc
    if (bc)
      bc.onmessage = () => {
        alive = false
        if (accountRef.current) forget()
      }
    getSession()
      .then((account) => {
        if (alive && epoch.current === 0) authenticate(account, false, true)
      })
      .catch(() => {})
    const resize = () => {
      document.documentElement.style.setProperty(
        '--vh',
        (window.visualViewport?.height ?? innerHeight) + 'px',
      )
    }
    resize()
    visualViewport?.addEventListener('resize', resize)
    const visible = () => {
      document.documentElement.classList.toggle('hidden', document.hidden)
      if (!document.hidden) void probe()
    }
    visible()
    const timer = setInterval(() => {
      if (!document.hidden) void probe()
    }, 45000)
    document.addEventListener('visibilitychange', visible)
    return () => {
      alive = false
      bc?.close()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
      visualViewport?.removeEventListener('resize', resize)
    }
  }, [])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [thread, busy, failure, boot])
  useEffect(() => {
    if (!user) return
    let live = true
    const verify = () =>
      getSession()
        .then((a) => {
          if (live && a.username !== user.username) forget()
        })
        .catch(() => {
          if (live) forget()
        })
    window.addEventListener('focus', verify)
    return () => {
      live = false
      window.removeEventListener('focus', verify)
    }
  }, [user])
  function fresh() {
    if (temporary && (messages.length || draft) && !confirm('Discard this temporary chat?')) return
    reset()
  }
  function requestSave() {
    if (user) {
      save(user, thread)
      open(null)
    } else open('save')
  }
  async function leave() {
    try {
      await logout()
      forget()
      channel.current?.postMessage('changed')
    } catch {
      warn('Sign out failed. Reconnect and retry.')
    }
  }
  async function send() {
    const content = draft.trim()
    if (!content || busy) return
    setPending(content)
    const ticket = ++epoch.current
    voice.stop()
    loading(true)
    fail('')
    warn('')
    edit('')
    const next: Entry[] = [...messages, { role: 'user', content }]
    try {
      const reply = await sendChatMessage(thread.id, next, language, user?.username)
      if (ticket !== epoch.current) return
      const updated = {
        ...thread,
        title: next[0].content.slice(0, 48),
        messages: [
          ...next,
          { role: 'assistant' as const, content: reply.message, voiceMode: reply.voiceMode },
        ],
      }
      setThread(updated)
      if (user && !temporary) save(user, updated)
      if (audio) voice.read(reply.message, next.length, reply.voiceMode)
      if (status !== 'online') void probe()
    } catch (e) {
      if (ticket !== epoch.current) return
      edit(content)
      if (e instanceof Error && e.message === 'Authentication required.') {
        forget()
        warn('Session ended. Sign in again.')
        return
      }
      fail(
        e instanceof Error && e.name === 'Error'
          ? e.message
          : 'Connection lost or timed out. Retry when ready.',
      )
      void probe()
    } finally {
      if (ticket === epoch.current) loading(false)
    }
  }
  const attempt = loginAttempt.current
  const rail = (
    <>
      <div className="brand">
        <Mark />
        ULTRON
      </div>
      <button className="new" disabled={busy} onClick={fresh}>
        <Plus /> New chat
      </button>
      <h3>Sessions</h3>
      <div className="list">
        {(temporary || !history.some((t) => t.id === thread.id)) && (
          <div className="session selected">
            <MessageSquare />
            <span>{thread.title}</span>
          </div>
        )}
        {history.map((item) => (
          <div key={item.id} className={'session ' + (item.id === thread.id ? 'selected' : '')}>
            <button
              disabled={busy}
              onClick={() => {
                if (!temporary || !messages.length || confirm('Discard this temporary chat?'))
                  reset(item, false)
              }}
            >
              <MessageSquare />
              <span>{item.title}</span>
            </button>
            <button
              disabled={busy}
              aria-label={'Delete ' + item.title}
              onClick={() => {
                if (
                  user &&
                  confirm('Delete this saved chat?') &&
                  persist(
                    user,
                    history.filter((t) => t.id !== item.id),
                  ) &&
                  item.id === thread.id
                )
                  reset()
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
      </div>
      <div className="privacy">
        <strong>
          <Shield />
          {temporary ? 'Temporary chat' : 'Local history'}
        </strong>
        <p>
          {temporary ? 'This chat isn’t saved to an account.' : 'Saved in this browser only. No device sync.'}
        </p>
        {temporary && (
          <button className="save" onClick={requestSave} disabled={!messages.length || busy}>
            <Bookmark />
            Save this chat
          </button>
        )}
      </div>
      <button onClick={() => open('settings')}>
        <Settings2 />
        System settings
      </button>
      {user && (
        <button onClick={leave}>
          <LogOut />
          Sign out
        </button>
      )}
    </>
  )
  if (boot) return <Boot finish={() => setBoot(false)} />
  return (
    <div className={'shell ' + (collapsed ? 'collapsed ' : '') + state}>
      <aside>{rail}</aside>
      <main>
        <header>
          <button className="desktop" aria-label="Toggle sessions" onClick={() => collapse(!collapsed)}>
            <PanelLeft />
          </button>
          <button className="mobile" aria-label="Sessions" onClick={() => open('history')}>
            <Menu />
          </button>
          <strong className="mobile">ULTRON</strong>
          <span className="heading">Command Center</span>
          <button
            className={'status ' + status}
            aria-label={'System status: ' + status}
            onClick={() => open('settings')}
          >
            {active ? <Core state={state} /> : <i />}
            {state === 'idle' ? status : state}
          </button>
          <button
            className="identity"
            disabled={busy && !user}
            onClick={() => open(user ? 'settings' : 'login')}
          >
            <UserRound />
            {user?.displayName || 'Sign in'}
          </button>
        </header>
        {!active ? (
          <section className="welcome">
            <div className="art">
              <Field />
              <Core state={state} />
            </div>
            <h1>
              {voice.listening
                ? 'Listening…'
                : status === 'online'
                  ? 'I’m online.'
                  : status === 'checking'
                    ? 'Checking connection…'
                    : 'Engine offline.'}
            </h1>
            <p>
              {voice.listening
                ? 'Speak your command.'
                : status === 'online'
                  ? 'Give me something worth solving.'
                  : status === 'checking'
                    ? 'Waiting for the engine.'
                    : 'Check the engine and model provider.'}
            </p>
            {status === 'offline' && (
              <button onClick={probe}>
                <RefreshCw />
                Check again
              </button>
            )}
            <div className="suggestions">
              {suggestions.map(([Icon, label, text]) => (
                <button
                  key={label}
                  onClick={() => {
                    edit(text)
                    input.current?.focus()
                  }}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          </section>
        ) : (
          <div ref={log} className="log" role="log">
            <div className="wrap">
              {messages.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="bubble">
                    {m.content}
                  </div>
                ) : (
                  <article key={i}>
                    <strong>
                      <Mark />
                      ULTRON
                    </strong>
                    <Markdown remarkPlugins={[gfm]} components={{ img: ({ alt }) => <span>{alt}</span> }}>
                      {m.content}
                    </Markdown>
                    <button
                      aria-label={voice.speaking === i ? 'Stop reading' : 'Read aloud'}
                      onClick={() => voice.read(m.content, i, m.voiceMode)}
                    >
                      {voice.speaking === i ? <Square /> : <Volume2 />}
                    </button>
                  </article>
                ),
              )}
              {busy && (
                <>
                  <div className="bubble">{pending}</div>
                  <div className="thinking">
                    <Core state={state} />
                    Processing…
                  </div>
                </>
              )}
              {failure && <div role="alert">{failure}</div>}
            </div>
          </div>
        )}
        <div className="dock wrap">
          {warning && (
            <div role="alert">
              {warning}
              <button aria-label="Dismiss" onClick={() => warn('')}>
                <X />
              </button>
            </div>
          )}
          <form
            className="composer"
            onSubmit={(e) => {
              e.preventDefault()
              void send()
            }}
          >
            <textarea
              ref={input}
              rows={1}
              maxLength={user ? 12000 : 4000}
              aria-label="Message ULTRON"
              placeholder="Message ULTRON…"
              value={draft}
              readOnly={busy}
              onChange={(e) => edit(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
            />
            <div className="tools">
              <label>
                <Globe2 />
                {languages[language]}
                <ChevronDown />
                <select
                  aria-label="Language"
                  value={language}
                  onChange={(e) => {
                    choose(e.target.value as LanguagePreference)
                    localStorage.setItem('ultron.language', e.target.value)
                  }}
                >
                  {Object.entries(languages).map(([k, v]) => (
                    <option value={k} key={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={busy}
                aria-label={voice.listening ? 'Stop listening' : 'Dictate'}
                aria-pressed={voice.listening}
                onClick={voice.dictate}
              >
                <Mic />
              </button>
              <button className="send" aria-label="Send" disabled={busy || !draft.trim()}>
                <ArrowUp />
              </button>
            </div>
          </form>
          <footer>
            {temporary ? (
              <>
                {messages.length > 0 && (
                  <>
                    <button onClick={requestSave} disabled={busy}>
                      Save this chat
                    </button>{' '}
                    ·{' '}
                    <button disabled={busy} onClick={fresh}>
                      Clear chat
                    </button>
                  </>
                )}
                {!messages.length && 'Temporary chat · Not saved to an account'}
              </>
            ) : (
              'History stays in this browser'
            )}
          </footer>
        </div>
      </main>
      {panel && (
        <Modal key={panel} label={panel} close={dismiss}>
          {panel === 'history' ? (
            rail
          ) : panel === 'settings' ? (
            <div className="settings">
              <h2>System settings</h2>
              <div className="thinking">
                <Core state={state} />
                Engine {status}
                <button aria-label="Refresh status" onClick={probe}>
                  <RefreshCw />
                </button>
              </div>
              <label>
                <input type="checkbox" checked={light} onChange={(e) => setLight(e.target.checked)} />
                Light theme
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={audio}
                  onChange={(e) => {
                    voice.stop()
                    toggle(e.target.checked)
                  }}
                />
                Read new replies aloud
              </label>
              <p>Uses browser voices. Dictation starts only when you press the microphone.</p>
              <a href="mailto:buildwithtushaar@gmail.com">Contact developer</a>
              {user && (
                <button onClick={leave}>
                  <LogOut />
                  Sign out
                </button>
              )}
            </div>
          ) : (
            <AuthPage
              save={panel === 'save'}
              onAuthenticated={(account) => {
                if (loginAttempt.current !== attempt) return
                epoch.current++
                authenticate(account, panel === 'save')
              }}
            />
          )}
        </Modal>
      )}
    </div>
  )
}
