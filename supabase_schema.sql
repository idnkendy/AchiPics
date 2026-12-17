-- =============================================================================
-- HỆ THỐNG TẠO ẢNH KIẾN TRÚC AI - ARCHIPICS AI
-- THIẾT KẾ CƠ SỞ DỮ LIỆU QUAN HỆ (POSTGRESQL / SUPABASE - CHUẨN 3NF)
-- =============================================================================
--
-- SƠ ĐỒ QUAN HỆ THỰC THỂ (ERD - HIỂN THỊ TRỰC QUAN TRONG SUPABASE VISUALIZER):
--
--   auth.users (1) ─────────── (1:1) ───────────▶ public.profiles
--                                                       │
--         ┌──────────────────────┬──────────────────────┼───────────────────────┐
--         │ (1:N)                │ (1:N)                │ (1:N)                 │ (1:N)
--         ▼                      ▼                      ▼                       ▼
--   public.credit_logs ◀──(1:N)─ public.generation_jobs ─(1:N)─▶ public.render_history   public.payments
--     │  ▲                          │                                                      │
--     └──┘ (Self-FK:                │ (N:1)                                                │ (N:1)
--      ref_usage_log_id)            ▼                                                      ▼
--                         public.video_accounts                                 public.subscription_plans
--
--   public.contacts (Bảng độc lập tiếp nhận yêu cầu liên hệ khách hàng / doanh nghiệp)
--
-- HƯỚNG DẪN CHẠY:
--   Copy toàn bộ nội dung file này -> Dán vào Supabase SQL Editor -> Nhấn RUN.
--   Script hỗ trợ chạy lại nhiều lần (Idempotent), tự động nâng cấp nếu DB đã có bảng cũ.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =============================================================================
-- PHẦN 1: ĐỊNH NGHĨA BẢNG & RÀNG BUỘC TOÀN VẸN (DDL - PK, FK, UNIQUE, CHECK)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1.1. Bảng danh mục gói dịch vụ (Master Table - Chuẩn hóa 3NF cho payments)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id              TEXT        NOT NULL,
  name            TEXT        NOT NULL,
  plan_label      TEXT        NOT NULL,
  price_vnd       NUMERIC     NOT NULL DEFAULT 0,
  credits         INTEGER     NOT NULL DEFAULT 0,
  duration_days   INTEGER, -- NULL = không giới hạn (gói Free)
  is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_subscription_plans            PRIMARY KEY (id),
  CONSTRAINT chk_subscription_plans_price     CHECK (price_vnd >= 0),
  CONSTRAINT chk_subscription_plans_credits   CHECK (credits >= 0),
  CONSTRAINT chk_subscription_plans_duration  CHECK (duration_days IS NULL OR duration_days > 0)
);

-- -----------------------------------------------------------------------------
-- 1.2. Bảng hồ sơ người dùng (Quan hệ 1:1 với auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id               UUID        NOT NULL,
  name             TEXT        DEFAULT 'KTS ArchiPics',
  email            TEXT,
  phone            TEXT,
  avatar_url       TEXT,
  credits          INTEGER     NOT NULL DEFAULT 60,
  plan             TEXT        NOT NULL DEFAULT 'Free',
  expiry_date      TEXT        DEFAULT 'Không giới hạn',
  subscription_end TIMESTAMPTZ,
  provider         TEXT        DEFAULT 'supabase',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_profiles             PRIMARY KEY (id),
  CONSTRAINT fk_profiles_auth_user   FOREIGN KEY (id)
                                     REFERENCES auth.users(id)
                                     ON DELETE CASCADE,
  CONSTRAINT chk_profiles_credits    CHECK (credits >= 0)
);

