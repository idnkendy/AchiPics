import { createClient, SupabaseClient, Session, User } from '@supabase/supabase-js';
import { HistoryItem, GenerationJobItem } from '../types';

const STORAGE_KEY_URL = 'archipics_supabase_url';
const STORAGE_KEY_ANON = 'archipics_supabase_anon_key';

// Read from env or local storage
const getInitialUrl = (): string => {
  const envUrl = import.meta.env.VITE_SUPABASE_URL;
  if (
    envUrl &&
    typeof envUrl === 'string' &&
    envUrl.startsWith('http') &&
    envUrl !== 'https://your-project-id.supabase.co'
  ) {
    return envUrl;
  }
  return localStorage.getItem(STORAGE_KEY_URL) || '';
};

const getInitialAnonKey = (): string => {
  const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (
    envKey &&
    typeof envKey === 'string' &&
    envKey.length > 20 &&
    envKey !== 'your-anon-public-api-key'
  ) {
    return envKey;
  }
  return localStorage.getItem(STORAGE_KEY_ANON) || '';
};

let supabaseInstance: SupabaseClient | null = null;

export const initSupabaseClient = (customUrl?: string, customKey?: string): SupabaseClient | null => {
  const url = customUrl || getInitialUrl();
  const key = customKey || getInitialAnonKey();

  if (!url || !key) {
    supabaseInstance = null;
    return null;
  }

  try {
    supabaseInstance = createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
    return supabaseInstance;
  } catch (err) {
    console.error('Failed to initialize Supabase client:', err);
    supabaseInstance = null;
    return null;
  }
};

// Initialize immediately on module load if env or localStorage exists
initSupabaseClient();

let backendFetchPromise: Promise<{ url: string; anonKey: string } | null> | null = null;

export const fetchBackendConfigOnce = async (): Promise<{ url: string; anonKey: string } | null> => {
  if (backendFetchPromise) return backendFetchPromise;
  backendFetchPromise = (async () => {
    if (typeof window === 'undefined') return null;
    try {
      const res = await fetch('/api/supabase/status');
      const data = await res.json();
      if (data?.ok && data?.url && data?.anonKey) {
        localStorage.setItem(STORAGE_KEY_URL, data.url);
        localStorage.setItem(STORAGE_KEY_ANON, data.anonKey);
        initSupabaseClient(data.url, data.anonKey);
        return { url: data.url, anonKey: data.anonKey };
      }
    } catch {
      // silent fail
    }
    return null;
  })();
  return backendFetchPromise;
};

// Auto fetch backend config if not yet configured
if (!supabaseInstance && typeof window !== 'undefined') {
  fetchBackendConfigOnce();
}

export const getSupabaseClient = (): SupabaseClient | null => {
  if (!supabaseInstance) {
    supabaseInstance = initSupabaseClient();
  }
  return supabaseInstance;
};

export const getSupabaseConfig = () => {
  const url = getInitialUrl();
  const key = getInitialAnonKey();
  const isEnv = Boolean(
    import.meta.env.VITE_SUPABASE_URL &&
      import.meta.env.VITE_SUPABASE_URL !== 'https://your-project-id.supabase.co' &&
      import.meta.env.VITE_SUPABASE_ANON_KEY
  );
  return {
    url,
    anonKey: key,
    isConfigured: Boolean(url && key),
    isEnv,
  };
};

// ─── Backend API Helper (Kết nối tới api/index.js) ──────────────────────────

export const apiRequest = async <T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> => {
  const config = getSupabaseConfig();
  const session = await getCurrentSession();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (config.url) {
    headers['x-supabase-url'] = config.url;
  }
  if (config.anonKey) {
    headers['x-supabase-anon-key'] = config.anonKey;
  }
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }

  const response = await fetch(endpoint, {
    ...options,
    headers,
  });

  const data = await response.json();
  if (!response.ok || data?.ok === false) {
    throw new Error(data?.error || data?.message || `Lỗi kết nối API (${response.status})`);
  }
  return data as T;
};

