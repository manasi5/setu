// Plain rules used to check every AI answer, and to do the job when no AI is available.

export const FIELDS = [
  'part_name', 'part_number', 'lot_number', 'defect', 'qty_sent', 'qty_rejected', 'rejected_on', 'reply_due',
] as const
export type Field = (typeof FIELDS)[number]
export type Details = Partial<Record<Field, string | number | null>>

const squash = (s: string) => s.toLowerCase().replace(/[\s,]+/g, ' ').trim()
/** True when a "defect" is really the customer's whole message, or its first 300 characters. */
const isWholeMessage = (value: string, message: string) =>
  message.startsWith(squash(value)) && squash(value).length >= Math.min(message.length, 280) * 0.9

export function parseDate(s: string): string | null {
  const iso = /\b(20\d\d)-(\d\d)-(\d\d)\b/.exec(s)
  const dmy = /\b(\d{1,2})[./-](\d{1,2})[./-](20\d\d|\d\d)\b/.exec(s) // Indian order
  const named = /\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]+(20\d\d)\b/i.exec(s)
  let y: number, m: number, d: number
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]]
  else if (dmy) [d, m, y] = [+dmy[1], +dmy[2], +dmy[3] < 100 ? 2000 + +dmy[3] : +dmy[3]]
  else if (named) {
    ;[d, m, y] = [+named[1], 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(named[2].toLowerCase()) / 3 + 1, +named[3]]
  } else return null
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null
}

export function addDays(iso: string, days: number, working: boolean): string {
  const date = new Date(`${iso}T00:00:00Z`)
  while (days > 0) {
    date.setUTCDate(date.getUTCDate() + 1)
    if (!working || date.getUTCDay() !== 0) days-- // Saturday is a working day in most small shops
  }
  return date.toISOString().slice(0, 10)
}

export function extractByRules(text: string): Details {
  const line = (label: string) =>
    new RegExp(`(?:^|\\n)[\\s*•-]*(?:${label})\\s*[:=–-]\\s*(.+)`, 'i').exec(text)?.[1].trim().slice(0, 300) ?? null
  // A table in a PDF comes out as "Part number SS-2045", with no colon. Two such rows are needed before any is trusted.
  const rows = text.match(/^[ \t]*(?:(?:part|lot|batch) (?:no|number|code)\.?|(?:qty|quantity)\.? (?:sent|received|supplied|rejected)|(?:inspection|rejection) date)[ \t]+(?=\S*\d)/gim) ?? []
  const row = (label: string) =>
    rows.length > 1 ? new RegExp(`^[ \\t]*(?:${label})[ \\t]+([^\\s:].*)`, 'im').exec(text)?.[1].trim().slice(0, 300) ?? null : null
  // The paragraph under a heading such as "2. Reason for Rejection", up to the next heading, cut at a full sentence.
  const under = /^[ \t\d.)]*(?:reason for rejection|(?:defect|problem) description|description of (?:the )?(?:defect|problem))[ \t]*\n+([\s\S]+?)(?=\n[ \t]*\d{1,2}[.)][ \t]+\S|\n[ \t]*\n|$(?![\s\S]))/im
    .exec(text)?.[1].replace(/\s+/g, ' ').trim()
  const section = under && under.length > 300 ? /^.{1,299}[.!?](?= )/.exec(under)?.[0] ?? under.slice(0, 300) : under || null
  const num = (s: string | null) => {
    const m = s && /\d[\d,]*/.exec(s)
    return m ? Number(m[0].replaceAll(',', '')) : null
  }
  const date = (s: string | null) => (s ? parseDate(s) : null)
  const rejected = date(line('(?:date of )?(?:rejection|inspection|rejected)(?: date| on)?|date')) ?? date(row('(?:inspection|rejection) date|date of (?:inspection|rejection)|rejected on'))
  let due = date(line('(?:reply|response|report|8d|capa)[^:\\n]{0,25}(?:due|by|before|date)[^:\\n]{0,10}|due(?: date| by)?|deadline'))
  if (!due) due = date(/(?:reply|respond|submit|send)[^.\n]{0,80}?\b(?:by|before)\s+([^.\n]{6,20})/i.exec(text)?.[1] ?? null)
  if (!due && rejected) {
    const w = /within\s+(\d{1,2})\s*(working\s+|business\s+)?(day|hour|hr)/i.exec(text)
    if (w) due = addDays(rejected, w[3][0].toLowerCase() === 'h' ? Math.ceil(+w[1] / 24) : +w[1], !!w[2])
  }
  return {
    part_name: line('part(?: name| description)?|component|item(?: name)?|product(?: name)?') ?? row('part (?:name|description)|item name|product(?: name)?'),
    part_number: line('part (?:no|number|code)\\.?|drawing (?:no|number)\\.?|item code') ?? row('(?:part|drawing) (?:no|number|code)\\.?'),
    lot_number: line('(?:lot|batch|heat)(?: no| number| code)?\\.?') ?? row('(?:lot|batch|heat) (?:no|number|code)\\.?'),
    defect: line('defect(?: description| observed)?|problem(?: description)?|non-?conformance|reason(?: for rejection)?|observation') ?? section,
    qty_sent: num(line('(?:qty|quantity)\\.? (?:sent|received|supplied)|(?:lot|batch) (?:size|qty|quantity)') ?? row('(?:qty|quantity)\\.? (?:sent|received|supplied)|(?:lot|batch) size')),
    qty_rejected: num(line('(?:qty|quantity)\\.? (?:rejected|ng|not ok)|rejected (?:qty|quantity)') ?? row('(?:qty|quantity)\\.? rejected|rejected (?:qty|quantity)')),
    rejected_on: rejected,
    reply_due: due,
  }
}

