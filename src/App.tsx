import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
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
import { Workspace } from './Workspace'
import {
  BookOpen,
  Workflow,
  Brain,
  Copy,
  Pin,
  Pencil,
  Paperclip,
  Search,
  Sun,
  Moon,
  Download,
} from 'lucide-react'
import {
  getSession,
  health,
  logout,
  sendChatMessage,
  type AuthUser,
  type ChatMessage,
  type LanguagePreference,
} from './api'
import { Core, Mark } from './Core'
import { AuthPage } from './Auth'
import { languages, useVoice } from './Voice'

const ResponseText = lazy(() => import('./ResponseText'))

type Entry = ChatMessage & { voiceMode?: string; error?: boolean }
type Thread = {
  pinned?: boolean
  renamed?: boolean
  id: string
  title: string
  messages: Entry[]
  updatedAt: string
}
type Panel = 'login' | 'save' | 'settings' | 'history' | 'agent' | 'research' | 'memory' | null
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
export default function App() {
  const [boot, setBoot] = useState(true)
  const [memory, remember] = useState('')
  const [filter, filterMemory] = useState('')
  const [query, search] = useState('')
  const request = useRef<AbortController | null>(null)
  const upload = useRef<HTMLInputElement>(null)

  function cancel() {
    request.current?.abort()
    epoch.current++
    edit(pending)
    setPending('')
    loading(false)
  }
  async function attach(file?: File) {
    if (!file) return
    if (file.size > 48000 || !/\.(txt|md|csv|json|py|tsx?|jsx?|css|html|java|sql|log)$/i.test(file.name))
      return warn('Choose a small text, code or CSV file.')
    const current = epoch.current
    try {
      const text = await file.text()
      if (current !== epoch.current) return
      const addition = '\n\n' + file.name + '\n' + text
      if (text.includes('\0') || addition.length + (input.current?.value.length ?? 0) > limit)
        return warn('File must be plain text and fit within ' + limit + ' characters.')
      edit((old) => old + addition)
      input.current?.focus()
    } catch {
      warn('Could not read the file.')
    }
  }
  function change(item: Thread, patch: Partial<Thread>) {
    if (
      user &&
      persist(
        user,
        history.map((t) => (t.id === item.id ? { ...t, ...patch } : t)),
      ) &&
      thread.id === item.id
    )
      setThread({ ...thread, ...patch })
  }
  const [panel, open] = useState<Panel>(() =>
    location.pathname === '/history'
      ? 'history'
      : ['/settings', '/voice'].includes(location.pathname)
        ? 'settings'
        : null,
  )
  const [collapsed, collapse] = useState(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const limit = user ? 12000 : 4000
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
  const [partial, stream] = useState('')
  const [pending, setPending] = useState('')
  const accountRef = useRef<AuthUser | null>(null)
  const loginAttempt = useRef(0)
  function dismiss() {
    loginAttempt.current++
    if (panel === 'memory' && user) remember(localStorage.getItem('ryxen.memory.' + user.username) || '')
    open(null)
  }
  useEffect(() => {
    document.documentElement.classList.toggle('light', light)
    localStorage.setItem('ultron.theme', light ? 'light' : 'dark')
  }, [light])
  const voice = useVoice(language, (text) => edit((old) => (old + ' ' + text).trim()), warn)
  const input = useRef<HTMLTextAreaElement>(null)
  const follow = useRef(true)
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
    request.current?.abort()
    search('')
    epoch.current++
    voice.stop()
    setPending('')
    follow.current = true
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
    remember('')
    filterMemory('')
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
    remember(localStorage.getItem('ryxen.memory.' + account.username) || '')
    if (!initial) {
      open(null)
      channel.current?.postMessage('changed')
    }
    if (importChat) save(account, thread, records)
    else if (!messages.length && !busy && !failure) temp(false)
  }
  useEffect(() => {
    let alive = true
    let mounted = true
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
      .finally(() => {
        if (mounted) setBoot(false)
      })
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
      mounted = false
      alive = false
      bc?.close()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visible)
      visualViewport?.removeEventListener('resize', resize)
    }
  }, [])
  useEffect(() => {
    const el = log.current
    if (!el) return
    const scroll = () => {
      if (follow.current) el.scrollTop = el.scrollHeight
    }
    scroll()
    const observer = new ResizeObserver(scroll)
    observer.observe(el.firstElementChild!)
    return () => observer.disconnect()
  }, [active, boot, thread.id])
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
  async function send(value = draft, base = messages) {
    const content = value.trim()
    if (content.length > limit) return warn('Shorten your message to ' + limit + ' characters.')
    if (!content || busy) return
    follow.current = true
    stream('')
    setPending(content)
    const ticket = ++epoch.current
    voice.stop()
    loading(true)
    fail('')
    warn('')
    edit('')
    const next: Entry[] = [...base, { role: 'user', content }]
    try {
      request.current = new AbortController()
      const reply = await sendChatMessage(
        thread.id,
        next,
        language,
        user?.username,
        request.current.signal,
        (text) => {
          if (epoch.current === ticket) stream(text)
        },
      )
      if (ticket !== epoch.current) return
      const updated = {
        ...thread,
        title: thread.renamed ? thread.title : next[0].content.slice(0, 48),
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
        RyxenAI
      </div>
      <button className="new" disabled={busy} onClick={fresh}>
        <Plus /> New chat
      </button>
      <button onClick={() => open('research')}>
        <BookOpen />
        Source research
      </button>
      <button onClick={() => open('agent')}>
        <Workflow />
        Writing agent
      </button>
      {user && (
        <button onClick={() => open('memory')}>
          <Brain />
          Memory
        </button>
      )}
      <label className="search">
        <Search />
        <input
          type="search"
          aria-label="Search chats"
          value={query}
          placeholder="Search chats"
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <h3>Conversations</h3>
      <div className="list">
        {!query && (temporary || !history.some((t) => t.id === thread.id)) && (
          <div className="session selected">
            <MessageSquare />
            <span>{thread.title}</span>
          </div>
        )}
        {history
          .filter((item) =>
            [item.title, ...item.messages.map((m) => m.content)].some((t) =>
              t.toLowerCase().includes(query.toLowerCase()),
            ),
          )
          .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
          .map((item) => (
            <div key={item.id} className={'session ' + (item.id === thread.id ? 'selected' : '')}>
              <button
                disabled={busy}
                onClick={() => {
                  if (!temporary || !messages.length || confirm('Discard this temporary chat?'))
                    reset(item, false)
                }}
              >
                {item.pinned ? <Pin /> : <MessageSquare />}
                <span>{item.title}</span>
              </button>
              <button
                disabled={busy}
                aria-label={(item.pinned ? 'Unpin ' : 'Pin ') + item.title}
                onClick={() => change(item, { pinned: !item.pinned })}
              >
                <Pin />
              </button>
              <button
                disabled={busy}
                aria-label={'Rename ' + item.title}
                onClick={() => {
                  const title = prompt('Rename conversation', item.title)?.trim()
                  if (title) change(item, { title: title.slice(0, 100), renamed: true })
                }}
              >
                <Pencil />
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
          {temporary
            ? 'This chat isn’t saved to an account.'
            : 'Saved in this browser only. No device sync.'}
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
        Settings
      </button>
      {user && (
        <button onClick={leave}>
          <LogOut />
          Sign out
        </button>
      )}
    </>
  )
  if (boot)
    return (
      <div className="boot" role="status">
        <Mark />
        <strong>RyxenAI</strong>
        <span>Opening workspace…</span>
        <button onClick={() => setBoot(false)}>Continue</button>
      </div>
    )
  return (
    <div className={'shell ' + (collapsed ? 'collapsed ' : '') + state}>
      <aside>{rail}</aside>
      <main>
        <header>
          <button
            className="desktop"
            aria-expanded={!collapsed}
            aria-label="Toggle sessions"
            onClick={() => collapse(!collapsed)}
          >
            <PanelLeft />
          </button>
          <button
            className="mobile"
            aria-expanded={panel === 'history'}
            aria-label="Sessions"
            onClick={() => open('history')}
          >
            <Menu />
          </button>
          <strong className="mobile">RyxenAI</strong>
          <span className="heading">RyxenAI</span>
          <button aria-label="Toggle theme" onClick={() => setLight(!light)}>
            {light ? <Moon /> : <Sun />}
          </button>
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
          <section className="welcome wrap">
            <Core state={state} />
            <p>
              {voice.listening
                ? 'Voice input'
                : user
                  ? 'Welcome back, ' + user.displayName.split(' ')[0]
                  : new Date().getHours() < 12
                    ? 'Good morning'
                    : new Date().getHours() < 18
                      ? 'Good afternoon'
                      : 'Good evening'}
            </p>
            <h1>{voice.listening ? 'Listening…' : 'What are we building today?'}</h1>
            {status === 'offline' && (
              <button onClick={probe}>
                <RefreshCw />
                Engine offline · Retry
              </button>
            )}
          </section>
        ) : (
          <div
            ref={log}
            className="log"
            role="log"
            onScroll={(e) => {
              const el = e.currentTarget
              follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 60
            }}
          >
            <div className="wrap">
              {messages.map((m, i) =>
                m.role === 'user' ? (
                  <div key={i} className="bubble">
                    <span>{m.content}</span>
                    <button
                      aria-label="Edit as new branch"
                      disabled={busy}
                      onClick={() => {
                        if (
                          (draft || temporary) &&
                          !confirm('Replace this draft and any temporary chat with a new branch?')
                        )
                          return
                        reset({ ...empty(), messages: messages.slice(0, i) })
                        edit(m.content)
                        input.current?.focus()
                      }}
                    >
                      <Pencil />
                    </button>
                  </div>
                ) : (
                  <article key={i}>
                    <strong>
                      <Mark />
                      RyxenAI
                    </strong>
                    <Suspense fallback={<p>Loading response…</p>}>
                      <ResponseText text={m.content} />
                    </Suspense>
                    <button
                      aria-label="Copy response"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(m.content)
                          .then(() => warn('Response copied.'))
                          .catch(() => warn('Clipboard unavailable.'))
                      }
                    >
                      <Copy />
                    </button>
                    <button
                      aria-label="Export Markdown"
                      onClick={() => {
                        const link = document.createElement('a')
                        link.href = URL.createObjectURL(new Blob([m.content], { type: 'text/markdown' }))
                        link.download = 'RyxenAI.md'
                        link.click()
                        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
                      }}
                    >
                      <Download />
                    </button>
                    {i === messages.length - 1 && i > 0 && (
                      <button
                        disabled={busy}
                        aria-label="Regenerate"
                        onClick={() => send(messages[i - 1].content, messages.slice(0, i - 1))}
                      >
                        <RefreshCw />
                      </button>
                    )}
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
                  {partial ? (
                    <article>
                      <Suspense fallback="Receiving response…">
                        <ResponseText text={partial} />
                      </Suspense>
                    </article>
                  ) : (
                    <div className="thinking">
                      <Core state={state} />
                      Thinking…
                    </div>
                  )}
                </>
              )}
              {failure && (
                <div role="alert">
                  {failure}
                  <button onClick={() => send()}>Retry</button>
                </div>
              )}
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
              aria-label="Message RyxenAI"
              placeholder="Message RyxenAI…"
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
              <input
                type="file"
                hidden
                ref={upload}
                onChange={(e) => {
                  void attach(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                aria-label="Insert text file"
                title="Insert text or code into draft"
                disabled={busy}
                onClick={() => upload.current?.click()}
              >
                <Paperclip />
              </button>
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
              {busy ? (
                <button type="button" className="send" aria-label="Stop generation" onClick={cancel}>
                  <Square />
                </button>
              ) : (
                <button className="send" aria-label="Send" disabled={!draft.trim()}>
                  <ArrowUp />
                </button>
              )}
            </div>
          </form>
          {!active && (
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
          )}
          {temporary && !!messages.length && (
            <div className="actions">
              <button disabled={busy} onClick={requestSave}>
                Save this chat
              </button>
              <button disabled={busy} onClick={fresh}>
                Clear chat
              </button>
            </div>
          )}
        </div>
        <footer>© 2026 RyxenAI. Built by Tushar Kumar Suthar.</footer>
      </main>
      {panel && (
        <Modal key={panel} label={panel} close={dismiss}>
          {panel === 'history' ? (
            rail
          ) : panel === 'research' || panel === 'agent' ? (
            <Workspace key={user?.username} mode={panel} account={user?.username} language={language} />
          ) : panel === 'memory' && user ? (
            <div className="workspace">
              <h2>Memory</h2>
              <p>
                One note per line. Stored in this browser only. Insert a note into your draft to share it
                with the model.
              </p>
              <label>
                Notes
                <textarea
                  maxLength={3000}
                  rows={6}
                  value={memory}
                  onChange={(e) => remember(e.target.value)}
                />
              </label>
              <button
                className="auth-submit"
                onClick={() => {
                  try {
                    localStorage.setItem('ryxen.memory.' + user.username, memory)
                    dismiss()
                  } catch {
                    warn('Storage unavailable.')
                    dismiss()
                  }
                }}
              >
                Save notes
              </button>
              <input
                type="search"
                aria-label="Search notes"
                placeholder="Search notes"
                value={filter}
                onChange={(e) => filterMemory(e.target.value)}
              />
              {memory
                .split('\n')
                .filter((note) => note.trim() && note.toLowerCase().includes(filter.toLowerCase()))
                .map((note, i) => (
                  <button
                    disabled={busy || draft.length + note.length + 1 > limit}
                    key={i}
                    onClick={() => {
                      edit(draft + note + '\n')
                      dismiss()
                    }}
                  >
                    <Plus />
                    {note}
                  </button>
                ))}
            </div>
          ) : panel === 'settings' ? (
            <div className="settings">
              <h2>Settings</h2>
              {user && (
                <p>
                  {user.displayName} · {user.email}
                </p>
              )}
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
              {!!voice.voices.length && (
                <label className="voice-choice">
                  Playback voice
                  <select
                    value={voice.selected}
                    onChange={(e) => {
                      voice.stop()
                      voice.select(e.target.value)
                      localStorage.setItem('ryxen.voice', e.target.value)
                    }}
                  >
                    <option value="">Automatic</option>
                    {voice.voices.map((v, i) => (
                      <option key={i} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))}
                  </select>
                </label>
              )}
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