export const saveSupabaseConfig = (url: string, anonKey: string): boolean => {
  try {
    const cleanUrl = url.trim();
    const cleanKey = anonKey.trim();

    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) {
      throw new Error('Supabase URL phải bắt đầu bằng https://');
    }
    if (cleanKey.length < 20) {
      throw new Error('Supabase Anon Key không hợp lệ');
    }

    localStorage.setItem(STORAGE_KEY_URL, cleanUrl);
    localStorage.setItem(STORAGE_KEY_ANON, cleanKey);
    initSupabaseClient(cleanUrl, cleanKey);

    // Đồng bộ cấu hình xuống Back-end (/api/index.js)
    apiRequest('/api/supabase/config', {
      method: 'POST',
      body: JSON.stringify({ url: cleanUrl, anonKey: cleanKey }),
    }).catch((err) => {
      console.warn('Sync Supabase config to backend notice:', err);
    });

    return true;
  } catch (error) {
    console.error('Save Supabase config error:', error);
    throw error;
  }
};

export const clearSupabaseConfig = () => {
  localStorage.removeItem(STORAGE_KEY_URL);
  localStorage.removeItem(STORAGE_KEY_ANON);
  supabaseInstance = null;

  apiRequest('/api/supabase/config', {
    method: 'DELETE',
  }).catch(() => {});
};

export const checkBackendSupabaseStatus = async () => {
  try {
    return await apiRequest<{
      ok: boolean;
      connected: boolean;
      isConfigured: boolean;
      url?: string;
      tablesReady?: boolean;
      tableNotice?: string;
      latencyMs?: number;
      message?: string;
    }>('/api/supabase/status');
  } catch (err: any) {
    return {
      ok: false,
      connected: false,
      isConfigured: false,
      message: err.message || 'Không thể kết nối tới Back-end API.',
    };
  }
};

export const fetchSupabaseSchemaSql = async (): Promise<string> => {
  const res = await apiRequest<{ ok: boolean; sql: string }>('/api/supabase/schema');
  return res.sql;
};

// ─── Authentication Operations (Client + Backend Sync) ───────────────────────

export const signInWithEmail = async (email: string, password: string) => {
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    apiRequest('/api/auth/me').catch(() => {});
    return data;
  }

  // Fallback trực tiếp qua Back-end API (/api/auth/login)
  const res = await apiRequest<{ ok: boolean; user: any; session: any; profile: any }>(
    '/api/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }
  );
  return { user: res.user, session: res.session };
};

export const signUpWithEmail = async (
  email: string,
  password: string,
  fullName?: string,
  phone?: string
) => {
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName || 'KTS ArchiPics',
          phone: phone || '',
        },
      },
    });
    if (error) throw error;
    if (data.session) {
      apiRequest('/api/auth/me').catch(() => {});
    }
    return data;
  }

  // Fallback trực tiếp qua Back-end API (/api/auth/register)
  const res = await apiRequest<{ ok: boolean; user: any; session: any; profile: any }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: JSON.stringify({ email, password, name: fullName, phone }),
    }
  );
  return { user: res.user, session: res.session };
};

export const signInWithMagicLink = async (email: string) => {
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    return data;
  }

  // Fallback trực tiếp qua Back-end API (/api/auth/magic-link)
  const res = await apiRequest<{ ok: boolean; data: any }>('/api/auth/magic-link', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return res.data;
};

export const signInWithOAuth = async (provider: 'google' | 'github') => {
  const client = getSupabaseClient();
  if (client) {
    const { data, error } = await client.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    return data;
  }

  // Fallback trực tiếp qua Back-end API (/api/auth/oauth)
  const res = await apiRequest<{ ok: boolean; url: string }>('/api/auth/oauth', {
    method: 'POST',
    body: JSON.stringify({ provider }),
  });
  if (res.url) {
    window.location.href = res.url;
  }
  return res;
};

