export type Lang = 'en' | 'hi' | 'mr'
export const LANGS: Record<Lang, string> = { hi: 'हिन्दी', mr: 'मराठी', en: 'English' }

export interface Org { id: string; name: string; allow_shared_ai: boolean; referral_code: string }
export interface Profile { full_name: string; photo: string | null }
export interface Customer { id: string; name: string; contact_name: string | null; contact_email: string | null; contact_phone: string | null; is_sample: boolean }
export interface Person { id: string; name: string; phone: string | null; language: Lang }
export interface Case {
  id: string; org_id: string; customer_id: string; status: 'details' | 'collecting' | 'review' | 'approved'
  part_name: string | null; part_number: string | null; lot_number: string | null; defect: string | null
  qty_sent: number | null; qty_rejected: number | null; rejected_on: string | null; reply_due: string | null
  source_text: string | null; unclear_fields: string[]; extracted_by: string | null; is_sample: boolean
  created_at: string; approved_at: string | null
}
export interface Question { id: string; parent_id: string | null; topic: string; text_en: string; text_hi: string | null; text_mr: string | null; status: 'open' | 'answered' | 'unclear'; position: number; created_at: string }
export interface Invite {
  id: string; case_id: string; operator_id: string; expires_at: string; revoked_at: string | null; opened_at: string | null; answered_at: string | null
  reminder_count: number; next_reminder_at: string; created_at: string
}
export interface Evidence {
  id: string; question_id: string | null; invite_id: string | null; kind: 'voice' | 'photo' | 'text' | 'unknown'
  text_original: string | null; text_en: string | null; text_edited: boolean; path: string | null
  clear: boolean | null; review: 'pending' | 'accepted' | 'rejected'; created_at: string
}
export type Section = 'problem' | 'containment' | 'cause' | 'action'
export interface Statement { id: string; section: Section; text: string; evidence_ids: string[]; status: 'confirmed' | 'not_confirmed' | 'owner' }
export interface Reply { id: string; statements: Statement[]; created_at: string; approved_at: string | null; generated_by: string }
export interface Promise_ { id: string; customer_id: string; case_id: string | null; text: string; due_on: string | null; done_at: string | null }
export interface CaseFile { id: string; path: string; name: string; mime: string }

export const SECTIONS: Record<Section, string> = {
  problem: 'Problem', containment: 'What we did with this lot', cause: 'Cause', action: 'What we will change',
}
