import http from 'node:http'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { startStack } from '../local/stack.mjs'

export const boot = (port, name, env, more) =>
  startStack({ port, fresh: true, dataDir: path.resolve(import.meta.dirname, `../.local/test-${name}`), env, ...more })

export async function person(s, email) {
  const db = createClient(s.url, s.anonKey, { auth: { persistSession: false } })
  const { data, error } = await db.auth.signUp({ email, password: 'correct horse 1' })
  if (error) throw error
  const org = (await db.rpc('create_org', { org_name: `${email} works`, person_name: 'Asha' })).data
  const call = async (action, body = {}) => {
    const r = await fetch(`${s.url}/functions/v1/api`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
      body: JSON.stringify({ action, ...body }),
    })
    return { status: r.status, ...(await r.json()) }
  }
  return { db, org, id: data.user.id, call }
}

export async function operator(s, link, fields = { action: 'open' }) {
  const form = new FormData()
  for (const [k, v] of Object.entries({ link, ...fields })) form.append(k, v)
  const r = await fetch(`${s.url}/functions/v1/operator`, { method: 'POST', headers: { apikey: s.anonKey }, body: form })
  return { status: r.status, ...(await r.json()) }
}

/** Speaks the Groq/OpenRouter and Gemini formats, so the router is tested without spending quota. */
export async function fakeAi() {
  const seen = []
  let reply = () => ({ status: 500 })
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    const raw = Buffer.concat(chunks).toString()
    const provider = req.url.split('/')[1]
    let model = /models\/([^:]+):/.exec(req.url)?.[1] ?? /name="model"\r\n\r\n(.+)\r\n/.exec(raw)?.[1]
    let prompt = ''
    if (req.headers['content-type']?.includes('json')) {
      const j = JSON.parse(raw)
      model ??= j.model
      prompt = JSON.stringify(j.messages ?? j.contents ?? j)
    }
    const hit = { provider, model, prompt, raw }
    seen.push(hit)
    const r = reply(hit)
    res.writeHead(r.status ?? 200, { 'content-type': 'application/json', ...r.headers })
    const text = typeof r.json === 'string' ? r.json : JSON.stringify(r.json ?? {})
    res.end(JSON.stringify(
      req.url.includes('transcriptions') ? r.json
        : provider === 'gemini' ? { candidates: [{ content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }
        : { choices: [{ message: { content: text } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  return {
    seen, on: (f) => { reply = f }, close: () => { server.closeAllConnections(); server.close() },
    env: {
      GROQ_BASE_URL: `${base}/groq`, GEMINI_BASE_URL: `${base}/gemini`, OPENROUTER_BASE_URL: `${base}/openrouter`,
      POSTHOG_HOST: `${base}/posthog`, POSTHOG_KEY: 'phc_test',
      GROQ_API_KEY: 'test', GEMINI_API_KEY: 'test', OPENROUTER_API_KEY: 'test',
    },
  }
}
