import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js'
import type { AccountServices, Auth, AuthUser } from './auth'
import type { TableName } from './rows'
import { RemoteError, type Remote } from './sync'

export interface SupabaseConfig {
  url: string
  /** 公開してよいキー（anon key / sb_publishable_…）。secret / service role キーは入れない */
  key: string
}

/**
 * .env.local の VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY。どちらか無ければ null。
 * 注意: VITE_ で始まる値はすべてビルドに埋めこまれ、だれでも読める。
 * service_role キー・sb_secret_… キー・Google のクライアント シークレットなどの秘密を VITE_ の変数に入れてはいけない
 */
export function readSupabaseEnv(env: Record<string, unknown> = import.meta.env): SupabaseConfig | null {
  const url = typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL.trim() : ''
  const key = typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : ''
  return url && key ? { url, key } : null
}

// ---- supabase-js のうち使うところだけ（テストでにせものに差しかえるため） ----

interface PgError {
  code?: string
  message: string
}
interface PgResult {
  data: unknown
  error: PgError | null
  status: number
}
interface SessionLike {
  user: { id: string; email?: string | null }
}

export interface SupabaseLike {
  from(table: string): {
    upsert(rows: object[], opts: { onConflict: string }): PromiseLike<PgResult>
    select(columns: string): {
      order(column: string, opts: { ascending: boolean }): { range(from: number, to: number): PromiseLike<PgResult> }
    }
  }
  rpc(fn: string): PromiseLike<PgResult>
  auth: {
    getSession(): Promise<{ data: { session: SessionLike | null }; error: unknown }>
    refreshSession(): Promise<{ error: unknown }>
    signInWithOAuth(o: { provider: 'google'; options: { redirectTo: string } }): Promise<{ error: unknown }>
    signOut(o: { scope: 'local' }): Promise<{ error: unknown }>
    onAuthStateChange(cb: (event: string, session: SessionLike | null) => void): { data: { subscription: { unsubscribe(): void } } }
  }
}

export function createSupabaseClient(cfg: SupabaseConfig): SupabaseLike {
  const client = createClient(cfg.url, cfg.key, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  })
  return client as unknown as SupabaseLike
}

// ---- エラーの見分け ----

/**
 * - auth: ログインの期限切れ・拒否。セッションを更新して1回だけ送りなおす
 * - permanent: 4xx で Postgres のデータ・制約のエラー（22xxx 型ちがいなど / 23xxx 制約違反）
 * - temporary: ネットが切れた（status 0）、5xx、そのほか
 */
export function classifyError(e: { status: number; code?: string; message?: string }): 'auth' | 'permanent' | 'temporary' {
  const code = e.code ?? ''
  if (e.status === 401 || code === 'PGRST301' || code === 'PGRST302' || code === 'PGRST303' || /jwt/i.test(e.message ?? '')) return 'auth'
  if (e.status === 403 || code === '42501') return 'auth'
  if (e.status >= 400 && e.status < 500 && /^(22|23)[0-9A-Z]{3}$/.test(code)) return 'permanent'
  return 'temporary'
}

const CONFLICT: Record<TableName, string> = {
  profiles: 'user_id',
  creatures: 'user_id,id',
  stage_progress: 'user_id,id',
  question_stats: 'user_id,id',
  test_records: 'user_id,id',
}
const ORDER: Record<TableName, string> = {
  profiles: 'user_id',
  creatures: 'id',
  stage_progress: 'id',
  question_stats: 'id',
  test_records: 'id',
}
/** 1回で読む行の数（PostgREST の max-rows の既定と同じ） */
export const PAGE_SIZE = 1000

