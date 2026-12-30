export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type LanguagePreference =
  'auto' | 'english' | 'hindi' | 'hinglish' | 'german' | 'french' | 'spanish' | 'japanese'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export type AuthUser = { username: string; displayName: string; email: string }

async function authRequest(path: string, options?: RequestInit) {
  const response = await fetch(`${API_BASE}${path}`, {
    signal: AbortSignal.timeout(10000),
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
    credentials: 'include',
  })
  const body = await response
    .json()
    .catch(() => ({ detail: 'The server returned an invalid response.' }))
  if (body.authenticated === false) throw new Error('Authentication required.')
  if (!response.ok || body.detail)
    throw new Error(body.detail ?? `Authentication request failed with status ${response.status}.`)
  return body as AuthUser
}

export const getSession = () => authRequest('/auth/session')
export const login = (identifier: string, password: string) =>
  authRequest('/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) })
export const register = (name: string, username: string, email: string, password: string) =>
  authRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ name, username, email, password }),
  })

export const logout = () => authRequest('/auth/logout', { method: 'POST' })
export async function health() {
  try {
    const response = await fetch(API_BASE + '/health', {
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
    })
    const data = await response.json()
    return response.ok &&
      data.status === 'ok' &&
      data.ai?.status === 'ok' &&
      data.ai.providerReachable === true
      ? 'online'
      : 'offline'
  } catch {
    return 'offline'
  }
}

export async function sendChatMessage(
  conversationId: string,
  messages: ChatMessage[],
  language: LanguagePreference,
  account?: string,
  signal?: AbortSignal,
  progress?: (text: string) => void,
) {
  const context: ChatMessage[] = []
  let remaining = account ? (import.meta.env.PROD ? 32000 : 140000) : 12000
  for (const { role, content } of messages.slice(account ? -50 : -11).reverse()) {
    remaining -= content.length
    if (remaining < 0) break
    context.unshift({ role, content })
  }
  if (context[0]?.role === 'assistant') context.shift()
  const response = await fetch(API_BASE + (account ? '/chat' : '/guest/chat'), {
    method: 'POST',
    credentials: 'include',
    signal: AbortSignal.any([AbortSignal.timeout(account ? 55000 : 35000), ...(signal ? [signal] : [])]),
    headers: { 'Content-Type': 'application/json', ...(account ? { 'X-Ultron-Account': account } : {}) },
    body: JSON.stringify({ conversationId, messages: context, language, stream: !!progress }),
  })
  if (
    response.ok &&
    response.body &&
    response.headers.get('content-type')?.startsWith('application/x-ndjson')
  ) {
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = '',
      message = ''
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) throw new Error('Response interrupted. Retry when ready.')
        buffer += chunk.value
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) {
          if (!line.trim()) continue
          const event = JSON.parse(line)
          if (event.detail) throw new Error(event.detail)
          if (event.done && message.trim())
            return { message, voiceMode: String(event.voiceMode || 'normal') }
          if (event.delta) {
            message += event.delta
            progress?.(message)
          }
        }
      }
    } finally {
      void reader.cancel().catch(() => {})
    }
  }
  const body = await response.json().catch(() => null)
  if (
    !response.ok ||
    !body?.message?.trim() ||
    /ai backend is currently unreachable/i.test(body.message)
  )
    throw new Error(
      typeof body?.detail === 'string' ? body.detail : 'No reply received. Check the engine and retry.',
    )
  return body as { message: string; voiceMode: string }
}
