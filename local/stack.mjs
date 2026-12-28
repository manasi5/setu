// Local stand-in for a Supabase project: real Postgres, real PostgREST and the real Edge Functions in Deno.
// Only Auth and Storage are small substitutes. For development and tests; never deploy this file.
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import { jwtVerify, SignJWT } from 'jose'
import pg from 'pg'

const root = path.resolve(import.meta.dirname, '..')
const lib = path.join(root, 'node_modules/@embedded-postgres/darwin-arm64/native/lib')

export async function startStack({ port = 54321, dataDir = path.join(root, '.local/data'), fresh = false, env = {}, oauth = false } = {}) {
  const [dbPort, restPort, apiPort, opPort] = [port + 1, port + 2, port + 3, port + 4]
  if (fresh) fs.rmSync(dataDir, { recursive: true, force: true })
  fs.mkdirSync(dataDir, { recursive: true })
  const secretFile = path.join(dataDir, 'secrets.json')
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, JSON.stringify({ jwt: randomBytes(32).toString('hex'), link: randomBytes(32).toString('hex') }), { mode: 0o600 })
  }
  const secrets = JSON.parse(fs.readFileSync(secretFile, 'utf8'))
  const jwtKey = new TextEncoder().encode(secrets.jwt)
  const jwt = (claims, exp = '10y') => new SignJWT(claims).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime(exp).sign(jwtKey)
  const anonKey = await jwt({ role: 'anon' }), serviceKey = await jwt({ role: 'service_role' })

  const db = new EmbeddedPostgres({
    databaseDir: path.join(dataDir, 'pg'), user: 'postgres', password: 'postgres', port: dbPort, persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {},
  })
  const isNew = !fs.existsSync(path.join(dataDir, 'pg/PG_VERSION'))
  if (isNew) await db.initialise()
  await db.start()
  const sql = new pg.Pool({ connectionString: `postgres://postgres:postgres@127.0.0.1:${dbPort}/postgres` })
  sql.on('error', () => {}) // an idle connection was dropped, for example by a network change; the pool opens a new one
  if (isNew) await sql.query(fs.readFileSync(path.join(root, 'local/supabase-base.sql'), 'utf8'))
  // Existing data is kept: only migrations it has not seen are run. Older folders had the first three and no list.
  await sql.query('create schema if not exists local')
  const { rows: [{ known }] } = await sql.query(`select to_regclass('local.migrations') is not null as known`)
  await sql.query('create table if not exists local.migrations (name text primary key)')
  if (!known && !isNew) await sql.query(`insert into local.migrations values ('001_schema.sql'), ('002_security.sql'), ('003_metrics.sql')`)
  const dir = path.join(root, 'supabase/migrations')
  const done = new Set((await sql.query('select name from local.migrations')).rows.map((r) => r.name))
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.sql') && !done.has(f)).sort()) {
    const c = await sql.connect()
    try {
      await c.query('begin')
      await c.query(fs.readFileSync(path.join(dir, f), 'utf8'))
      await c.query('insert into local.migrations values ($1)', [f])
      await c.query('commit')
    } catch (e) { await c.query('rollback'); throw e } finally { c.release() }
  }

  const children = []
  const run = (cmd, args, extra, ready) => new Promise((ok, fail) => {
    const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...extra } })
    children.push(p)
    let out = ''
    const see = (b) => { out += b; if (ready.test(out)) ok(p); if (process.env.VERBOSE) process.stdout.write(b) }
    p.stdout.on('data', see); p.stderr.on('data', see)
    p.on('exit', (code) => fail(new Error(`${path.basename(cmd)} stopped (${code}): ${out.slice(-600)}`)))
  })
  const base = `http://127.0.0.1:${port}`
  const fnEnv = {
    SUPABASE_URL: base, SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey, LINK_SECRET: secrets.link, ...env,
  }
  const fn = (name, p) => run(path.join(root, 'node_modules/.bin/deno'),
    ['run', '--allow-net', '--allow-env', '--config', 'supabase/functions/deno.json', `supabase/functions/${name}/index.ts`],
    { ...fnEnv, PORT: String(p) }, /ready/)

  // ---- gateway ----
  const files = path.join(dataDir, 'files')
  const claimsOf = async (req) => {
    const t = (req.headers.authorization ?? '').replace(/^Bearer /, '') || req.headers.apikey
    try { return (await jwtVerify(t, jwtKey)).payload } catch { return null }
  }
  const asRole = async (claims, work) => {
    const c = await sql.connect()
    try {
      await c.query('begin')
      await c.query(`select set_config('request.jwt.claims', $1, true), set_config('role', $2, true)`, [JSON.stringify(claims), claims.role])
      const r = await work(c)
      await c.query('commit')
      return r
    } catch (e) { await c.query('rollback'); throw e } finally { c.release() }
  }
  const session = async (u) => {
    const refresh = randomBytes(16).toString('hex')
    await sql.query('insert into auth.refresh_tokens values ($1,$2)', [createHash('sha256').update(refresh).digest('hex'), u.id])
    const by = u.encrypted_password ? 'email' : 'google'
    const user = { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, user_metadata: by === 'google' ? { full_name: 'Meera Joshi' } : {}, app_metadata: { provider: by, providers: [by] }, created_at: u.created_at }
    return {
      access_token: await jwt({ sub: u.id, role: 'authenticated', aud: 'authenticated', email: u.email }, '1h'),
      token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: refresh, user,
    }
  }
  const hash = (pw, salt = randomBytes(8).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`
  const authFail = (code, msg, status = 400) => [status, { code: status, error_code: code, msg }]

  async function auth(p, q, req, body, res) {
    if (p === '/settings') return [200, { external: { google: oauth, apple: oauth, email: true } }]
    // Tests only: stands in for the trip to Google, and comes back signed in the way Supabase does.
    if (p === '/authorize' && oauth) {
      const to = new URL(q.get('redirect_to'))
      if (q.get('provider') === 'apple') to.hash = 'error=access_denied&error_description=cancelled'
      else {
        await sql.query('insert into auth.users (id,email) values ($1,$2) on conflict do nothing', [randomUUID(), 'google@test.local'])
        const s = await session((await sql.query(`select * from auth.users where email='google@test.local'`)).rows[0])
        to.hash = new URLSearchParams({ access_token: s.access_token, refresh_token: s.refresh_token, expires_in: '3600', expires_at: String(s.expires_at), token_type: 'bearer' }).toString()
      }
      res.writeHead(302, { location: to.href }); res.end()
      return
    }
    const b = body.length ? JSON.parse(body) : {}
    if (p === '/signup') {
      if ((b.password ?? '').length < 8) return authFail('weak_password', 'Password should be at least 8 characters', 422)
      const r = await sql.query('insert into auth.users (id,email,encrypted_password) values ($1,lower($2),$3) on conflict do nothing returning *', [randomUUID(), b.email, hash(b.password)])
      return r.rows[0] ? [200, await session(r.rows[0])] : authFail('user_already_exists', 'User already registered', 422)
    }
    if (p === '/token' && q.get('grant_type') === 'password') {
      const u = (await sql.query('select * from auth.users where email=lower($1)', [b.email])).rows[0]
      if (u?.encrypted_password) {
        const [salt] = u.encrypted_password.split(':')
        if (timingSafeEqual(Buffer.from(hash(b.password, salt)), Buffer.from(u.encrypted_password))) return [200, await session(u)]
      }
      return authFail('invalid_credentials', 'Invalid login credentials')
    }
    if (p === '/token') {
      const r = await sql.query('delete from auth.refresh_tokens r using auth.users u where r.hash=$1 and u.id=r.user_id returning u.*', [createHash('sha256').update(b.refresh_token ?? '').digest('hex')])
      return r.rows[0] ? [200, await session(r.rows[0])] : authFail('refresh_token_not_found', 'Invalid Refresh Token')
    }
    if (p === '/user') {
      const c = await claimsOf(req)
      const u = c?.sub && (await sql.query('select * from auth.users where id=$1', [c.sub])).rows[0]
      if (u && req.method === 'PUT' && b.password) {
        if (b.password.length < 8) return authFail('weak_password', 'Password should be at least 8 characters', 422)
        await sql.query('update auth.users set encrypted_password=$2 where id=$1', [u.id, hash(b.password)])
      }
      return u ? [200, { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, app_metadata: { providers: [u.encrypted_password ? 'email' : 'google'] }, user_metadata: u.encrypted_password ? {} : { full_name: 'Meera Joshi' }, created_at: u.created_at }] : authFail('bad_jwt', 'invalid JWT', 401)
    }
    if (p === '/logout') return [204, null]
    if (p === '/recover') return [200, {}] // no email is sent locally
    return [404, { msg: 'not in local stack' }]
  }

  async function storage(p, q, req, body, res) {
    const signed = /^\/object\/sign\/case-files\/(.+)$/.exec(p)
    if (signed && req.method === 'GET') {
      const { payload } = await jwtVerify(q.get('token'), jwtKey)
      if (payload.url !== signed[1]) throw new Error('bad signature')
      const meta = JSON.parse(fs.readFileSync(path.join(files, signed[1] + '.json')))
      res.writeHead(200, { 'content-type': meta.mime, 'access-control-allow-origin': '*' })
      return res.end(fs.readFileSync(path.join(files, signed[1])))
    }
    const claims = await claimsOf(req)
    if (!claims) return [401, { message: 'Unauthorized' }]
    const visible = (name) => asRole(claims, (c) => c.query('select 1 from storage.objects where bucket_id=$1 and name=$2', ['case-files', name]))
    if (signed) {
      if (!(await visible(signed[1])).rowCount) return [400, { statusCode: '404', error: 'not_found', message: 'Object not found' }]
      return [200, { signedURL: `/object/sign/case-files/${signed[1]}?token=${await jwt({ url: signed[1] }, '1h')}` }]
    }
    if (p === '/object/case-files' && req.method === 'DELETE') {
      const names = JSON.parse(body).prefixes
      await asRole(claims, (c) => c.query('delete from storage.objects where name = any($1)', [names]))
      for (const n of names) for (const f of [n, n + '.json']) fs.rmSync(path.join(files, f), { force: true })
      return [200, names.map((name) => ({ name }))]
    }
    const obj = /^\/object\/case-files\/([\w/.-]+)$/.exec(p)
    if (obj && !obj[1].includes('..') && req.method === 'POST') {
      let mime = req.headers['content-type'], data = body
      if (mime.startsWith('multipart/')) {
        const f = [...(await new Response(body, { headers: { 'content-type': mime } }).formData()).values()].find((v) => v instanceof Blob)
        mime = f.type; data = Buffer.from(await f.arrayBuffer())
      }
      try {
        await asRole(claims, (c) => c.query('insert into storage.objects (bucket_id,name) values ($1,$2)', ['case-files', obj[1]]))
      } catch (e) { return [400, { statusCode: '403', error: 'Unauthorized', message: e.message }] }
      fs.mkdirSync(path.dirname(path.join(files, obj[1])), { recursive: true })
      fs.writeFileSync(path.join(files, obj[1]), data)
      fs.writeFileSync(path.join(files, obj[1] + '.json'), JSON.stringify({ mime }))
      return [200, { Key: `case-files/${obj[1]}`, Id: randomUUID() }]
    }
    return [404, { message: 'not in local stack' }]
  }

  const proxy = (toPort, p, req, body, res) => {
    const headers = { ...req.headers, host: `127.0.0.1:${toPort}`, 'content-length': body.length }
    if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`
    delete headers['transfer-encoding']
    const up = http.request({ host: '127.0.0.1', port: toPort, path: p, method: req.method, headers }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' })
      r.pipe(res)
    })
    up.on('error', () => { res.writeHead(502); res.end() })
    up.end(body)
  }

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, base)
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*' })
      return res.end()
    }
    const chunks = []
    for await (const c of req) chunks.push(c)
    const body = Buffer.concat(chunks)
    try {
      const [, area, , rest] = /^\/(auth|rest|storage|functions)\/(v1)(\/.*)$/.exec(u.pathname) ?? []
      if (area === 'rest') return proxy(restPort, rest + u.search, req, body, res)
      if (area === 'functions') return proxy(rest.startsWith('/operator') ? opPort : apiPort, rest, req, body, res)
      const out = area === 'auth' ? await auth(rest, u.searchParams, req, body, res)
        : area === 'storage' ? await storage(decodeURIComponent(rest), u.searchParams, req, body, res) : [404, {}]
      if (!Array.isArray(out)) return
      res.writeHead(out[0], { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
      res.end(out[1] === null ? undefined : JSON.stringify(out[1]))
    } catch (e) {
      if (process.env.VERBOSE) console.error(e)
      res.writeHead(500, { 'access-control-allow-origin': '*' }); res.end('{}')
    }
  })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))

  const stop = async () => {
    server.close(); server.closeAllConnections()
    for (const c of children) { c.removeAllListeners('exit'); c.kill() }
    await sql.end(); await db.stop()
  }
  try {
    await Promise.all([
      run(path.join(root, '.local/bin/postgrest'), [], {
        DYLD_FALLBACK_LIBRARY_PATH: lib, PGRST_DB_URI: `postgres://authenticator:postgres@127.0.0.1:${dbPort}/postgres`,
        PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: secrets.jwt, PGRST_SERVER_PORT: String(restPort),
        PGRST_SERVER_HOST: '127.0.0.1', PGRST_DB_POOL: '10',
      }, /Schema cache loaded/),
      fn('api', apiPort), fn('operator', opPort),
    ])
  } catch (e) { await stop(); throw e }
  return { url: base, anonKey, serviceKey, sql, stop }
}

if (process.argv[1] === import.meta.filename) {
  const file = path.join(root, '.env.functions')
  const env = fs.existsSync(file)
    ? Object.fromEntries(fs.readFileSync(file, 'utf8').split('\n').filter((l) => /^\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]))
    : {}
  const s = await startStack({ env })
  fs.writeFileSync(path.join(root, '.env.development.local'), `VITE_SUPABASE_URL=${s.url}\nVITE_SUPABASE_ANON_KEY=${s.anonKey}\n`)
  const web = spawn(path.join(root, 'node_modules/.bin/vite'), ['--port', '5180', '--strictPort'], { cwd: root, stdio: 'inherit' })
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { web.kill(); await s.stop(); process.exit(0) })
}