/** Keeps only values whose supporting quote really is in the document. Everything else is marked unclear. */
export function checkExtraction(raw: Record<string, unknown>, source: string): { details: Details; unclear: Field[] } {
  const details: Details = {}
  const unclear: Field[] = []
  const hay = squash(source)
  for (const f of FIELDS) {
    // Some models send the bare value. It is then its own quote, so it must still be found in the document.
    const got = raw[f] ?? {}
    const item = (typeof got === 'object' ? got : { value: got, quote: got }) as { value?: unknown; quote?: unknown }
    let value: string | number | null = null
    if (f.startsWith('qty_')) {
      const n = Number(String(item.value ?? '').replaceAll(',', ''))
      if (item.value !== null && item.value !== '' && Number.isInteger(n) && n >= 0) value = n
    } else if (f === 'rejected_on' || f === 'reply_due') value = parseDate(String(item.value ?? ''))
    else if (typeof item.value === 'string' && item.value.trim()) value = item.value.trim().slice(0, 300)
    if (f === 'defect' && typeof value === 'string' && isWholeMessage(value, hay)) value = null
    details[f] = value
    const quote = squash(String(item.quote ?? ''))
    if (value === null || quote.length < 2 || !hay.includes(quote)) unclear.push(f)
  }
  return { details, unclear }
}

/** Fills what is still empty from the notice's own labelled lines. An email that names no defect leaves it empty for a person to fill in. */
export function fillFromText(details: Details, text: string): Details {
  const plain = extractByRules(text)
  return Object.fromEntries(FIELDS.map((f) => [f, details[f] ?? plain[f] ?? null])) as Details
}

export type Topic = 'tool' | 'check' | 'setting' | 'shift' | 'containment' | 'other'
export interface Q { topic: string; en: string; hi: string; mr: string }