export const signOutSupabase = async () => {
  let client = getSupabaseClient();
  if (client) {
    try {
      await client.auth.signOut();
    } catch (err) {
      console.error('Error signing out of Supabase:', err);
    }
  }
  // Remove any remaining Supabase auth tokens in localStorage for clean logout
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('sb-') || key.includes('supabase.auth.token'))) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore
  }
  apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
};

export const getCurrentSession = async (): Promise<Session | null> => {
  let client = getSupabaseClient();
  if (!client) {
    await fetchBackendConfigOnce();
    client = getSupabaseClient();
  }
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) return null;
    return data.session;
  } catch {
    return null;
  }
};

export const onSupabaseAuthStateChange = (
  callback: (session: Session | null, user: User | null) => void
) => {
  let activeSub: { unsubscribe: () => void } | null = null;

  const attachListener = (c: SupabaseClient) => {
    const {
      data: { subscription },
    } = c.auth.onAuthStateChange((_event, session) => {
      callback(session, session?.user || null);
    });
    activeSub = subscription;
  };

  const client = getSupabaseClient();
  if (client) {
    attachListener(client);
  } else {
    fetchBackendConfigOnce().then(() => {
      const c = getSupabaseClient();
      if (c) attachListener(c);
    });
  }

  return () => {
    activeSub?.unsubscribe();
  };
};

// ─── Hồ sơ & số dư Credits (đọc trực tiếp bảng profiles như Opzen) ─────────────
export interface OwnProfileRow {
  credits: number | null;
  plan: string | null;
  expiry_date: string | null;
  phone: string | null;
  name: string | null;
  avatar_url: string | null;
}

/**
 * Đọc hồ sơ của chính người dùng trực tiếp từ Supabase (RLS: chỉ thấy dòng của mình).
 * Không phụ thuộc Express `/api/auth/me` (không tồn tại trên Cloudflare Pages).
 * Trả về null nếu chưa đăng nhập hoặc không đọc được.
 */
export const fetchOwnProfile = async (): Promise<OwnProfileRow | null> => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (client && session?.user?.id) {
    const { data, error } = await client
      .from('profiles')
      .select('credits, plan, expiry_date, phone, name, avatar_url')
      .eq('id', session.user.id)
      .maybeSingle();
    if (!error && data) return data as OwnProfileRow;
  }
  // Fallback khi chạy local với Express
  try {
    const meRes = await apiRequest<{ ok: boolean; profile?: OwnProfileRow }>('/api/auth/me');
    return meRes?.profile || null;
  } catch {
    return null;
  }
};

// ─── Data Sync Operations with api/index.js ──────────────────────────────────

export const apiDeductCredits = async (userId: string, amount: number, action?: string) => {
  return apiRequest<{ ok: boolean; credits: number; deducted: number }>('/api/user/credits/deduct', {
    method: 'POST',
    body: JSON.stringify({ userId, amount, action }),
  });
};

export const apiAddCredits = async (userId: string, amount: number, reason?: string, plan?: string) => {
  return apiRequest<{ ok: boolean; credits: number; added: number }>('/api/user/credits/add', {
    method: 'POST',
    body: JSON.stringify({ userId, amount, reason, plan }),
  });
};

const mapRenderHistoryRow = (row: any): HistoryItem => ({
  id: String(row.id),
  jobId: row.job_id || undefined,
  tool: row.tool,
  toolName: row.tool,
  prompt: row.prompt,
  resultImage: row.result_image,
  originalImage: row.original_image || undefined,
  createdAt: row.created_at,
  isFavorite: Boolean(row.is_favorite),
  aspectRatio: row.aspect_ratio || '16:9',
});

// Lịch sử ghi/đọc trực tiếp qua Supabase (RLS: chỉ dữ liệu của chính mình) — không phụ thuộc Express /api/history
// (trên Cloudflare Pages không có route này nên sẽ trả 404/405).
export const apiFetchHistory = async (): Promise<HistoryItem[]> => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (client && session?.user?.id) {
    const { data, error } = await client
      .from('render_history')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(200);
    if (!error && Array.isArray(data)) return data.map(mapRenderHistoryRow);
  }
  const res = await apiRequest<{ ok: boolean; items: HistoryItem[] }>('/api/history');
  return res.items || [];
};

