import { type DB, env } from './http.ts'

export type Task = 'extract' | 'extract_image' | 'questions' | 'check_answer' | 'transcribe' | 'draft'
type Provider = 'groq' | 'gemini' | 'openrouter' | 'ollama'
type Route = [Provider, string]

/**
 * Which model does which job, best first. All of these have a free plan (checked 27 Dec 2026).
 * Override one with an env var such as AI_ROUTE_DRAFT="groq:openai/gpt-oss-120b,ollama:qwen3".
 */
const ROUTES: Record<Task, Route[]> = {
  // small and fast
  extract: [['groq', 'openai/gpt-oss-20b'], ['gemini', 'gemini-3.5-flash-lite'], ['openrouter', 'openrouter/free'], ['ollama', '']],
  check_answer: [['groq', 'openai/gpt-oss-20b'], ['gemini', 'gemini-3.5-flash-lite'], ['openrouter', 'openrouter/free'], ['ollama', '']],
  // can read pictures
  extract_image: [['groq', 'qwen/qwen3.8-27b'], ['gemini', 'gemini-helium'], ['openrouter', 'google/gemma-4-31b-it:free']],
  // speech
  transcribe: [['groq', 'whisper-large-v3'], ['gemini', 'gemini-helium']],
  // reasoning, open-weight first
  questions: [['groq', 'openai/gpt-oss-120b'], ['gemini', 'gemini-helium'], ['openrouter', 'z-ai/glm-5.3:free'], ['ollama', '']],
  draft: [['groq', 'openai/gpt-oss-120b'], ['gemini', 'gemini-4-hydrogen'], ['openrouter', 'z-ai/glm-5.3:free'], ['ollama', '']],
}

/** These free plans may use what we send to improve their products. */
const SHARED: Provider[] = ['gemini', 'openrouter']
const BASE: Record<Exclude<Provider, 'gemini'>, () => string> = {
  groq: () => env('GROQ_BASE_URL') || 'https://api.groq.com/openai/v1',
  openrouter: () => env('OPENROUTER_BASE_URL') || 'https://openrouter.ai/api/v1',
  ollama: () => (env('OLLAMA_BASE_URL') ? `${env('OLLAMA_BASE_URL')}/v1` : ''),
}
const geminiBase = () => env('GEMINI_BASE_URL') || 'https://generativelanguage.googleapis.com/v1beta'
const keyFor: Record<Provider, () => string> = {
  groq: () => env('GROQ_API_KEY'),
  gemini: () => env('GEMINI_API_KEY'),
  openrouter: () => env('OPENROUTER_API_KEY'),
  ollama: () => (env('OLLAMA_BASE_URL') ? 'local' : ''),
}

export interface Media { mime: string; bytes: Uint8Array }
export interface Ask {
  task: Task
  system: string
  prompt: string
  media?: Media[]
}
export interface AiContext { db: DB; orgId: string; allowShared: boolean }

function routesFor(task: Task, allowShared: boolean): Route[] {
  const custom = env(`AI_ROUTE_${task.toUpperCase()}`)
  const list: Route[] = custom
    ? custom.split(',').map((r) => {
      const [p, ...m] = r.trim().split(':')
      return [p as Provider, m.join(':')]
    })
    : ROUTES[task]
  const paidAllowed = Number(env('AI_MAX_SPEND_INR') || 0) > 0
  return list
    .map(([p, m]): Route => [p, m || env('OLLAMA_MODEL') || 'qwen3'])
    .filter(([p, m]) =>
      keyFor[p]?.() &&
      (allowShared || !SHARED.includes(p)) &&
      // OpenRouter is the one provider where a single key can reach paid models.
      (paidAllowed || p !== 'openrouter' || m === 'openrouter/free' || m.endsWith(':free'))
    )
}

export const providersReady = () =>
  (Object.keys(keyFor) as Provider[]).filter((p) => keyFor[p]())

const b64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