export const BASE_QUESTIONS: Q[] = [
  {
    topic: 'tool',
    en: 'Was the cutting tool or insert changed during this lot? When?',
    hi: 'इस लॉट के दौरान कटिंग टूल या इंसर्ट बदला था? कब बदला?',
    mr: 'या लॉटच्या वेळी कटिंग टूल किंवा इन्सर्ट बदलला होता का? कधी बदलला?',
  },
  {
    topic: 'check',
    en: 'After how many pieces did you check the size? Was any check missed?',
    hi: 'कितने पीस के बाद साइज़ चेक किया? कोई चेकिंग छूट गई थी?',
    mr: 'किती पीसनंतर साईज तपासली? एखादी तपासणी राहून गेली का?',
  },
  {
    topic: 'setting',
    en: 'Was the program, offset or machine setting changed during the job?',
    hi: 'काम के दौरान प्रोग्राम, ऑफ़सेट या मशीन की सेटिंग बदली थी?',
    mr: 'काम चालू असताना प्रोग्राम, ऑफसेट किंवा मशीनची सेटिंग बदलली होती का?',
  },
  {
    topic: 'shift',
    en: 'Did anything unusual happen in that shift, such as a stoppage, power cut or new material?',
    hi: 'उस शिफ्ट में कुछ अलग हुआ था? जैसे मशीन बंद होना, बिजली जाना या नया मटेरियल?',
    mr: 'त्या शिफ्टमध्ये काही वेगळं घडलं का? जसं मशीन बंद पडणं, वीज जाणं किंवा नवीन मटेरियल?',
  },
  {
    topic: 'containment',
    en: 'Are more parts from this lot still in the shop? Have they been kept aside?',
    hi: 'इस लॉट के और पार्ट अभी वर्कशॉप में हैं? क्या उन्हें अलग रखा है?',
    mr: 'या लॉटचे आणखी पार्ट वर्कशॉपमध्ये आहेत का? ते बाजूला ठेवले आहेत का?',
  },
]

export const FOLLOW_UP: Q = {
  topic: 'other',
  en: 'What exactly happened? Tell us which step, and around what time.',
  hi: 'ठीक-ठीक क्या हुआ था? कौन से काम पर, और लगभग कितने बजे?',
  mr: 'नेमकं काय झालं? कोणत्या कामाच्या वेळी, आणि साधारण किती वाजता?',
}

