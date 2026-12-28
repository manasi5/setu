-- Setu: one row per workshop (org); every other table carries org_id and is locked to its members.
create table public.orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  allow_shared_ai boolean not null default false, -- free Gemini/OpenRouter plans may learn from inputs
  referral_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
  referred_by text,
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.orgs on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 120),
  role text not null default 'owner' check (role in ('owner', 'quality')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index on public.memberships (user_id);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  contact_name text, contact_email text, contact_phone text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create index on public.customers (org_id);

create table public.operators (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  phone text,
  language text not null default 'hi' check (language in ('en', 'hi', 'mr')),
  created_at timestamptz not null default now(),
  unique (id, org_id)
);
create index on public.operators (org_id);

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs on delete cascade,
  customer_id uuid not null,
  created_by uuid not null default auth.uid() references auth.users,
  status text not null default 'details' check (status in ('details', 'collecting', 'review', 'approved')),
  part_name text, part_number text, lot_number text, defect text,
  qty_sent integer check (qty_sent >= 0), qty_rejected integer check (qty_rejected >= 0),
  rejected_on date, reply_due date,
  source_text text check (char_length(source_text) <= 60000),
  unclear_fields text[] not null default '{}',
  extracted_by text,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  unique (id, org_id),
  foreign key (customer_id, org_id) references public.customers (id, org_id) on delete cascade
);
create index on public.cases (org_id, status);
create index on public.cases (customer_id);

create table public.case_files (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, case_id uuid not null,
  path text not null unique, name text not null, mime text not null, size integer not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade
);
create index on public.case_files (case_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, case_id uuid not null,
  parent_id uuid references public.questions on delete cascade,
  topic text not null default 'other',
  text_en text not null check (char_length(text_en) between 3 and 400),
  text_hi text, text_mr text,
  status text not null default 'open' check (status in ('open', 'answered', 'unclear')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, case_id),
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade
);
create index on public.questions (case_id);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, case_id uuid not null, operator_id uuid not null,
  expires_at timestamptz not null default now() + interval '7 days',
  revoked_at timestamptz, opened_at timestamptz, answered_at timestamptz,
  reminder_count integer not null default 0,
  next_reminder_at timestamptz not null default now() + interval '4 hours',
  created_at timestamptz not null default now(),
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade,
  foreign key (operator_id, org_id) references public.operators (id, org_id) on delete cascade
);
create index on public.invites (case_id);

create table public.evidence (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, case_id uuid not null, question_id uuid,
  invite_id uuid references public.invites on delete set null,
  kind text not null check (kind in ('voice', 'photo', 'text', 'unknown')),
  text_original text check (char_length(text_original) <= 5000),
  text_en text check (char_length(text_en) <= 5000),
  text_edited boolean not null default false,
  path text, mime text,
  clear boolean,           -- null: could not be judged automatically
  review text not null default 'pending' check (review in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade,
  foreign key (question_id, case_id) references public.questions (id, case_id) on delete cascade
);
create index on public.evidence (case_id);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, case_id uuid not null,
  -- [{id, section, text, evidence_ids[], status: confirmed|not_confirmed|owner}]
  statements jsonb not null default '[]',
  generated_by text not null,
  created_at timestamptz not null default now(),
  approved_by uuid references auth.users, approved_at timestamptz,
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade
);
create index on public.replies (case_id);

create table public.promises (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null, customer_id uuid not null, case_id uuid,
  text text not null check (char_length(text) between 3 and 400),
  due_on date, done_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (customer_id, org_id) references public.customers (id, org_id) on delete cascade,
  foreign key (case_id, org_id) references public.cases (id, org_id) on delete cascade
);
create index on public.promises (customer_id);

create table public.ai_usage (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.orgs on delete cascade,
  task text not null, provider text not null, model text not null,
  ok boolean not null, error text, tokens_in integer, tokens_out integer, ms integer,
  created_at timestamptz not null default now()
);
create index on public.ai_usage (org_id, created_at);

-- First-party copy of product events: names and safe properties only, never document text.
create table public.events (
  id bigint generated always as identity primary key,
  org_id uuid references public.orgs on delete cascade,
  user_id uuid, case_id uuid,
  name text not null check (name ~ '^[a-z_]{3,40}$'),
  props jsonb not null default '{}' check (pg_column_size(props) < 2000),
  created_at timestamptz not null default now()
);
create index on public.events (name, created_at);