export const apiSaveHistoryItem = async (item: HistoryItem & { userId?: string }) => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (client && session?.user?.id) {
    const isUuid = (v?: string) =>
      !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
    const { error } = await client.from('render_history').upsert(
      {
        id: item.id,
        user_id: session.user.id,
        job_id: isUuid(item.jobId) ? item.jobId : null,
        tool: item.tool,
        prompt: item.prompt,
        result_image: item.resultImage,
        original_image: item.originalImage || null,
        aspect_ratio: item.aspectRatio || '16:9',
        is_favorite: Boolean(item.isFavorite),
        created_at: item.createdAt || new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) throw new Error(error.message);
    return { ok: true, item };
  }
  return apiRequest<{ ok: boolean; item: HistoryItem }>('/api/history', {
    method: 'POST',
    body: JSON.stringify(item),
  });
};

export const apiToggleFavoriteHistory = async (id: string, isFavorite?: boolean) => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (client && session?.user?.id) {
    const { error } = await client
      .from('render_history')
      .update({ is_favorite: Boolean(isFavorite) })
      .eq('id', id)
      .eq('user_id', session.user.id);
    if (error) throw new Error(error.message);
    return { ok: true, id, isFavorite: Boolean(isFavorite) };
  }
  return apiRequest<{ ok: boolean; id: string; isFavorite: boolean }>(`/api/history/${id}/favorite`, {
    method: 'PATCH',
    body: JSON.stringify({ isFavorite }),
  });
};

export const apiDeleteHistoryItem = async (id: string) => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (client && session?.user?.id) {
    const { error } = await client
      .from('render_history')
      .delete()
      .eq('id', id)
      .eq('user_id', session.user.id);
    if (error) throw new Error(error.message);
    return { ok: true, deletedId: id };
  }
  return apiRequest<{ ok: boolean; deletedId: string }>(`/api/history/${id}`, {
    method: 'DELETE',
  });
};

const PAYMENT_PLANS: Record<
  string,
  { id: string; name: string; price: number; credits: number; durationDays: number }
> = {
  starter: { id: 'starter', name: 'Gói Starter', price: 299000, credits: 3000, durationDays: 30 },
  pro: { id: 'pro', name: 'Gói Pro Studio', price: 599000, credits: 7000, durationDays: 90 },
  ultra: { id: 'ultra', name: 'Gói Ultra Enterprise', price: 1999000, credits: 25000, durationDays: 180 },
};

export interface PaymentHistoryRecord {
  id: string;
  plan_id: string;
  plan_name: string;
  amount: number;
  amount_formatted: string | null;
  credits: number;
  transfer_code: string;
  status: 'pending' | 'completed' | 'failed' | 'cancelled' | string;
  created_at: string;
}

export interface CreditLogRecord {
  id: string;
  tool_id: string | null;
  action: string;
  cost: number;
  refunded: boolean;
  created_at: string;
}

export const apiFetchPaymentHistory = async (): Promise<PaymentHistoryRecord[]> => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (!client || !session?.user?.id) return [];

  try {
    const { data, error } = await client
      .from('payments')
      .select('id, plan_id, plan_name, amount, amount_formatted, credits, transfer_code, status, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(25);
    if (error || !Array.isArray(data)) return [];
    return data as PaymentHistoryRecord[];
  } catch {
    return [];
  }
};

export const apiFetchCreditLogs = async (): Promise<CreditLogRecord[]> => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  if (!client || !session?.user?.id) return [];

  try {
    const { data, error } = await client
      .from('credit_logs')
      .select('id, tool_id, action, cost, refunded, created_at')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error || !Array.isArray(data)) return [];
    return data as CreditLogRecord[];
  } catch {
    return [];
  }
};