const BLAME = /operator('?s)? (mistake|error|fault)|human error|by mistake|my mistake|galti|galati|chook|chuk |गलती|ग़लती|भूल|चूक|चुक/i
const NO_IDEA = /^(i )?(do not|don'?t|dont) (know|remember)|no idea|pata nahi|maloom nahi|mahit nahi|पता नहीं|मालूम नहीं|याद नहीं|माहीत नाही|माहित नाही|आठवत नाही/i

/** An answer that only blames someone, or says nothing, does not explain a cause. */
export function isVague(text: string): boolean {
  const t = text.trim()
  const words = t.split(/\s+/).length
  if (/^(yes|no|haan?|nahi|ho|नाही|नहीं|हाँ|हां|हो|होय)[.!।]?$/i.test(t)) return false // a plain yes or no can be a full answer
  if (NO_IDEA.test(t)) return true
  return BLAME.test(t) ? words < 9 : words < 2
}

export interface Statement {
  id: string
  section: 'problem' | 'containment' | 'cause' | 'action'
  text: string
  evidence_ids: string[]
  status: 'confirmed' | 'not_confirmed' | 'owner'
}
export interface Fact { id: string; topic: string; question: string; text: string; kind: string }

const numbers = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const COMMON = new Set(('the and are was were has have had been being this that these those from with for our its their there they ' +
  'after before during when then than any all also into onto about yes operator').split(' '))
/** Meaning-carrying words, cut to five letters so "measure" and "measured" match. */
const keyWords = (s: string) =>
  (s.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []).filter((w) => w.length > 2 && !COMMON.has(w)).map((w) => w.slice(0, 5))
const negative = (s: string) => /\b(no|not|never|none|nobody|nothing|without|cannot)\b|n['’]t\b/i.test(s)
const future = (s: string) => /\b(will|shall|going to|plan to)\b/i.test(s)

/** Does the sentence only say what the cited answers say? When unsure it answers no, and a person decides. */
function saidIn(claim: string, cited: Fact[]): boolean {
  // "Yes" repeats the question, so only then do the question's words count as said.
  const said = cited.map((f) => (/^\s*yes\b/i.test(f.text) ? `${f.text} ${f.question}` : f.text)).join(' ')
  const have = new Set(keyWords(said)), need = keyWords(claim)
  return need.length > 0 && need.filter((w) => have.has(w)).length / need.length >= 0.75 &&
    negative(claim) === cited.some((f) => negative(f.text)) && (!future(claim) || future(said))
}

/**
 * The last word on every drafted sentence. A sentence stays "confirmed" only if the accepted answers it
 * cites say the same thing, numbers included. Software never confirms a cause or a future action.
 */
export function checkStatements(raw: unknown, facts: Fact[], operatorNames: string[]): Statement[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map(facts.map((f) => [f.id, f]))
  return raw.slice(0, 24).flatMap((r): Statement[] => {
    const section = String(r?.section)
    let text = String(r?.text ?? '').trim().slice(0, 1500)
    if (!['containment', 'cause', 'action'].includes(section) || !text) return []
    for (const n of operatorNames) if (n.length > 1) text = text.replace(new RegExp(`(?<!\\p{L})${escape(n)}(?!\\p{L})`, 'giu'), 'the operator')
    const cited: string[] = (Array.isArray(r.evidence_ids) ? r.evidence_ids : []).map(String)
    const ids = [...new Set(cited)].filter((i) => byId.has(i))
    const known = ids.flatMap((i) => numbers(byId.get(i)!.text + ' ' + byId.get(i)!.question))
    const backed = ids.length > 0 && numbers(text).every((n) => known.includes(n)) && saidIn(text, ids.map((i) => byId.get(i)!))
    return [{
      id: crypto.randomUUID(),
      section: section as Statement['section'],
      text,
      evidence_ids: ids,
      status: backed && section === 'containment' ? 'confirmed' : 'not_confirmed',
    }]
  })
}

export function draftByRules(facts: Fact[]): Statement[] {
  const make = (section: Statement['section'], text: string, ids: string[], status: Statement['status']): Statement =>
    ({ id: crypto.randomUUID(), section, text, evidence_ids: ids, status })
  const out: Statement[] = []
  const held = facts.filter((f) => f.topic === 'containment')
  if (held.length) for (const f of held) out.push(make('containment', f.text, [f.id], 'confirmed'))
  else out.push(make('containment', 'We are checking whether other parts from this lot are affected.', [], 'not_confirmed'))
  const rest = facts.filter((f) => f.topic !== 'containment')
  for (const f of rest) out.push(make('cause', f.text, [f.id], 'not_confirmed'))
  if (!rest.length) out.push(make('cause', 'The cause is still being investigated.', [], 'not_confirmed'))
  out.push(make('action', 'The corrective action will be confirmed once the cause is confirmed.', [], 'not_confirmed'))
  return out
}

export function problemStatement(c: Details): Statement {
  const part = [c.part_name ?? 'the part', c.part_number && `(${c.part_number})`].filter(Boolean).join(' ')
  const lot = c.lot_number ? `, lot ${c.lot_number}` : ''
  const qty = c.qty_rejected != null
    ? ` ${c.qty_rejected}${c.qty_sent != null ? ` of ${c.qty_sent}` : ''} pieces were reported as not acceptable.`
    : ''
  return {
    id: crypto.randomUUID(),
    section: 'problem',
    text: `You reported a problem with ${part}${lot}: ${String(c.defect ?? 'defect not described').replace(/\.$/, '')}.${qty}`,
    evidence_ids: [],
    status: 'owner', // taken from the details the workshop checked
  }
}
