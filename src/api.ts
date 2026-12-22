export type ChatMessage = { role: 'user' | 'assistant'; content: string }
export type LanguagePreference = 'auto' | 'english' | 'hindi' | 'hinglish' | 'german' | 'french' | 'spanish' | 'japanese'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export type AuthUser = { username: string; displayName: string; email: string }

async function authRequest(path: string, options?: RequestInit) {
  const response = await fetch(`${API_BASE}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) }, credentials: 'include' })
  const body = await response.json().catch(() => ({ detail: 'The server returned an invalid response.' }))
  if (!response.ok) throw new Error(body.detail ?? `Authentication request failed with status ${response.status}.`)
  return body as AuthUser
}

export const getSession = () => authRequest('/auth/session')
export const login = (identifier: string, password: string) => authRequest('/auth/login', { method: 'POST', body: JSON.stringify({ identifier, password }) })
export const register = (name: string, username: string, email: string, password: string) => authRequest('/auth/register', { method: 'POST', body: JSON.stringify({ name, username, email, password }) })
export async function logout() { await fetch(`${API_BASE}/auth/logout`, { method: 'POST', credentials: 'include' }) }

export async function sendChatMessage(conversationId: string, messages: ChatMessage[], language: LanguagePreference = 'auto', signal?: AbortSignal) {
  const response = await fetch(`${API_BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversationId, messages, language }),
    signal,
  })

  const body = await response.json().catch(() => ({ detail: 'The server returned an invalid response.' }))
  if (!response.ok) throw new Error(body.detail ?? `Chat request failed with status ${response.status}.`)
  return body as { conversationId: string; message: string; model: string; voiceMode?: 'normal' | 'analytical' | 'alert' | 'playful' | 'serious' | 'cinematic' }
}
