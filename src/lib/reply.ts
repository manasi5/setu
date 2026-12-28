import { date } from './format'
import { type Case, type Evidence, type Reply, type Section, SECTIONS } from './types'

const KIND = { voice: 'voice note', photo: 'photo', text: 'written answer', unknown: '' }

/** The approved reply as plain blocks, shared by the screen, "Copy" and the Word file. */
export function buildReply(reply: Reply, c: Case, evidence: Evidence[], workshop: string) {
  const accepted = new Set(evidence.filter((e) => e.review === 'accepted').map((e) => e.id))
  const used = [...new Set(reply.statements.filter((s) => s.status !== 'not_confirmed').flatMap((s) => s.evidence_ids))].filter((id) => accepted.has(id))
  const mark = (ids: string[]) => ids.map((i) => used.indexOf(i) + 1).filter((n) => n > 0).map((n) => `[${n}]`).join('')
  const sections = (Object.keys(SECTIONS) as Section[]).map((k) => ({
    heading: SECTIONS[k],
    points: reply.statements.filter((s) => s.section === k).map((s) =>
      s.status === 'not_confirmed' ? `${s.text} (Not confirmed yet)` : `${s.text} ${mark(s.evidence_ids)}`.trim()),
  })).filter((s) => s.points.length)
  const sources = used.flatMap((id, i) => {
    const e = evidence.find((x) => x.id === id)
    return e ? [`[${i + 1}] Shop-floor record, ${KIND[e.kind]}, ${date(e.created_at)}`] : []
  })
  const subject = `Reply to rejection: ${[c.part_name, c.part_number, c.lot_number && `lot ${c.lot_number}`].filter(Boolean).join(', ')}`
  return { subject, sections, sources, workshop, on: date(reply.approved_at) }
}
type Built = ReturnType<typeof buildReply>

export const replyText = (r: Built) =>
  [`Subject: ${r.subject}`, 'Dear Sir or Madam,', ...r.sections.map((s) => `${s.heading}\n${s.points.map((p) => `- ${p}`).join('\n')}`),
    ...(r.sources.length ? [`Records\n${r.sources.join('\n')}`] : []), `Regards,\n${r.workshop}`].join('\n\n')

export async function downloadReply(r: Built, name: string) {
  const { Document, HeadingLevel, Packer, Paragraph } = await import('docx')
  const p = (text: string, extra = {}) => new Paragraph({ text, spacing: { after: 120 }, ...extra })
  const doc = new Document({
    creator: r.workshop, title: r.subject,
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    sections: [{
      children: [
        p(r.workshop, { heading: HeadingLevel.HEADING_1 }), p(r.on), p(r.subject, { heading: HeadingLevel.HEADING_2 }),
        ...r.sections.flatMap((s) => [p(s.heading, { heading: HeadingLevel.HEADING_3 }), ...s.points.map((t) => p(t, { bullet: { level: 0 } }))]),
        ...(r.sources.length ? [p('Records', { heading: HeadingLevel.HEADING_3 }), ...r.sources.map((t) => p(t))] : []),
        p('Regards,', { spacing: { before: 240 } }), p(r.workshop),
      ],
    }],
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(await Packer.toBlob(doc))
  a.download = `${name.replace(/[^\w-]+/g, '-')}.docx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