export const apiCreatePaymentOrder = async (payload: {
  planId: string;
  userId?: string;
  forceNew?: boolean;
}) => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();
  const plan = PAYMENT_PLANS[payload.planId] || PAYMENT_PLANS.pro;
  let supabaseOrderError = '';

  if (client && session?.user?.id) {
    try {
      const targetUserId = session.user.id;
      const thirtyMinsAgoIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

      if (!payload.forceNew) {
        const { data: existingOrder, error: fetchErr } = await client
          .from('payments')
          .select('*')
          .eq('user_id', targetUserId)
          .eq('plan_id', plan.id)
          .eq('status', 'pending')
          .gte('created_at', thirtyMinsAgoIso)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!fetchErr && existingOrder) {
          return {
            ok: true,
            reused: true,
            source: 'supabase' as const,
            order: existingOrder,
            autoVerifyEnabled: true,
          };
        }
      }

      const orderId = `TX-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
      const shortUid =
        targetUserId
          .replace(/[^a-zA-Z0-9]/g, '')
          .slice(0, 4)
          .toUpperCase() || 'USER';
      const rand = Math.floor(10000 + Math.random() * 90000);
      const transferCode = `ARCHIPICS${shortUid}${plan.id.toUpperCase()}${rand}`;

      const newOrder = {
        id: orderId,
        user_id: targetUserId,
        plan_id: plan.id,
        plan_name: plan.name,
        amount: plan.price,
        amount_formatted: `${plan.price.toLocaleString('vi-VN')} đ`,
        credits: plan.credits,
        transfer_code: transferCode,
        status: 'pending',
        created_at: new Date().toISOString(),
      };

      const { data: insertedOrder, error: insertErr } = await client
        .from('payments')
        .insert(newOrder)
        .select('*')
        .single();

      if (!insertErr && insertedOrder) {
        return {
          ok: true,
          source: 'supabase' as const,
          order: insertedOrder,
          autoVerifyEnabled: true,
        };
      }
      if (insertErr?.message) {
        supabaseOrderError = insertErr.message;
      }
    } catch (err: any) {
      supabaseOrderError = err?.message || 'Lỗi tạo đơn thanh toán trên Supabase.';
    }
  }

  try {
    return await apiRequest<{
      ok: boolean;
      reused?: boolean;
      source?: 'api' | 'supabase';
      order: {
        id: string;
        user_id: string;
        plan_id: string;
        plan_name: string;
        amount: number;
        credits: number;
        transfer_code: string;
        status: string;
        created_at: string;
      };
      autoVerifyEnabled?: boolean;
    }>('/api/payments/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch (fallbackErr: any) {
    throw new Error(
      fallbackErr?.message || supabaseOrderError || 'Không thể khởi tạo đơn thanh toán.'
    );
  }
};

export const apiGetPaymentStatus = async (orderId: string) => {
  const client = getSupabaseClient();
  const session = await getCurrentSession();

  if (client && session?.user?.id) {
    try {
      const { data: order, error } = await client
        .from('payments')
        .select('*')
        .eq('id', orderId)
        .maybeSingle();

      if (!error && order) {
        let profile: any = null;
        if (order.status === 'completed' && order.user_id) {
          const { data: dbProfile } = await client
            .from('profiles')
            .select('credits, plan, expiry_date')
            .eq('id', order.user_id)
            .maybeSingle();
          if (dbProfile) profile = dbProfile;
        }
        return {
          ok: true,
          status: order.status as string,
          order,
          profile,
          autoVerifyEnabled: true,
        };
      }
    } catch {
      // Fall back to Express API below
    }
  }

  return apiRequest<{
    ok: boolean;
    status: string;
    order: any;
    profile: any;
    autoVerifyEnabled?: boolean;
  }>(`/api/payments/status/${encodeURIComponent(orderId)}`);
};

export const subscribeToPaymentOrder = (
  orderId: string,
  onCompleted: () => void
): (() => void) => {
  const client = getSupabaseClient();
  if (!client || !orderId) return () => {};

  const channel = client
    .channel(`payment-${orderId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'payments',
        filter: `id=eq.${orderId}`,
      },
      (payload) => {
        if ((payload?.new as any)?.status === 'completed') {
          onCompleted();
        }
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel);
  };
};

