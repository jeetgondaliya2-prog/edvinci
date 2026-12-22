-- ReceiptIQ — AI Expense Intelligence
-- Production Supabase PostgreSQL Schema
-- Run this script in your Supabase SQL Editor to initialize all 9 tables,
-- indexes, updated_at triggers, row-level security policies, and storage bucket.

create extension if not exists "pgcrypto";

-- 1. Users table
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  full_name text not null,
  company_name text not null default 'ReceiptIQ Workspace',
  report_title_prefix text not null default 'Expense Intelligence Report',
  default_reporting_currency char(3) not null default 'INR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Receipts table
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete set null,
  file_name text not null,
  file_mime_type text not null,
  file_size bigint not null check (file_size >= 0),
  file_hash text not null,
  file_path text not null,
  merchant_name text,
  merchant_address text,
  receipt_date date,
  receipt_time text,
  invoice_number text,
  payment_method text,
  original_amount numeric(14, 4),
  original_currency char(3),
  subtotal numeric(14, 4),
  tax_amount numeric(14, 4),
  converted_amount numeric(14, 4),
  reporting_currency char(3) not null default 'INR',
  exchange_rate numeric(18, 8),
  applied_rate_date date,
  exchange_rate_source text,
  conversion_status text not null default 'pending'
    check (conversion_status in ('converted', 'pending', 'unsupported', 'missing_inputs', 'same_currency')),
  category text,
  detected_language text,
  image_quality text not null default 'unknown'
    check (image_quality in ('clear', 'blurry', 'cropped', 'unreadable', 'unknown')),
  processing_status text not null default 'uploaded'
    check (processing_status in ('uploaded', 'processing', 'extracted', 'needs_review', 'verified', 'failed')),
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified', 'needs_review', 'verified', 'flagged')),
  is_demo boolean not null default false,
  demo_label text,
  duplicate_status text not null default 'none'
    check (duplicate_status in ('none', 'exact_duplicate', 'likely_duplicate', 'resolved_not_duplicate')),
  duplicate_of_receipt_id uuid references public.receipts(id) on delete set null,
  duplicate_confidence numeric(5, 2),
  extraction_confidence jsonb not null default '{}'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  notes text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_receipts_file_hash on public.receipts(file_hash);
create index if not exists idx_receipts_receipt_date on public.receipts(receipt_date);
create index if not exists idx_receipts_category on public.receipts(category);
create index if not exists idx_receipts_verification_status on public.receipts(verification_status);
create index if not exists idx_receipts_merchant_name on public.receipts(merchant_name);
create index if not exists idx_receipts_created_at on public.receipts(created_at desc);

-- 3. Receipt Line Items table
create table if not exists public.receipt_line_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  description text not null,
  quantity numeric(12, 4),
  unit_price numeric(14, 4),
  total_price numeric(14, 4),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_line_items_receipt_id on public.receipt_line_items(receipt_id);

-- 4. Historical Exchange Rates Cache table
create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  base_currency char(3) not null,
  target_currency char(3) not null,
  requested_date date not null,
  applied_rate_date date not null,
  rate numeric(18, 8) not null check (rate > 0),
  source text not null default 'Frankfurter API',
  fetched_at timestamptz not null default now(),
  unique (base_currency, target_currency, requested_date)
);

create index if not exists idx_exchange_rates_lookup
  on public.exchange_rates(base_currency, target_currency, requested_date);

-- 5. Expense Policies table
create table if not exists public.expense_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  policy_type text not null
    check (policy_type in ('category_limit', 'restricted_category', 'daily_limit', 'monthly_limit', 'custom_limit')),
  category text,
  max_amount numeric(14, 4) not null default 0 check (max_amount >= 0),
  currency char(3) not null default 'INR',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Policy Violations table
create table if not exists public.policy_violations (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  policy_id uuid not null references public.expense_policies(id) on delete cascade,
  policy_name text not null,
  receipt_merchant text not null,
  receipt_amount numeric(14, 4) not null,
  allowed_amount numeric(14, 4) not null,
  excess_amount numeric(14, 4) not null,
  currency char(3) not null,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'waived')),
  created_at timestamptz not null default now(),
  unique (receipt_id, policy_id)
);

create index if not exists idx_policy_violations_receipt_id on public.policy_violations(receipt_id);

-- 7. Team Members table
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text unique not null,
  role text not null default 'Member',
  department text not null default 'General',
  avatar_color text not null default '#6366F1',
  created_at timestamptz not null default now()
);

-- 8. Expense Splits table
create table if not exists public.expense_splits (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid unique not null references public.receipts(id) on delete cascade,
  paid_by_member_id uuid references public.team_members(id) on delete set null,
  split_mode text not null default 'equal' check (split_mode in ('equal', 'custom')),
  total_amount numeric(14, 4) not null,
  currency char(3) not null,
  shares jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 9. Audit Logs table
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid references public.receipts(id) on delete cascade,
  actor text not null default 'User',
  action text not null,
  field_name text,
  old_value text,
  new_value text,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_receipt_id on public.audit_logs(receipt_id);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- Updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at before update on public.users
for each row execute function public.set_updated_at();

drop trigger if exists trg_receipts_updated_at on public.receipts;
create trigger trg_receipts_updated_at before update on public.receipts
for each row execute function public.set_updated_at();

drop trigger if exists trg_policies_updated_at on public.expense_policies;
create trigger trg_policies_updated_at before update on public.expense_policies
for each row execute function public.set_updated_at();

drop trigger if exists trg_splits_updated_at on public.expense_splits;
create trigger trg_splits_updated_at before update on public.expense_splits
for each row execute function public.set_updated_at();

-- Row Level Security (RLS)
alter table public.users enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_line_items enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.expense_policies enable row level security;
alter table public.policy_violations enable row level security;
alter table public.team_members enable row level security;
alter table public.expense_splits enable row level security;
alter table public.audit_logs enable row level security;

-- Example RLS policies for authenticated users & service-role backend operations
create policy "Users can view own profile" on public.users
  for select using (auth.uid() = id);

create policy "Users can view own receipts" on public.receipts
  for all using (user_id is null or auth.uid() = user_id);

create policy "Line items follow receipt ownership" on public.receipt_line_items
  for all using (
    exists (
      select 1 from public.receipts r
      where r.id = receipt_id and (r.user_id is null or r.user_id = auth.uid())
    )
  );

create policy "Exchange rates are readable by all authenticated users" on public.exchange_rates
  for select using (true);

create policy "Authenticated users manage policies" on public.expense_policies
  for all using (auth.role() in ('authenticated', 'service_role'));

create policy "Authenticated users manage violations" on public.policy_violations
  for all using (auth.role() in ('authenticated', 'service_role'));

create policy "Authenticated users manage team members" on public.team_members
  for all using (auth.role() in ('authenticated', 'service_role'));

create policy "Authenticated users manage expense splits" on public.expense_splits
  for all using (auth.role() in ('authenticated', 'service_role'));

create policy "Authenticated users view audit logs" on public.audit_logs
  for all using (auth.role() in ('authenticated', 'service_role'));

-- Storage Bucket for original receipt files (private bucket)
insert into storage.buckets (id, name, public)
values ('receipt-files', 'receipt-files', false)
on conflict (id) do nothing;