class CallError extends Error {
  code: string
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

// Provider -> time it may be tried again. Lives as long as the function instance does.
const resting = new Map<string, number>()

interface Raw { text: string; tokensIn?: number; tokensOut?: number }

async function post(url: string, init: RequestInit, restKey: string) {
  const res = await fetch(url, { ...init, method: 'POST', signal: AbortSignal.timeout(25_000) })
  if (res.ok) return await res.json()
  await res.body?.cancel()
  if (res.status === 429) {
    const wait = Math.min(Number(res.headers.get('retry-after')) || 60, 3600)
    resting.set(restKey, Date.now() + wait * 1000)
    throw new CallError('quota')
  }
  throw new CallError(`http_${res.status}`)
}

async function call([provider, model]: Route, ask: Ask): Promise<Raw> {
  const key = keyFor[provider]()
  const rest = `${provider}/${model}`
  const media = ask.media ?? []

  if (provider === 'gemini') {
    const json = await post(`${geminiBase()}/models/${model}:generateContent`, {
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: ask.system }] },
        contents: [{
          role: 'user',
          parts: [...media.map((m) => ({ inlineData: { mimeType: m.mime, data: b64(m.bytes) } })), { text: ask.prompt }],
        }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    }, rest)
    return {
      text: json.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '',
      tokensIn: json.usageMetadata?.promptTokenCount,
      tokensOut: json.usageMetadata?.candidatesTokenCount,
    }
  }

  const base = BASE[provider]()
  if (ask.task === 'transcribe') {
    const form = new FormData()
    const ext = media[0].mime.split('/')[1].split(';')[0].replace('mpeg', 'mp3')
    form.append('file', new File([media[0].bytes as BlobPart], `note.${ext}`, { type: media[0].mime }))
    form.append('model', model)
    form.append('response_format', 'json')
    const json = await post(`${base}/audio/transcriptions`, { headers: { Authorization: `Bearer ${key}` }, body: form }, rest)
    return { text: JSON.stringify({ text: json.text ?? '' }) }
  }

  const json = await post(`${base}/chat/completions`, {
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: ask.system },
        {
          role: 'user',
          content: media.length
            ? [
              { type: 'text', text: ask.prompt },
              ...media.map((m) => ({ type: 'image_url', image_url: { url: `data:${m.mime};base64,${b64(m.bytes)}` } })),
            ]
            : ask.prompt,
        },
      ],
    }),
  }, rest)
  return {
    text: json.choices?.[0]?.message?.content ?? '',
    tokensIn: json.usage?.prompt_tokens,
    tokensOut: json.usage?.completion_tokens,
  }
}

function parseJson(text: string): Record<string, unknown> {
  const from = text.indexOf('{'), to = text.lastIndexOf('}')
  if (from < 0 || to < from) throw new CallError('bad_json')
  try {
    return JSON.parse(text.slice(from, to + 1))
  } catch {
    throw new CallError('bad_json')
  }
}

/**
 * Tries each allowed model in turn. Returns null when none can answer; callers then use plain rules,
 * so the product keeps working with no AI at all.
 */
export async function askAi<T>(
  ctx: AiContext,
  ask: Ask,
  read: (json: Record<string, unknown>) => T | null,
): Promise<{ value: T; by: string } | null> {
  const routes = routesFor(ask.task, ctx.allowShared)
  if (!routes.length) return null

  const cap = Number(env('AI_DAILY_CALLS_PER_ORG') || 80)
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { count } = await ctx.db.from('ai_usage').select('id', { count: 'exact', head: true })
    .eq('org_id', ctx.orgId).gte('created_at', since)
  if ((count ?? 0) >= cap) return null

  for (const route of routes) {
    const [provider, model] = route
    if (ask.media?.some((m) => m.mime === 'application/pdf') && provider !== 'gemini') continue
    if ((resting.get(`${provider}/${model}`) ?? 0) > Date.now()) continue
    const start = Date.now()
    let raw: Raw | undefined, error: string | null = null, value: T | null = null
    try {
      raw = await call(route, ask)
      value = read(parseJson(raw.text))
      if (value === null) error = 'bad_shape'
    } catch (e) {
      error = e instanceof CallError ? e.code : e instanceof DOMException ? 'timeout' : 'network'
    }
    await ctx.db.from('ai_usage').insert({
      org_id: ctx.orgId, task: ask.task, provider, model, ok: !error, error,
      tokens_in: raw?.tokensIn, tokens_out: raw?.tokensOut, ms: Date.now() - start,
    })
    if (value !== null) return { value, by: `${provider}/${model}` }
  }
  return null
}
