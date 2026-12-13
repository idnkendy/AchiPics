-- =========================================================================
-- ARCHIPICS AI - SUPABASE DATABASE SCHEMA (AI IMAGE GENERATION + WORKER KV)
-- Copy toàn bộ nội dung file này -> Dán vào Supabase SQL Editor -> Nhấn RUN
-- =========================================================================

create extension if not exists pgcrypto;

-- 1. BẢNG PROFILES: Hồ sơ người dùng, số dư credits & ngày hết hạn gói
create table if not exists public.profiles (
  id uuid references auth.users on delete cascade primary key,
  name text default 'KTS ArchiPics',
  email text,
  phone text,
  avatar_url text,
  credits integer default 60 not null,
  plan text default 'Free' not null,
  expiry_date text default 'Không giới hạn',
  subscription_end timestamptz,
  provider text default 'supabase',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists subscription_end timestamptz;
alter table public.profiles alter column credits set default 60;
alter table public.profiles alter column plan set default 'Free';

-- 2. BẢNG CREDIT_LOGS (usage_log_id): Nhật ký trừ & hoàn credits (chống double-refund)
create table if not exists public.credit_logs (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  tool_id text default 'render',
  action text not null,
  cost integer not null, -- âm khi trừ, dương khi cộng/hoàn
  ref_usage_log_id uuid references public.credit_logs(id) on delete set null,
  refunded boolean default false not null,
  refunded_at timestamptz,
  created_at timestamptz default now()
);

alter table public.credit_logs add column if not exists tool_id text default 'render';
alter table public.credit_logs add column if not exists ref_usage_log_id uuid references public.credit_logs(id) on delete set null;
alter table public.credit_logs add column if not exists refunded boolean default false not null;
alter table public.credit_logs add column if not exists refunded_at timestamptz;

create index if not exists idx_credit_logs_user_created on public.credit_logs(user_id, created_at desc);

-- 3. BẢNG GENERATION_JOBS: Quản lý tiến trình tạo ảnh AI & retry warnings
create table if not exists public.generation_jobs (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  tool_id text not null default 'render',
  tool text default 'render',
  prompt text not null,
  cost integer default 0 not null,
  usage_log_id uuid references public.credit_logs(id) on delete set null,
  account_id text,
  status text default 'processing' not null, -- 'pending' | 'processing' | 'completed' | 'failed'
  result_url text,
  result_image text,
  original_image text,
  aspect_ratio text default '16:9',
  error_message text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.generation_jobs add column if not exists tool_id text default 'render';
alter table public.generation_jobs add column if not exists cost integer default 0;
alter table public.generation_jobs add column if not exists usage_log_id uuid;
alter table public.generation_jobs add column if not exists account_id text;
alter table public.generation_jobs add column if not exists result_url text;

create index if not exists idx_generation_jobs_user_status on public.generation_jobs(user_id, status, created_at desc);
create index if not exists idx_generation_jobs_status_updated on public.generation_jobs(status, updated_at);

-- 4. BẢNG VIDEO_ACCOUNTS: Account Pool Rotation cho PlenxAPI & Nanopics V3 (Service Role Only)
create table if not exists public.video_accounts (
  id text primary key,
  access_token text not null,
  auth_cookies text,
  project_id text,
  usage_count integer default 0 not null,
  usage_limit integer default 50 not null,
  is_active boolean default true not null,
  account_type text default 'image', -- 'image' | 'video' | 'all'
  updated_at timestamptz default now()
);

create index if not exists idx_video_accounts_active_usage on public.video_accounts(is_active, usage_count);

-- 5. BẢNG RENDER_HISTORY: Lưu lịch sử ảnh Render AI đã hoàn thành
create table if not exists public.render_history (
  id text primary key,
  user_id uuid references auth.users on delete cascade,
  tool text not null,
  prompt text not null,
  result_image text not null,
  original_image text,
  aspect_ratio text default '16:9',
  is_favorite boolean default false,
  created_at timestamptz default now()
);

-- 6. BẢNG PAYMENTS: Lưu đơn hàng nạp Credits & nâng cấp gói
create table if not exists public.payments (
  id text primary key,
  user_id uuid references auth.users on delete set null,
  plan_id text not null,
  plan_name text not null,
  amount numeric not null,
  amount_formatted text,
  credits integer not null,
  transfer_code text not null,
  status text default 'pending',
  created_at timestamptz default now()
);

-- 7. BẢNG CONTACTS: Lưu yêu cầu tư vấn từ trang Liên hệ
create table if not exists public.contacts (
  id text primary key,
  name text not null,
  email text not null,
  phone text,
  company text,
  message text not null,
  created_at timestamptz default now()
);

-- =========================================================================
-- 8. RPC ATOMIC DEDUCT_CREDITS & REFUND_CREDITS (Trả về usage_log_id)
-- =========================================================================

create or replace function public.deduct_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text default 'AI Image Generation',
  p_tool_id text default 'render'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_current_credits integer;
  v_new_credits integer;
  v_usage_log_id uuid;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('success', false, 'error', 'INVALID_AMOUNT');
  end if;

  select credits into v_current_credits
  from public.profiles
  where id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'PROFILE_NOT_FOUND');
  end if;

  if coalesce(v_current_credits, 0) < p_amount then
    return jsonb_build_object(
      'success', false,
      'error', 'INSUFFICIENT_CREDITS',
      'credits', coalesce(v_current_credits, 0)
    );
  end if;

  v_new_credits := v_current_credits - p_amount;

  update public.profiles
  set credits = v_new_credits, updated_at = now()
  where id = p_user_id;

  insert into public.credit_logs (user_id, tool_id, action, cost)
  values (p_user_id, coalesce(p_tool_id, 'render'), coalesce(p_reason, 'AI Image Generation'), -p_amount)
  returning id into v_usage_log_id;

  return jsonb_build_object(
    'success', true,
    'usage_log_id', v_usage_log_id,
    'credits', v_new_credits,
    'deducted', p_amount
  );
end;
$$;

create or replace function public.refund_credits(
  p_user_id uuid,
  p_amount integer,
  p_usage_log_id uuid default null,
  p_reason text default 'Refund failed generation'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_credits integer;
  v_refund_log_id uuid;
  v_already_refunded boolean;
begin
  if p_amount is null or p_amount <= 0 then
    return jsonb_build_object('success', false, 'error', 'INVALID_REFUND_AMOUNT');
  end if;

  -- Chống hoàn tiền 2 lần nếu có usage_log_id gốc
  if p_usage_log_id is not null then
    select refunded into v_already_refunded
    from public.credit_logs
    where id = p_usage_log_id and user_id = p_user_id
    for update;

    if found and v_already_refunded = true then
      select credits into v_new_credits from public.profiles where id = p_user_id;
      return jsonb_build_object(
        'success', true,
        'already_refunded', true,
        'usage_log_id', p_usage_log_id,
        'credits', coalesce(v_new_credits, 0)
      );
    end if;

    if found then
      update public.credit_logs
      set refunded = true, refunded_at = now()
      where id = p_usage_log_id;
    end if;
  end if;

  update public.profiles
  set credits = coalesce(credits, 0) + p_amount, updated_at = now()
  where id = p_user_id
  returning credits into v_new_credits;

  if not found then
    return jsonb_build_object('success', false, 'error', 'PROFILE_NOT_FOUND');
  end if;

  insert into public.credit_logs (user_id, tool_id, action, cost, ref_usage_log_id)
  values (p_user_id, 'refund', coalesce(p_reason, 'Refund failed generation'), p_amount, p_usage_log_id)
  returning id into v_refund_log_id;

  return jsonb_build_object(
    'success', true,
    'already_refunded', false,
    'usage_log_id', v_refund_log_id,
    'original_usage_log_id', p_usage_log_id,
    'credits', v_new_credits,
    'refunded', p_amount
  );
end;
$$;

-- RPC hỗ trợ Account Pool Rotation (chỉ gọi bằng service_role)
create or replace function public.increment_video_account_usage(p_account_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.video_accounts
  set usage_count = coalesce(usage_count, 0) + 1,
      updated_at = now()
  where id = p_account_id;
end;
$$;

create or replace function public.reset_video_account_usage()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.video_accounts
  set usage_count = 0,
      updated_at = now()
  where is_active = true;
end;
$$;

-- Giới hạn quyền thực thi RPC chỉ cho service_role / authenticated phù hợp
revoke all on function public.increment_video_account_usage(text) from public, anon, authenticated;
revoke all on function public.reset_video_account_usage() from public, anon, authenticated;
revoke all on function public.deduct_credits(uuid, integer, text, text) from public, anon, authenticated;
revoke all on function public.refund_credits(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.deduct_credits(uuid, integer, text, text) to service_role;
grant execute on function public.refund_credits(uuid, integer, uuid, text) to service_role;
grant execute on function public.increment_video_account_usage(text) to service_role;
grant execute on function public.reset_video_account_usage() to service_role;

-- =========================================================================
-- 9. BẬT BẢO MẬT ROW LEVEL SECURITY (RLS)
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.render_history enable row level security;
alter table public.generation_jobs enable row level security;
alter table public.video_accounts enable row level security;
alter table public.payments enable row level security;
alter table public.credit_logs enable row level security;
alter table public.contacts enable row level security;

-- video_accounts: KHÔNG cấp quyền cho anon/authenticated (chỉ service_role truy cập qua Worker)

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert with check (auth.uid() = id);

drop policy if exists "Users can manage own history" on public.render_history;
create policy "Users can manage own history" on public.render_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can manage own generation jobs" on public.generation_jobs;
create policy "Users can manage own generation jobs" on public.generation_jobs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can manage own payments" on public.payments;
create policy "Users can manage own payments" on public.payments for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "Users can view own credit logs" on public.credit_logs;
create policy "Users can view own credit logs" on public.credit_logs for select using (auth.uid() = user_id);

drop policy if exists "Anyone can submit contact" on public.contacts;
create policy "Anyone can submit contact" on public.contacts for insert with check (true);

drop policy if exists "Authenticated users can view contacts" on public.contacts;
create policy "Authenticated users can view contacts" on public.contacts for select using (auth.role() = 'authenticated');

-- =========================================================================
-- 10. STORAGE BUCKETS: assets (lưu kết quả lâu dài) & temp-cdn (ảnh input tạm)
-- =========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('assets', 'assets', true, 31457280, array['image/png', 'image/jpeg', 'image/webp']),
  ('temp-cdn', 'temp-cdn', true, 20971520, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Public read assets" on storage.objects;
create policy "Public read assets" on storage.objects for select using (bucket_id in ('assets', 'temp-cdn'));

drop policy if exists "Users upload own assets" on storage.objects;
create policy "Users upload own assets" on storage.objects for insert
with check (
  bucket_id in ('assets', 'temp-cdn')
  and auth.role() = 'authenticated'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "Users delete own assets" on storage.objects;
create policy "Users delete own assets" on storage.objects for delete
using (
  bucket_id in ('assets', 'temp-cdn')
  and auth.role() = 'authenticated'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- =========================================================================
-- 11. TRIGGER KHỞI TẠO HỒ SƠ MỚI + 60 CREDITS
-- =========================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, phone, avatar_url, credits, plan, expiry_date, provider)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1), 'KTS ArchiPics'),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    new.raw_user_meta_data->>'avatar_url',
    60,
    'Free',
    'Không giới hạn',
    coalesce(new.raw_app_meta_data->>'provider', 'supabase')
  )
  on conflict (id) do update set
    phone = coalesce(excluded.phone, public.profiles.phone),
    updated_at = now();

  insert into public.credit_logs (user_id, tool_id, action, cost)
  values (new.id, 'welcome', 'Tặng 60 Credits khởi tạo tài khoản mới', 60);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();
