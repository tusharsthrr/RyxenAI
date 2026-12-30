import profile from '../../ai-engine/identity.json' with { type: 'json' }
import { getDatabase } from '@netlify/database'
import type { Config, Context } from '@netlify/functions'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import OpenAI from 'openai'

export const config: Config = {
  path: '/api/*',
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 60 },
}
const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const hash = (text: string) => createHash('sha256').update(text).digest('hex')
const cookie = '__Host-ultron'
const languages = ['auto', 'english', 'hindi', 'hinglish', 'german', 'french', 'spanish', 'japanese']
const prompt = [...profile.identity, '', 'Public creator profile:', ...profile.creator].join('\n')
const blocked = [
  ...profile.internalMarkers,
  ...profile.identity.map((line) => line.slice(0, 48).toLowerCase()),
]
function internalOutput(text: string) {
  const opening = text.slice(0, 96).toLowerCase()
  return blocked.some((marker) => opening.includes(marker))
}
function json(data: unknown, status = 200, token?: string) {
  const headers = new Headers({ 'Cache-Control': 'private, no-store' })
  if (token !== undefined)
    headers.set(
      'Set-Cookie',
      cookie +
        '=' +
        token +
        '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' +
        (token ? 86400 : 0),
    )
  return Response.json(data, { status, headers })
}
const error = (status: number, detail: string) => json({ detail }, status)
const string = (value: unknown) => (typeof value === 'string' ? value : '')
const model = () => process.env.ULTRON_MODEL || 'gpt-4o-mini'
const client = () => new OpenAI({ maxRetries: 0 })
type Account = { username: string; email: string; displayName: string }
function voiceMode(text: string) {
  if (/urgent|emergency|warning|critical/i.test(text)) return 'alert'
  if (/joke|funny|sarcasm/i.test(text)) return 'playful'
  if (/who are you|introduce yourself|purpose/i.test(text)) return 'cinematic'
  if (/explain|analy[sz]e|compare|why|technical/i.test(text)) return 'analytical'
  if (/serious|privacy|security|risk|error/i.test(text)) return 'serious'
  return 'normal'
}
async function handle(req: Request, context: Context) {
  const { pathname, origin } = new URL(req.url)
  const { sql } = getDatabase()
  const digest = hash(context.cookies.get(cookie) || '')
  const account = async () =>
    (
      await sql<Account>`SELECT a.username,email,display_name AS "displayName" FROM accounts a JOIN sessions s USING(username) WHERE s.digest=${digest} AND s.expires_at>now()`
    )[0]

  if (pathname === '/api/health' && req.method === 'GET') {
    // Claim a single short inference check across concurrent visitors and function instances.
    const [claim] =
      await sql`UPDATE engine_status SET next_probe=now()+interval '30 seconds' WHERE next_probe<=now() RETURNING id`
    if (claim) {
      let ready = false
      try {
        const result = await client().chat.completions.create(
          { model: model(), messages: [{ role: 'user', content: 'Say OK' }], max_completion_tokens: 5 },
          { timeout: 3800 },
        )
        ready = !!result.choices[0]?.message.content?.trim()
      } catch (e) {
        console.warn('Health probe failed', e instanceof OpenAI.APIError ? e.status : 'unavailable')
      }
      await sql`UPDATE engine_status SET ready=${ready},next_probe=now()+CASE WHEN ${ready} THEN interval '5 minutes' ELSE interval '45 seconds' END`
    }
    const [state] = await sql<{ ready: boolean }>`SELECT ready FROM engine_status`
    return json({ status: 'ok', ai: { status: 'ok', providerReachable: state.ready, model: model() } })
  }
  if (pathname === '/api/auth/session' && req.method === 'GET') {
    const user = await account()
    return json(user ?? { authenticated: false })
  }
  if (req.method !== 'POST') return error(405, 'POST required.')
  if (
    (req.headers.has('origin') && req.headers.get('origin') !== origin) ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return error(403, 'Use the RyxenAI app to submit requests.')
  if (pathname === '/api/auth/logout') {
    await sql`DELETE FROM sessions WHERE digest=${digest} OR expires_at<=now()`
    return json({ ok: true }, 200, '')
  }
  const guest = pathname === '/api/guest/chat'
  const auth = pathname === '/api/auth/register' || pathname === '/api/auth/login'
  if (!guest && !auth && pathname !== '/api/chat') return error(404, 'Unknown endpoint.')
  if (!guest && !auth) {
    const user = await account()
    if (!user || user.username !== req.headers.get('X-Ultron-Account'))
      return error(401, 'Authentication required.')
  }
  const bytes = await req.arrayBuffer()
  if (bytes.byteLength > (auth ? 4096 : guest ? 49152 : 700000)) return error(413, 'Request too large.')
  const body = await new Response(bytes).json().catch(() => null)
  if (!body || typeof body !== 'object') return error(400, 'Invalid request.')
  const peer = hash(context.ip)
  async function reserve(bucket: string, seconds: number, limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 1) return false
    const windowId = Math.floor(Date.now() / 1000 / seconds)
    const rows = await sql`INSERT INTO allowance(bucket,window_id,used) VALUES(${bucket},${windowId},1)
    ON CONFLICT(bucket) DO UPDATE SET window_id=excluded.window_id,used=CASE WHEN allowance.window_id=excluded.window_id THEN allowance.used+1 ELSE 1 END
    WHERE allowance.window_id<>excluded.window_id OR allowance.used<${limit} RETURNING used`
    return rows.length > 0
  }
  if (auth) {
    if (!(await reserve('auth:' + peer, 60, 8))) return error(429, 'Too many attempts. Wait a minute.')
    const password = string(body.password)
    if (password.length < 10 || password.length > 256)
      return error(400, 'Use a password of 10 to 256 characters.')
    let user: Account
    if (pathname.endsWith('/register')) {
      const username = string(body.username).trim().toLowerCase()
      const email = string(body.email).trim().toLowerCase()
      const displayName = string(body.name).trim()
      if (
        !/^[a-z0-9_.-]{3,48}$/.test(username) ||
        !/^\S+@[^@\s]+\.[^@\s]+$/.test(email) ||
        email.length > 254 ||
        displayName.length < 2 ||
        displayName.length > 80
      )
        return error(400, 'Enter a valid name, username and email.')
      if (!(await reserve('signup:' + peer, 86400, 5))) return error(429, 'Registration limit reached.')
      const salt = random()
      const key = (await derive(password, salt, 64)) as Buffer
      const rows =
        await sql`INSERT INTO accounts VALUES(${username},${email},${displayName},${salt},${key.toString('hex')}) ON CONFLICT DO NOTHING RETURNING username`
      if (!rows.length) return error(409, 'Username or email already registered.')
      user = { username, email, displayName }
    } else {
      const id = string(body.identifier).trim().toLowerCase()
      const [row] = await sql<
        Account & { salt: string; password_hash: string }
      >`SELECT username,email,display_name AS "displayName",salt,password_hash FROM accounts WHERE username=${id} OR email=${id}`
      const key = (await derive(password, row?.salt ?? random(), 64)) as Buffer
      if (!row || !timingSafeEqual(key, Buffer.from(row.password_hash, 'hex')))
        return error(401, 'Invalid access credentials.')
      user = { username: row.username, email: row.email, displayName: row.displayName }
    }
    const token = random()
    await sql`DELETE FROM sessions WHERE digest=${digest} OR expires_at<=now()`
    await sql`INSERT INTO sessions VALUES(${hash(token)},${user.username},now()+interval '1 day')`
    return json(user, 200, token)
  }
  const { messages, conversationId, language = 'auto' } = body
  if (
    !languages.includes(language) ||
    typeof conversationId !== 'string' ||
    !conversationId ||
    conversationId.length > 120 ||
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > (guest ? 11 : 50)
  )
    return error(400, 'Invalid chat request.')
  let size = 0
  const turns: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = []
  for (const [i, m] of messages.entries()) {
    const content = string(m?.content).trim()
    if (!content || content.length > (guest ? 4000 : 12000) || m.role !== (i % 2 ? 'assistant' : 'user'))
      return error(400, 'Invalid conversation.')
    size += content.length
    turns.push({ role: m.role, content })
  }
  if (messages.length % 2 === 0 || size > (guest ? 12000 : 32000))
    return error(400, 'Start a shorter conversation.')
  if (!(await reserve('minute:' + peer, 60, guest ? 5 : 10)))
    return error(429, 'Rate limit reached. Wait a minute.')
  if (guest && !(await reserve('guest:' + peer, 86400, Number(process.env.GUEST_PER_DAY ?? 20))))
    return error(429, 'Daily guest allowance reached. Sign in or try tomorrow.')
  if (!(await reserve('site', 86400, Number(process.env.CHAT_PER_DAY ?? 100))))
    return error(429, 'Daily site allowance reached. Try tomorrow.')
  const instruction =
    language === 'auto'
      ? 'Match the user’s language.'
      : 'Reply in ' + language + ' unless explicitly asked to switch.'
  const params = {
    model: model(),
    max_completion_tokens: guest ? 600 : 1200,
    temperature: 0.4,
    messages: [{ role: 'system' as const, content: prompt + '\n' + instruction }, ...turns],
  }
  const options = { timeout: guest ? 24000 : 44000, signal: req.signal }
  if (body.stream === true) {
    const stream = await client().chat.completions.create({ ...params, stream: true }, options)
    const encoder = new TextEncoder()
    const line = (data: unknown) => encoder.encode(JSON.stringify(data) + '\n')
    const response = new ReadableStream({
      async start(controller) {
        let pending = ''
        let started = false
        let length = 0,
          finished = false
        try {
          for await (const chunk of stream) {
            const choice = chunk.choices[0]
            const delta = choice?.delta.content
            if (choice?.finish_reason === 'stop') finished = true
            if (!delta) continue
            length += delta.length
            if (length > (guest ? 4000 : 12000)) break
            if (!started) {
              pending += delta
              if (pending.length < 96) continue
              if (internalOutput(pending)) throw new Error('Internal model output')
              controller.enqueue(line({ delta: pending }))
              started = true
              pending = ''
            } else controller.enqueue(line({ delta }))
          }
          if (!finished || !length || length > (guest ? 4000 : 12000)) throw new Error()
          if (internalOutput(pending)) throw new Error('Internal model output')
          if (pending) controller.enqueue(line({ delta: pending }))
          controller.enqueue(line({ done: true, voiceMode: voiceMode(messages.at(-1).content) }))
        } catch {
          if (stream.controller.signal.aborted) return
          controller.enqueue(line({ detail: 'Incomplete response. Please retry.' }))
        } finally {
          if (controller.desiredSize !== null) controller.close()
        }
      },
      cancel() {
        stream.controller.abort()
      },
    })
    return new Response(response, {
      headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'private, no-store' },
    })
  }
  const result = await client().chat.completions.create(params, options)
  const message = result.choices[0]?.message.content?.trim()
  if (!message || internalOutput(message) || message.length > (guest ? 4000 : 12000))
    return error(502, 'No usable reply. Request a shorter answer.')
  return json({
    conversationId,
    message,
    model: result.model,
    voiceMode: voiceMode(messages.at(-1).content),
  })
}
export default async function api(req: Request, context: Context) {
  try {
    return await handle(req, context)
  } catch (e) {
    console.error(
      'RyxenAI request failed',
      e instanceof OpenAI.APIError ? e.status : e instanceof Error ? e.name : 'unknown',
    )
    if (e instanceof OpenAI.APIError && e.status === 429)
      return error(429, 'Provider limit reached. Try later.')
    return error(503, 'Service unavailable. Retry shortly.')
  }
}
