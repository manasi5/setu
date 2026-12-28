import { addDays } from './rules.ts'

// A made-up rejection, so a new user can try every step without their own papers.
export const SAMPLE = {
  customer: 'Sample customer (Axle Works)',
  notice: `Subject: Lot rejection, flange lot FL-2291

Dear Supplier,

The lot below was rejected at our incoming inspection.

Part name: Flange, 6 hole
Part number: AX-4471-B
Lot number: FL-2291
Quantity received: 2,400
Quantity rejected: 1
Inspection date: 24/12/2026
Defect: Bore diameter 42.08 mm against 42.00 +0.05/-0.00 mm

5 pieces were checked and 1 was found out of tolerance. The complete lot is on hold.

Please send your root cause and corrective action within 5 working days. "Operator mistake" will not be accepted as a root cause.

Incoming Quality`,
}

/** A made-up bearing housing lot: 4 of 5 questions answered, one answer still to check. Dates follow today, so it is never months late. */
export function sampleInProgress(now: Date) {
  const ago = (hours: number) => new Date(+now - hours * 3600_000).toISOString()
  const rejected_on = ago(48).slice(0, 10), reply_due = addDays(rejected_on, 5, true)
  const dmy = (iso: string) => iso.split('-').reverse().join('/')
  const defect = 'Bearing bore 52.041 mm against 52.000 +0.030/-0.000 mm'
  return {
    details: {
      status: 'collecting', part_name: 'Bearing housing', part_number: 'AX-5120-A', lot_number: 'BH-0863', defect,
      qty_sent: 600, qty_rejected: 38, rejected_on, reply_due, created_at: ago(26), extracted_by: 'rules',
      source_text: `Subject: Rejection note, bearing housing lot BH-0863

Dear Supplier,

Part name: Bearing housing
Part number: AX-5120-A
Lot number: BH-0863
Quantity received: 600
Quantity rejected: 38
Inspection date: ${dmy(rejected_on)}
Defect: ${defect}

All 600 pieces were checked with a bore gauge. The 38 rejected pieces will be returned.

Please send your root cause and corrective action by ${dmy(reply_due)}.

Incoming Quality`,
    },
    answers: [
      { topic: 'tool', text_en: 'Yes, the boring insert was changed after about 410 pieces because the finish was getting rough.', review: 'accepted', created_at: ago(5) },
      { topic: 'check', text_en: 'Every 50 pieces. The check at 450 was missed because the shift was changing.', review: 'accepted', created_at: ago(4.9) },
      { topic: 'setting', text_en: 'No, the program and offset were not changed.', review: 'accepted', created_at: ago(4.8) },
      { topic: 'containment', text_en: 'Yes, 85 pieces are still here. They are kept aside with a red tag.', review: 'pending', created_at: ago(4.7) },
    ],
  }
}