export const apiConfirmPaymentOrder = async (payload: {
  orderId?: string;
  planId: string;
  transferCode?: string;
  userId?: string;
}) => {
  return apiRequest<{
    ok: boolean;
    message: string;
    order: any;
    profile: any;
  }>('/api/payments/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
};

export const apiGetSupabaseSchema = async () => {
  return apiRequest<{
    ok: boolean;
    sql: string;
    tables: { name: string; description: string }[];
  }>('/api/supabase/schema');
};

export const apiCheckSupabaseTables = async () => {
  return apiRequest<{
    ok: boolean;
    connected: boolean;
    allReady?: boolean;
    message?: string;
    tables: { name: string; ready: boolean; error: string | null }[];
  }>('/api/supabase/tables-check');
};

// ─── Generation Jobs Operations (Tiến trình tạo ảnh AI) ──────────────────────

export const apiFetchGenerationJobs = async (status?: string): Promise<GenerationJobItem[]> => {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiRequest<{ ok: boolean; jobs: GenerationJobItem[] }>(`/api/jobs${query}`);
  return res.jobs || [];
};

export const apiCreateGenerationJob = async (
  job: Partial<GenerationJobItem>
): Promise<GenerationJobItem> => {
  const res = await apiRequest<{ ok: boolean; job: GenerationJobItem }>('/api/jobs', {
    method: 'POST',
    body: JSON.stringify(job),
  });
  return res.job;
};

export const apiGetGenerationJob = async (id: string): Promise<GenerationJobItem> => {
  const res = await apiRequest<{ ok: boolean; job: GenerationJobItem }>(`/api/jobs/${id}`);
  return res.job;
};

export const apiUpdateGenerationJob = async (
  id: string,
  updates: Partial<GenerationJobItem>
): Promise<GenerationJobItem> => {
  const res = await apiRequest<{ ok: boolean; job: GenerationJobItem }>(`/api/jobs/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return res.job;
};

// ─── Contact Form Submission (public.contacts) ───────────────────────────────

export interface ContactSubmissionInput {
  name: string;
  email: string;
  phone?: string;
  company?: string;
  message: string;
}

/**
 * Lưu yêu cầu liên hệ trực tiếp vào bảng public.contacts của Supabase (RLS cho phép INSERT).
 * Lưu ý: KHÔNG gọi .select() sau .insert() vì policy không mở quyền SELECT cho anon/user.
 * Fallback về Express POST /api/contact nếu chưa cấu hình Supabase client.
 */
export const apiSubmitContact = async (input: ContactSubmissionInput) => {
  const name = input.name.trim();
  const email = input.email.trim();
  const message = input.message.trim();

  if (!name || !email || !message) {
    throw new Error('Vui lòng điền đầy đủ Họ tên, Email và Nội dung tin nhắn.');
  }

  const record = {
    id: `contact-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    email,
    phone: input.phone?.trim() || '',
    company: input.company?.trim() || '',
    message,
    created_at: new Date().toISOString(),
  };

  let client = getSupabaseClient();
  if (!client) {
    await fetchBackendConfigOnce();
    client = getSupabaseClient();
  }

  if (client) {
    const { error } = await client.from('contacts').insert(record);
    if (!error) {
      return { ok: true, source: 'supabase' as const, contact: record };
    }
    throw new Error(error.message || 'Không thể lưu yêu cầu liên hệ vào hệ thống.');
  }

  return apiRequest<{ ok: boolean; message?: string; contact: typeof record }>('/api/contact', {
    method: 'POST',
    body: JSON.stringify({
      name,
      email,
      phone: record.phone,
      company: record.company,
      message,
    }),
  });
};