export function createSupabaseRemote(client: SupabaseLike): Remote {
  const userId = async (): Promise<string> => {
    const { data } = await client.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new RemoteError('temporary', 'not signed in', { auth: true })
    return id
  }

  /**
   * 1回送る。ログインの期限切れならセッションを更新してもう1回。失敗は RemoteError で投げる。
   * 送る直前（送りなおしの前も）に、セッションの人が expected と同じか確かめる（ちがえば blocked）。
   * 同じブラウザの別のタブで別の人がログインすると、セッションはタブをまたいで変わるため
   */
  const call = async (what: string, expected: string | undefined, fn: (uid: string) => PromiseLike<PgResult>): Promise<PgResult> => {
    for (let attempt = 0; ; attempt++) {
      const uid = await userId()
      if (expected !== undefined && uid !== expected) throw new RemoteError('blocked', `${what}: the session user is not the expected user`)
      let res: PgResult
      try {
        res = await fn(uid)
      } catch (e) {
        throw new RemoteError('temporary', `${what}: ${e instanceof Error ? e.message : String(e)}`)
      }
      if (!res.error) return res
      const kind = classifyError({ status: res.status, code: res.error.code, message: res.error.message })
      const message = `${what}: ${res.status} ${res.error.code ?? ''} ${res.error.message}`
      if (kind === 'auth' && attempt === 0) {
        try {
          await client.auth.refreshSession()
        } catch {
          // 更新できなくても、もう1回ためして temporary で終わる
        }
        continue
      }
      throw new RemoteError(kind === 'permanent' ? 'permanent' : 'temporary', message, { auth: kind === 'auth' })
    }
  }

  return {
    async upsert(table, rows, opts = {}) {
      // セッションの人の行として送る（その人が端末の記録の持ち主＝expectedUserId であることを直前に確かめる）
      await call(`upsert ${table}`, opts.expectedUserId, (uid) =>
        client.from(table).upsert(
          rows.map((r) => ({ ...r, user_id: uid })),
          { onConflict: CONFLICT[table] },
        ),
      )
    },
    async selectAll(table, opts = {}) {
      // max-rows より多くても全部読めるよう、行がなくなるまでページを進める
      const out: unknown[] = []
      for (;;) {
        const from = out.length
        const res = await call(`select ${table}`, opts.expectedUserId, () =>
          client.from(table).select('*').order(ORDER[table], { ascending: true }).range(from, from + PAGE_SIZE - 1),
        )
        const page = (res.data ?? []) as unknown[]
        if (page.length === 0) return out
        out.push(...page)
      }
    },
  }
}

// ---- ログイン ----

/** OAuth の戻りでアドレスに付くもの（これだけ消す） */
const CALLBACK_PARAMS = ['code', 'state', 'error', 'error_code', 'error_description']
/** ネットがないときにログインしたまま続けるため、最後にログインしていた人を覚えておく */
const LAST_USER_KEY = 'elemon-last-user'

function safeStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function createSupabaseAuth(client: SupabaseLike): Auth {
  const remember = (u: AuthUser) => {
    try {
      safeStorage()?.setItem(LAST_USER_KEY, JSON.stringify(u))
    } catch {
      // 覚えられなくても続ける
    }
  }
  const recall = (): AuthUser | null => {
    try {
      const raw = safeStorage()?.getItem(LAST_USER_KEY)
      const u = raw ? (JSON.parse(raw) as AuthUser) : null
      return u && typeof u.id === 'string' ? { id: u.id, email: u.email ?? null } : null
    } catch {
      return null
    }
  }
  const forget = () => {
    try {
      safeStorage()?.removeItem(LAST_USER_KEY)
    } catch {
      // なにもしない
    }
  }

  /** ?code= などを消す（#/… の画面の場所は残す）。HashRouter を描く前に呼ぶ */
  const cleanAddress = () => {
    const url = new URL(window.location.href)
    let changed = false
    for (const p of CALLBACK_PARAMS) {
      if (url.searchParams.has(p)) {
        url.searchParams.delete(p)
        changed = true
      }
    }
    if (changed) window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
  }

  return {
    async init() {
      const params = new URLSearchParams(window.location.search)
      // Google から戻った（?code=）のにセッションが無い、も失敗あつかい
      const loginError = params.has('error') || params.has('error_description') || params.has('code')
      // getSession は supabase の初期化（?code= の交換）を待ってから返る
      let session: SessionLike | null = null
      let error: unknown = null
      try {
        const res = await client.auth.getSession()
        session = res.data.session
        error = res.error
      } catch (e) {
        error = e
      }
      cleanAddress()
      if (session) {
        const user = { id: session.user.id, email: session.user.email ?? null }
        remember(user)
        return { user }
      }
      if (error && isAuthRetryableFetchError(error)) {
        const last = recall()
        if (last) return { user: last, offline: true }
      }
      forget()
      return loginError ? { user: null, error: 'login-failed' } : { user: null }
    },
    async signInWithGoogle() {
      const redirectTo = window.location.origin + window.location.pathname
      const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })
      if (error) throw error
    },
    async signOut() {
      forget()
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) console.warn('signOut failed', error)
    },
    async deleteAccount() {
      const { error } = await client.rpc('delete_my_account')
      if (error) throw new Error(`delete_my_account: ${error.message}`)
    },
    onSignedOut(cb) {
      const { data } = client.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') {
          forget()
          cb()
        }
      })
      return () => data.subscription.unsubscribe()
    },
    onSignedIn(cb) {
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_IN' && session) {
          const user = { id: session.user.id, email: session.user.email ?? null }
          remember(user)
          cb(user)
        }
      })
      return () => data.subscription.unsubscribe()
    },
  }
}

/** .env.local から本物のログインとサーバーを作る。設定がなければ null */
export function createSupabaseServices(env?: Record<string, unknown>): AccountServices | null {
  const cfg = readSupabaseEnv(env)
  if (!cfg) return null
  const client = createSupabaseClient(cfg)
  return { auth: createSupabaseAuth(client), remote: createSupabaseRemote(client) }
}