-- -----------------------------------------------------------------------------
-- 1.3. Bảng nhật ký giao dịch Credits (Quan hệ N:1 profiles + Self-FK hoàn tiền)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.credit_logs (
  id                UUID        NOT NULL DEFAULT gen_random_uuid(),
  user_id           UUID        NOT NULL,
  tool_id           TEXT        DEFAULT 'render',
  action            TEXT        NOT NULL,
  cost              INTEGER     NOT NULL, -- Âm (-) khi trừ xu, Dương (+) khi nạp/hoàn xu
  ref_usage_log_id  UUID,                 -- Khóa ngoại đệ quy trỏ tới dòng trừ xu gốc khi hoàn tiền
  refunded          BOOLEAN     NOT NULL DEFAULT FALSE,
  refunded_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_credit_logs                PRIMARY KEY (id),
  CONSTRAINT fk_credit_logs_profile        FOREIGN KEY (user_id)
                                           REFERENCES public.profiles(id)
                                           ON DELETE CASCADE,
  CONSTRAINT fk_credit_logs_ref_usage_log  FOREIGN KEY (ref_usage_log_id)
                                           REFERENCES public.credit_logs(id)
                                           ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 1.4. Bảng kho tài khoản Upstream AI Pool (Chỉ service_role được phép truy cập)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.video_accounts (
  id            TEXT        NOT NULL,
  access_token  TEXT        NOT NULL,
  auth_cookies  TEXT,
  project_id    TEXT,
  usage_count   INTEGER     NOT NULL DEFAULT 0,
  usage_limit   INTEGER     NOT NULL DEFAULT 50,
  is_active     BOOLEAN     NOT NULL DEFAULT TRUE,
  account_type  TEXT        NOT NULL DEFAULT 'image', -- 'image' | 'video' | 'all'
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_video_accounts              PRIMARY KEY (id),
  CONSTRAINT chk_video_accounts_usage_count CHECK (usage_count >= 0),
  CONSTRAINT chk_video_accounts_usage_limit CHECK (usage_limit > 0),
  CONSTRAINT chk_video_accounts_type        CHECK (account_type IN ('image', 'video', 'all'))
);

-- -----------------------------------------------------------------------------
-- 1.5. Bảng tiến trình tạo ảnh AI (N:1 profiles, N:1 credit_logs, N:1 video_accounts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.generation_jobs (
  id              UUID        NOT NULL DEFAULT gen_random_uuid(),
  user_id         UUID        NOT NULL,
  tool_id         TEXT        NOT NULL DEFAULT 'render',
  tool            TEXT        DEFAULT 'render',
  prompt          TEXT        NOT NULL,
  cost            INTEGER     NOT NULL DEFAULT 0,
  usage_log_id    UUID,
  account_id      TEXT,
  status          TEXT        NOT NULL DEFAULT 'processing', -- 'pending' | 'processing' | 'completed' | 'failed'
  result_url      TEXT,
  result_image    TEXT,
  original_image  TEXT,
  aspect_ratio    TEXT        DEFAULT '16:9',
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_generation_jobs               PRIMARY KEY (id),
  CONSTRAINT fk_generation_jobs_profile       FOREIGN KEY (user_id)
                                              REFERENCES public.profiles(id)
                                              ON DELETE CASCADE,
  CONSTRAINT fk_generation_jobs_usage_log     FOREIGN KEY (usage_log_id)
                                              REFERENCES public.credit_logs(id)
                                              ON DELETE SET NULL,
  CONSTRAINT fk_generation_jobs_video_account FOREIGN KEY (account_id)
                                              REFERENCES public.video_accounts(id)
                                              ON DELETE SET NULL,
  CONSTRAINT chk_generation_jobs_cost         CHECK (cost >= 0),
  CONSTRAINT chk_generation_jobs_status       CHECK (status IN ('pending', 'processing', 'completed', 'failed'))
);

-- -----------------------------------------------------------------------------
-- 1.6. Bảng lịch sử ảnh Render đã hoàn thành (N:1 profiles, N:1 generation_jobs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.render_history (
  id              TEXT        NOT NULL,
  user_id         UUID        NOT NULL,
  job_id          UUID,       -- Liên kết tùy chọn tới tiến trình tạo ảnh gốc
  tool            TEXT        NOT NULL,
  prompt          TEXT        NOT NULL,
  result_image    TEXT        NOT NULL,
  original_image  TEXT,
  aspect_ratio    TEXT        DEFAULT '16:9',
  is_favorite     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_render_history         PRIMARY KEY (id),
  CONSTRAINT fk_render_history_profile FOREIGN KEY (user_id)
                                       REFERENCES public.profiles(id)
                                       ON DELETE CASCADE,
  CONSTRAINT fk_render_history_job     FOREIGN KEY (job_id)
                                       REFERENCES public.generation_jobs(id)
                                       ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 1.7. Bảng đơn hàng thanh toán (N:1 profiles, N:1 subscription_plans)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id                TEXT        NOT NULL,
  user_id           UUID,
  plan_id           TEXT        NOT NULL,
  plan_name         TEXT        NOT NULL,
  amount            NUMERIC     NOT NULL,
  amount_formatted  TEXT,
  credits           INTEGER     NOT NULL,
  transfer_code     TEXT        NOT NULL,
  status            TEXT        NOT NULL DEFAULT 'pending', -- 'pending' | 'completed' | 'failed' | 'cancelled'
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_payments                     PRIMARY KEY (id),
  CONSTRAINT uq_payments_transfer_code       UNIQUE (transfer_code),
  CONSTRAINT fk_payments_profile             FOREIGN KEY (user_id)
                                             REFERENCES public.profiles(id)
                                             ON DELETE SET NULL,
  CONSTRAINT fk_payments_subscription_plan   FOREIGN KEY (plan_id)
                                             REFERENCES public.subscription_plans(id)
                                             ON DELETE RESTRICT,
  CONSTRAINT chk_payments_amount             CHECK (amount > 0),
  CONSTRAINT chk_payments_credits            CHECK (credits > 0),
  CONSTRAINT chk_payments_status             CHECK (status IN ('pending', 'completed', 'failed', 'cancelled'))
);

-- -----------------------------------------------------------------------------
-- 1.8. Bảng tiếp nhận liên hệ khách hàng / doanh nghiệp
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contacts (
  id          TEXT        NOT NULL,
  name        TEXT        NOT NULL,
  email       TEXT        NOT NULL,
  phone       TEXT,
  company     TEXT,
  message     TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pk_contacts PRIMARY KEY (id)
);

-- =============================================================================
-- PHẦN 2: DỮ LIỆU DANH MỤC GÓI CƯỚC CHUẨN (SEED DATA - CHẠY TRƯỚC KHI GẮN FK)
-- =============================================================================
INSERT INTO public.subscription_plans (id, name, plan_label, price_vnd, credits, duration_days, is_active)
VALUES
  ('free',    'Gói Miễn Phí',       'Free',    0,       60,    NULL, TRUE),
  ('starter', 'Gói Starter',        'Starter', 299000,  3000,  30,   TRUE),
  ('pro',     'Gói Pro Studio',     'Pro',     599000,  7000,  30,   TRUE),
  ('ultra',   'Gói Ultra Enterprise','Ultra',  1999000, 25000, 30,   TRUE)
  ('pro',     'Gói Pro Studio',     'Pro',     599000,  7000,  90,   TRUE),
  ('ultra',   'Gói Ultra Enterprise','Ultra',  1999000, 25000, 180,  TRUE)
ON CONFLICT (id) DO UPDATE SET
  name          = EXCLUDED.name,
  plan_label    = EXCLUDED.plan_label,
  price_vnd     = EXCLUDED.price_vnd,
  credits       = EXCLUDED.credits,
  duration_days = EXCLUDED.duration_days,
  is_active     = EXCLUDED.is_active;

-- =============================================================================
-- PHẦN 3: NÂNG CẤP & ĐỒNG BỘ KHÓA NGOẠI AN TOÀN CHO CSDL ĐÃ TỒN TẠI (MIGRATION)
-- =============================================================================
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS subscription_end TIMESTAMPTZ;
ALTER TABLE public.profiles ALTER COLUMN credits SET DEFAULT 60;
ALTER TABLE public.profiles ALTER COLUMN plan SET DEFAULT 'Free';

ALTER TABLE public.credit_logs ADD COLUMN IF NOT EXISTS tool_id TEXT DEFAULT 'render';
ALTER TABLE public.credit_logs ADD COLUMN IF NOT EXISTS ref_usage_log_id UUID;
ALTER TABLE public.credit_logs ADD COLUMN IF NOT EXISTS refunded BOOLEAN DEFAULT FALSE NOT NULL;
ALTER TABLE public.credit_logs ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ;

ALTER TABLE public.generation_jobs ADD COLUMN IF NOT EXISTS tool_id TEXT DEFAULT 'render';
ALTER TABLE public.generation_jobs ADD COLUMN IF NOT EXISTS cost INTEGER DEFAULT 0 NOT NULL;
ALTER TABLE public.generation_jobs ADD COLUMN IF NOT EXISTS usage_log_id UUID;
ALTER TABLE public.generation_jobs ADD COLUMN IF NOT EXISTS account_id TEXT;
ALTER TABLE public.generation_jobs ADD COLUMN IF NOT EXISTS result_url TEXT;
ALTER TABLE public.generation_jobs ALTER COLUMN tool DROP NOT NULL;
ALTER TABLE public.generation_jobs ALTER COLUMN tool SET DEFAULT 'render';

DO $$
DECLARE
  v_jobs_id_type TEXT;
BEGIN
  -- Kiểm tra kiểu dữ liệu hiện tại của generation_jobs.id (text nếu nâng cấp từ DB cũ, uuid nếu tạo mới)
  SELECT data_type INTO v_jobs_id_type
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name   = 'generation_jobs'
    AND column_name  = 'id';

  IF v_jobs_id_type = 'text' THEN
    EXECUTE 'ALTER TABLE public.generation_jobs ALTER COLUMN id SET DEFAULT gen_random_uuid()::text';
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'render_history' AND column_name = 'job_id'
    ) THEN
      EXECUTE 'ALTER TABLE public.render_history ADD COLUMN job_id TEXT';
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'render_history' AND column_name = 'job_id'
    ) THEN
      EXECUTE 'ALTER TABLE public.render_history ADD COLUMN job_id UUID';
    END IF;
  END IF;

  -- Dọn các khóa ngoại vô danh trỏ trực tiếp sang auth.users để nối chuẩn qua public.profiles (đẹp sơ đồ ERD)
  ALTER TABLE public.credit_logs     DROP CONSTRAINT IF EXISTS credit_logs_user_id_fkey;
  ALTER TABLE public.generation_jobs DROP CONSTRAINT IF EXISTS generation_jobs_user_id_fkey;
  ALTER TABLE public.render_history  DROP CONSTRAINT IF EXISTS render_history_user_id_fkey;
  ALTER TABLE public.payments        DROP CONSTRAINT IF EXISTS payments_user_id_fkey;

  -- Bổ sung đầy đủ các khóa ngoại đặt tên chuẩn (fk_...) nếu chưa có
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_credit_logs_profile') THEN
    ALTER TABLE public.credit_logs
      ADD CONSTRAINT fk_credit_logs_profile
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_credit_logs_ref_usage_log') THEN
    ALTER TABLE public.credit_logs
      ADD CONSTRAINT fk_credit_logs_ref_usage_log
      FOREIGN KEY (ref_usage_log_id) REFERENCES public.credit_logs(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_generation_jobs_profile') THEN
    ALTER TABLE public.generation_jobs
      ADD CONSTRAINT fk_generation_jobs_profile
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_generation_jobs_usage_log') THEN
    ALTER TABLE public.generation_jobs
      ADD CONSTRAINT fk_generation_jobs_usage_log
      FOREIGN KEY (usage_log_id) REFERENCES public.credit_logs(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_generation_jobs_video_account') THEN
    ALTER TABLE public.generation_jobs
      ADD CONSTRAINT fk_generation_jobs_video_account
      FOREIGN KEY (account_id) REFERENCES public.video_accounts(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_render_history_profile') THEN
    ALTER TABLE public.render_history
      ADD CONSTRAINT fk_render_history_profile
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_render_history_job') THEN
    ALTER TABLE public.render_history
      ADD CONSTRAINT fk_render_history_job
      FOREIGN KEY (job_id) REFERENCES public.generation_jobs(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_payments_profile') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT fk_payments_profile
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_payments_subscription_plan') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT fk_payments_subscription_plan
      FOREIGN KEY (plan_id) REFERENCES public.subscription_plans(id) ON DELETE RESTRICT;
  END IF;

  -- Bổ sung các ràng buộc CHECK / UNIQUE chuẩn nếu bảng đã tồn tại từ trước
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_credits') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_credits CHECK (credits >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_generation_jobs_cost') THEN
    ALTER TABLE public.generation_jobs ADD CONSTRAINT chk_generation_jobs_cost CHECK (cost >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_generation_jobs_status') THEN
    ALTER TABLE public.generation_jobs
      ADD CONSTRAINT chk_generation_jobs_status
      CHECK (status IN ('pending', 'processing', 'completed', 'failed'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_amount') THEN
    ALTER TABLE public.payments ADD CONSTRAINT chk_payments_amount CHECK (amount > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_credits') THEN
    ALTER TABLE public.payments ADD CONSTRAINT chk_payments_credits CHECK (credits > 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_status') THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT chk_payments_status
      CHECK (status IN ('pending', 'completed', 'failed', 'cancelled'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_payments_transfer_code') THEN
    ALTER TABLE public.payments ADD CONSTRAINT uq_payments_transfer_code UNIQUE (transfer_code);
  END IF;
END $$;

-- =============================================================================
-- PHẦN 4: CHỈ MỤC TỐI ƯU TRUY VẤN (INDEXES)
-- =============================================================================
CREATE INDEX IF NOT EXISTS idx_credit_logs_user_created       ON public.credit_logs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_logs_ref_usage          ON public.credit_logs(ref_usage_log_id);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_user_status    ON public.generation_jobs(user_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_status_updated ON public.generation_jobs(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_account_id     ON public.generation_jobs(account_id);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_usage_log_id   ON public.generation_jobs(usage_log_id);
CREATE INDEX IF NOT EXISTS idx_video_accounts_active_usage    ON public.video_accounts(is_active, usage_count);
CREATE INDEX IF NOT EXISTS idx_render_history_user_created    ON public.render_history(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_render_history_job_id          ON public.render_history(job_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_created          ON public.payments(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_plan_id               ON public.payments(plan_id);

-- =============================================================================
-- PHẦN 5: TỪ ĐIỂN DỮ LIỆU (POSTGRESQL COMMENTS ON TABLES & COLUMNS)
-- =============================================================================
COMMENT ON TABLE  public.subscription_plans            IS 'Danh mục các gói dịch vụ & định mức Credits (chuẩn hóa 3NF).';
COMMENT ON TABLE  public.profiles                      IS 'Hồ sơ người dùng, số dư Credits và thời hạn gói dịch vụ (1:1 với auth.users).';
COMMENT ON TABLE  public.credit_logs                   IS 'Sổ cái giao dịch trừ/cộng/hoàn Credits, hỗ trợ truy vết hoàn tiền chống trùng lặp.';
COMMENT ON TABLE  public.video_accounts                IS 'Kho tài khoản Upstream AI phục vụ xoay vòng tải (Account Pool Rotation).';
COMMENT ON TABLE  public.generation_jobs               IS 'Quản lý vòng đời tác vụ tạo ảnh AI (pending -> processing -> completed/failed).';
COMMENT ON TABLE  public.render_history                IS 'Thư viện lưu trữ kết quả ảnh kiến trúc đã render thành công của người dùng.';
COMMENT ON TABLE  public.payments                      IS 'Đơn hàng thanh toán VietQR nạp Credits và nâng cấp gói dịch vụ.';
COMMENT ON TABLE  public.contacts                      IS 'Yêu cầu tư vấn và liên hệ từ khách hàng / doanh nghiệp.';

COMMENT ON COLUMN public.credit_logs.ref_usage_log_id  IS 'Khóa ngoại đệ quy trỏ về dòng trừ xu gốc để ngăn hoàn tiền 2 lần.';
COMMENT ON COLUMN public.generation_jobs.usage_log_id  IS 'Khóa ngoại liên kết giao dịch đã thanh toán trong credit_logs.';
COMMENT ON COLUMN public.generation_jobs.account_id    IS 'Khóa ngoại ghi nhận tài khoản Upstream trong video_accounts đã xử lý job.';
COMMENT ON COLUMN public.payments.plan_id              IS 'Khóa ngoại tham chiếu tới gói dịch vụ trong bảng subscription_plans.';

-- =============================================================================
-- PHẦN 6: STORED FUNCTIONS / RPC NGHIỆP VỤ (ATOMIC TRANSACTIONS)
-- =============================================================================

-- 6.1. Trừ Credits an toàn có khóa dòng (SELECT ... FOR UPDATE) & ghi sổ cái
CREATE OR REPLACE FUNCTION public.deduct_credits(
  p_user_id UUID,
  p_amount  INTEGER,
  p_reason  TEXT DEFAULT 'AI Image Generation',
  p_tool_id TEXT DEFAULT 'render'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_credits INTEGER;
  v_new_credits     INTEGER;
  v_usage_log_id    UUID;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'INVALID_AMOUNT');
  END IF;

  SELECT credits INTO v_current_credits
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'PROFILE_NOT_FOUND');
  END IF;

  IF COALESCE(v_current_credits, 0) < p_amount THEN
    RETURN jsonb_build_object(
      'success', FALSE,
      'error',   'INSUFFICIENT_CREDITS',
      'credits', COALESCE(v_current_credits, 0)
    );
  END IF;

  v_new_credits := v_current_credits - p_amount;

  UPDATE public.profiles
  SET credits = v_new_credits, updated_at = NOW()
  WHERE id = p_user_id;

  INSERT INTO public.credit_logs (user_id, tool_id, action, cost)
  VALUES (p_user_id, COALESCE(p_tool_id, 'render'), COALESCE(p_reason, 'AI Image Generation'), -p_amount)
  RETURNING id INTO v_usage_log_id;

  RETURN jsonb_build_object(
    'success',      TRUE,
    'usage_log_id', v_usage_log_id,
    'credits',      v_new_credits,
    'deducted',     p_amount
  );
END;
$$;

-- 6.2. Hoàn Credits chống hoàn trùng (Idempotent Refund theo usage_log_id)
CREATE OR REPLACE FUNCTION public.refund_credits(
  p_user_id      UUID,
  p_amount       INTEGER,
  p_usage_log_id UUID DEFAULT NULL,
  p_reason       TEXT DEFAULT 'Refund failed generation'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_credits      INTEGER;
  v_refund_log_id    UUID;
  v_already_refunded BOOLEAN;
  v_original_cost    INTEGER;
  v_effective_refund INTEGER;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'INVALID_REFUND_AMOUNT');
  END IF;

  v_effective_refund := p_amount;

  IF p_usage_log_id IS NOT NULL THEN
    SELECT refunded, cost INTO v_already_refunded, v_original_cost
    FROM public.credit_logs
    WHERE id = p_usage_log_id AND user_id = p_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', FALSE, 'error', 'USAGE_LOG_NOT_FOUND');
    END IF;

    IF v_already_refunded = TRUE THEN
      SELECT credits INTO v_new_credits FROM public.profiles WHERE id = p_user_id;
      RETURN jsonb_build_object(
        'success',          TRUE,
        'already_refunded', TRUE,
        'usage_log_id',     p_usage_log_id,
        'credits',          COALESCE(v_new_credits, 0)
      );
    END IF;

    IF v_original_cost IS NOT NULL AND v_original_cost < 0 THEN
      v_effective_refund := LEAST(p_amount, ABS(v_original_cost));
    END IF;

    UPDATE public.credit_logs
    SET refunded = TRUE, refunded_at = NOW()
    WHERE id = p_usage_log_id;
  END IF;

  UPDATE public.profiles
  SET credits = COALESCE(credits, 0) + v_effective_refund, updated_at = NOW()
  WHERE id = p_user_id
  RETURNING credits INTO v_new_credits;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'PROFILE_NOT_FOUND');
  END IF;

  INSERT INTO public.credit_logs (user_id, tool_id, action, cost, ref_usage_log_id)
  VALUES (p_user_id, 'refund', COALESCE(p_reason, 'Refund failed generation'), v_effective_refund, p_usage_log_id)
  RETURNING id INTO v_refund_log_id;

  RETURN jsonb_build_object(
    'success',               TRUE,
    'already_refunded',      FALSE,
    'usage_log_id',          v_refund_log_id,
    'original_usage_log_id', p_usage_log_id,
    'credits',               v_new_credits,
    'refunded',              v_effective_refund
  );
END;
$$;

-- 6.3. Tăng và Reset bộ đếm lượt dùng cho Account Pool Rotation
CREATE OR REPLACE FUNCTION public.increment_video_account_usage(p_account_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.video_accounts
  SET usage_count = COALESCE(usage_count, 0) + 1,
      updated_at  = NOW()
  WHERE id = p_account_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reset_video_account_usage()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.video_accounts
  SET usage_count = 0,
      updated_at  = NOW()
  WHERE is_active = TRUE;
END;
$$;

-- Phân quyền thực thi RPC nghiêm ngặt: chỉ cho phép service_role (Backend Worker)
REVOKE ALL ON FUNCTION public.deduct_credits(UUID, INTEGER, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.refund_credits(UUID, INTEGER, UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.increment_video_account_usage(TEXT)       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_video_account_usage()               FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.deduct_credits(UUID, INTEGER, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_credits(UUID, INTEGER, UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_video_account_usage(TEXT)       TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_video_account_usage()               TO service_role;

-- =============================================================================
-- PHẦN 7: TRIGGERS TỰ ĐỘNG HÓA & BẢO VỆ TOÀN VẸN NGHIỆP VỤ
-- =============================================================================

-- 7.1. Trigger tự động cập nhật cột updated_at mỗi khi sửa bản ghi
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at        ON public.profiles;
DROP TRIGGER IF EXISTS trg_generation_jobs_updated_at ON public.generation_jobs;
DROP TRIGGER IF EXISTS trg_video_accounts_updated_at  ON public.video_accounts;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.set_updated_at();

CREATE TRIGGER trg_generation_jobs_updated_at
  BEFORE UPDATE ON public.generation_jobs
  FOR EACH ROW EXECUTE PROCEDURE public.set_updated_at();

CREATE TRIGGER trg_video_accounts_updated_at
  BEFORE UPDATE ON public.video_accounts
  FOR EACH ROW EXECUTE PROCEDURE public.set_updated_at();

-- 7.2. Trigger bảo vệ cột tài chính trên profiles (chặn client tự sửa credits/plan)
CREATE OR REPLACE FUNCTION public.protect_profile_billing_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF CURRENT_USER IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.credits          := 60;
      NEW.plan             := 'Free';
      NEW.expiry_date      := 'Không giới hạn';
      NEW.subscription_end := NULL;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.credits          := OLD.credits;
      NEW.plan             := OLD.plan;
      NEW.expiry_date      := OLD.expiry_date;
      NEW.subscription_end := OLD.subscription_end;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_billing ON public.profiles;
CREATE TRIGGER trg_protect_profile_billing
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.protect_profile_billing_columns();

-- 7.3. Trigger kiểm chứng usage_log_id & cost trên generation_jobs
CREATE OR REPLACE FUNCTION public.protect_generation_job_billing()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_log_cost INTEGER;
BEGIN
  IF CURRENT_USER IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.usage_log_id IS NOT NULL THEN
        SELECT cost INTO v_log_cost
        FROM public.credit_logs
        WHERE id = NEW.usage_log_id AND user_id = NEW.user_id AND cost < 0;

        IF NOT FOUND THEN
          NEW.usage_log_id := NULL;
          NEW.cost         := 0;
        ELSE
          NEW.cost := ABS(v_log_cost);
        END IF;
      ELSE
        NEW.cost := 0;
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.cost         := OLD.cost;
      NEW.usage_log_id := OLD.usage_log_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_generation_job_billing ON public.generation_jobs;
CREATE TRIGGER trg_protect_generation_job_billing
  BEFORE INSERT OR UPDATE ON public.generation_jobs
  FOR EACH ROW EXECUTE PROCEDURE public.protect_generation_job_billing();

-- 7.4. Trigger khởi tạo hồ sơ mới + tặng 60 Credits khi đăng ký Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row_count INTEGER := 0;
BEGIN
  INSERT INTO public.profiles (id, name, email, phone, avatar_url, credits, plan, expiry_date, provider)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1), 'KTS ArchiPics'),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'phone', ''),
    NEW.raw_user_meta_data->>'avatar_url',
    60,
    'Free',
    'Không giới hạn',
    COALESCE(NEW.raw_app_meta_data->>'provider', 'supabase')
  )
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_row_count = ROW_COUNT;

  IF v_row_count > 0 THEN
    INSERT INTO public.credit_logs (user_id, tool_id, action, cost)
    VALUES (NEW.id, 'welcome', 'Tặng 60 Credits khởi tạo tài khoản mới', 60);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- 7.5. Trigger ép giá trị đơn hàng thanh toán từ subscription_plans & chặn client tự sửa payments
CREATE OR REPLACE FUNCTION public.protect_payment_order_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan RECORD;
BEGIN
  IF CURRENT_USER IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      SELECT name, price_vnd, credits
      INTO v_plan
      FROM public.subscription_plans
      WHERE id = NEW.plan_id
        AND is_active = TRUE
        AND price_vnd > 0;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'INVALID_PAYMENT_PLAN';
      END IF;

      NEW.plan_name        := v_plan.name;
      NEW.amount           := v_plan.price_vnd;
      NEW.amount_formatted := REPLACE(TRIM(to_char(v_plan.price_vnd, '999,999,999')), ',', '.') || ' đ';
      NEW.credits          := v_plan.credits;
      NEW.status           := 'pending';
    ELSIF TG_OP = 'UPDATE' THEN
      RAISE EXCEPTION 'PAYMENTS_UPDATE_FORBIDDEN';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_payment_order ON public.payments;
CREATE TRIGGER trg_protect_payment_order
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW EXECUTE PROCEDURE public.protect_payment_order_integrity();

-- =============================================================================
-- PHẦN 8: VIEW BÁO CÁO THỐNG KÊ NGƯỜI DÙNG (TÔN TRỌNG RLS VỚI SECURITY INVOKER)
-- =============================================================================
CREATE OR REPLACE VIEW public.v_user_generation_summary
WITH (security_invoker = true)
AS
SELECT
  p.id                                                            AS user_id,
  p.name                                                          AS full_name,
  p.email,
  p.plan,
  p.credits                                                       AS current_credits,
  COUNT(j.id)                                                     AS total_jobs,
  COUNT(j.id) FILTER (WHERE j.status = 'completed')               AS completed_jobs,
  COUNT(j.id) FILTER (WHERE j.status = 'failed')                  AS failed_jobs,
  COALESCE(SUM(j.cost) FILTER (WHERE j.status = 'completed'), 0)  AS total_credits_spent,
  MAX(j.created_at)                                               AS last_generated_at
FROM public.profiles p
LEFT JOIN public.generation_jobs j ON j.user_id = p.id
GROUP BY p.id, p.name, p.email, p.plan, p.credits;

COMMENT ON VIEW public.v_user_generation_summary IS 'Thống kê tổng số lần tạo ảnh, tỉ lệ thành công và tổng xu đã chi của từng người dùng.';

-- =============================================================================
-- PHẦN 9: BẢO MẬT ROW LEVEL SECURITY (RLS) & SUPABASE STORAGE BUCKETS
-- =============================================================================
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_logs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_accounts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generation_jobs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.render_history     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts           ENABLE ROW LEVEL SECURITY;

-- video_accounts: Không mở policy cho anon/authenticated (chỉ service_role truy cập)

-- subscription_plans: Công khai đọc danh sách gói đang hoạt động
DROP POLICY IF EXISTS "Public can view active plans" ON public.subscription_plans;
CREATE POLICY "Public can view active plans" ON public.subscription_plans
  FOR SELECT USING (is_active = TRUE);

-- profiles
DROP POLICY IF EXISTS "Users can view own profile"   ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;

CREATE POLICY "Users can view own profile"   ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);

-- render_history
DROP POLICY IF EXISTS "Users can manage own history" ON public.render_history;
CREATE POLICY "Users can manage own history" ON public.render_history
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- generation_jobs
DROP POLICY IF EXISTS "Users can manage own generation jobs" ON public.generation_jobs;
CREATE POLICY "Users can manage own generation jobs" ON public.generation_jobs
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- payments (chỉ xem đơn của mình và tạo đơn pending; xác nhận thanh toán do server xử lý)
DROP POLICY IF EXISTS "Users can manage own payments"         ON public.payments;
DROP POLICY IF EXISTS "Users can view own payments"           ON public.payments;
DROP POLICY IF EXISTS "Users can create own pending payments" ON public.payments;

CREATE POLICY "Users can view own payments" ON public.payments
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create own pending payments" ON public.payments
  FOR INSERT WITH CHECK (auth.uid() = user_id AND status = 'pending');

-- credit_logs (chỉ đọc nhật ký của chính mình)
DROP POLICY IF EXISTS "Users can manage own credit logs" ON public.credit_logs;
DROP POLICY IF EXISTS "Users can view own credit logs"   ON public.credit_logs;
CREATE POLICY "Users can view own credit logs" ON public.credit_logs
  FOR SELECT USING (auth.uid() = user_id);

-- contacts (cho phép gửi form liên hệ; chỉ admin/service_role được đọc)
DROP POLICY IF EXISTS "Anyone can submit contact"          ON public.contacts;
DROP POLICY IF EXISTS "Authenticated users can view contacts" ON public.contacts;
CREATE POLICY "Anyone can submit contact" ON public.contacts
  FOR INSERT WITH CHECK (TRUE);

-- Storage Buckets: assets (30MB) & temp-cdn (20MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('assets',   'assets',   TRUE, 31457280, ARRAY['image/png', 'image/jpeg', 'image/webp']),
  ('temp-cdn', 'temp-cdn', TRUE, 20971520, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read assets"       ON storage.objects;
DROP POLICY IF EXISTS "Users upload own assets"  ON storage.objects;
DROP POLICY IF EXISTS "Users update own assets"  ON storage.objects;
DROP POLICY IF EXISTS "Users delete own assets"  ON storage.objects;

CREATE POLICY "Public read assets" ON storage.objects
  FOR SELECT USING (bucket_id IN ('assets', 'temp-cdn'));

CREATE POLICY "Users upload own assets" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id IN ('assets', 'temp-cdn')
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

CREATE POLICY "Users update own assets" ON storage.objects
  FOR UPDATE USING (
    bucket_id IN ('assets', 'temp-cdn')
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  ) WITH CHECK (
    bucket_id IN ('assets', 'temp-cdn')
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

CREATE POLICY "Users delete own assets" ON storage.objects
  FOR DELETE USING (
    bucket_id IN ('assets', 'temp-cdn')
    AND auth.role() = 'authenticated'
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

-- Bật Supabase Realtime cho bảng payments để trang /payment nhận cập nhật tức thì
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'payments'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payments;
  END IF;
END $$;

-- Làm mới Schema Cache của Supabase PostgREST ngay sau khi chạy
NOTIFY pgrst, 'reload schema';
