import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPlayerDeleted, RemoteError } from '../../src/sync/sync'
import { classifyError, createSupabaseAuth, createSupabaseRemote, readSupabaseEnv, type SupabaseLike } from '../../src/sync/supabase'

type Result = { data: unknown[] | null; error: { code?: string; message: string } | null; status: number }

/** PostgREST のにせもの。1回の応答は maxRows 行まで（本物の max-rows と同じ） */
function fakeClient(opts: { rows?: Record<string, unknown[]>; maxRows?: number } = {}) {
  const rows = opts.rows ?? {}
  const maxRows = opts.maxRows ?? 1000
  const upsertResults: Result[] = []
  const calls = {
    upserts: [] as { table: string; rows: object[]; onConflict: string }[],
    ranges: [] as [string, number, number][],
    filters: [] as [string, string, string][],
    inserts: [] as { table: string; rows: object[] }[],
    deletes: [] as [string, string, string][],
    refresh: 0,
  }
  let session: { user: { id: string; email?: string } } | null = { user: { id: 'u1', email: 'a@example.com' } }
  const client = {
    from(table: string) {
      return {
        upsert(r: object[], o: { onConflict: string }) {
          calls.upserts.push({ table, rows: r, onConflict: o.onConflict })
          return Promise.resolve(upsertResults.shift() ?? { data: null, error: null, status: 201 })
        },
        insert(r: object[]) {
          calls.inserts.push({ table, rows: r })
          return Promise.resolve({ data: null, error: null, status: 201 })
        },
        delete() {
          return {
            eq(col: string, v: string) {
              calls.deletes.push([table, col, v])
              return Promise.resolve({ data: null, error: null, status: 204 })
            },
          }
        },
        select() {
          const ordered = {
            order() {
              return {
                range(from: number, to: number) {
                  calls.ranges.push([table, from, to])
                  const all = rows[table] ?? []
                  const n = Math.min(to - from + 1, maxRows)
                  return Promise.resolve({ data: all.slice(from, from + n), error: null, status: 200 })
                },
              }
            },
          }
          return {
            ...ordered,
            eq(col: string, v: string) {
              calls.filters.push([table, col, v])
              return ordered
            },
          }
        },
      }
    },
    rpc: vi.fn(async () => ({ data: null, error: null, status: 204 })),
    auth: {
      getSession: vi.fn(async () => ({ data: { session }, error: null as unknown })),
      refreshSession: vi.fn(async () => {
        calls.refresh++
        return { data: { session }, error: null }
      }),
      signInWithOAuth: vi.fn(async () => ({ data: {}, error: null })),
      signInWithOtp: vi.fn(async (): Promise<{ data: object; error: unknown }> => ({ data: {}, error: null })),
      verifyOtp: vi.fn(async (): Promise<{ data: { session: unknown }; error: unknown }> => ({ data: { session }, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
    },
  }
  return {
    client: client as unknown as SupabaseLike,
    raw: client,
    calls,
    upsertResults,
    setSession: (s: typeof session) => (session = s),
  }
}

describe('classifyError', () => {
  it('network failures, 5xx and unknown errors are temporary', () => {
    expect(classifyError({ status: 0, code: '', message: 'TypeError: Failed to fetch' })).toBe('temporary')
    expect(classifyError({ status: 503, code: '', message: 'unavailable' })).toBe('temporary')
    expect(classifyError({ status: 500, code: '23505', message: 'x' })).toBe('temporary')
    expect(classifyError({ status: 404, code: 'PGRST205', message: 'table not found' })).toBe('temporary')
  })
  it('401 / JWT expiry / RLS denial ask for a session refresh', () => {
    expect(classifyError({ status: 401, code: 'PGRST301', message: 'JWT expired' })).toBe('auth')
    expect(classifyError({ status: 400, code: 'PGRST303', message: 'JWT expired' })).toBe('auth')
    expect(classifyError({ status: 403, code: '42501', message: 'new row violates row-level security policy' })).toBe('auth')
  })
  it('4xx with a Postgres data or constraint error are permanent', () => {
    for (const code of ['23505', '23514', '23503', '23502', '22P02', '22003']) {
      expect(classifyError({ status: 400, code, message: 'x' })).toBe('permanent')
    }
    expect(classifyError({ status: 409, code: '23505', message: 'dup' })).toBe('permanent')
  })
})

describe('createSupabaseRemote', () => {
  it('upserts into the per-player tables with the user id, the player id and the right conflict target', async () => {
    const f = fakeClient()
    const remote = createSupabaseRemote(f.client)
    await remote.upsert('creatures', [{ id: 'x', exp: 1, count: 1, first_caught_at: 1 }], { playerId: 'p2' })
    const profile = { name: 'たろう', name_at: 5, starter: null, starter_at: null, companion: null, companion_at: null, sound: null, sound_at: null }
    await remote.upsert('profiles', [profile], { playerId: 'p2' })
    expect(f.calls.upserts[0]).toEqual({
      table: 'player_creatures',
      rows: [{ id: 'x', exp: 1, count: 1, first_caught_at: 1, user_id: 'u1', player_id: 'p2' }],
      onConflict: 'user_id,player_id,id',
    })
    expect(f.calls.upserts[1]).toEqual({ table: 'players', rows: [{ ...profile, user_id: 'u1', id: 'p2' }], onConflict: 'user_id,id' })
    // プレイヤーを わたさなければ 1人目（id = アカウントの id）
    await remote.upsert('stage_progress', [])
    expect(f.calls.upserts[2]).toMatchObject({ table: 'player_stage_progress', onConflict: 'user_id,player_id,id' })
  })

  it('never touches the old shared tables (old cached apps keep using them)', async () => {
    const f = fakeClient()
    const remote = createSupabaseRemote(f.client)
    for (const t of ['profiles', 'creatures', 'stage_progress', 'question_stats', 'test_records'] as const) {
      await remote.upsert(t, [], { playerId: 'p' })
      await remote.selectAll(t, { playerId: 'p' })
    }
    const touched = new Set([...f.calls.upserts.map((u) => u.table), ...f.calls.ranges.map((r) => r[0])])
    expect([...touched].sort()).toEqual(['player_creatures', 'player_question_stats', 'player_stage_progress', 'player_test_records', 'players'])
  })

  it('reads only the rows of the player', async () => {
    const f = fakeClient({ rows: { player_creatures: [{ id: 'x' }], players: [{ id: 'p2', name: 'a' }] } })
    const remote = createSupabaseRemote(f.client)
    await remote.selectAll('creatures', { playerId: 'p2' })
    await remote.selectAll('profiles', { playerId: 'p2' })
    // ページごとに 同じ しぼりこみ
    expect([...new Set(f.calls.filters.map((x) => x.join(' ')))]).toEqual(['player_creatures player_id p2', 'players id p2'])
  })

  it('lists, saves and deletes players and records the parental consent', async () => {
    const f = fakeClient({ rows: { players: [{ id: 'u1', name: null, created_at: '2026-12-01T00:00:00Z' }, { id: 'p2', name: 'じろう', created_at: '2026-12-02T00:00:00Z' }] } })
    const remote = createSupabaseRemote(f.client)
    expect(await remote.listPlayers()).toEqual([
      { id: 'u1', name: null, createdAt: Date.parse('2026-12-01T00:00:00Z') },
      { id: 'p2', name: 'じろう', createdAt: Date.parse('2026-12-02T00:00:00Z') },
    ])
    await remote.savePlayer({ id: 'p3', name: 'さぶ', nameAt: 9 })
    expect(f.calls.upserts.at(-1)).toEqual({ table: 'players', rows: [{ user_id: 'u1', id: 'p3', name: 'さぶ', name_at: 9 }], onConflict: 'user_id,id' })
    await remote.deletePlayer('p3')
    expect(f.calls.deletes).toEqual([['players', 'id', 'p3']])
    await remote.recordConsent({ kind: 'parent', policyVersion: '2026-12-17' })
    expect(f.calls.inserts).toEqual([{ table: 'consents', rows: [{ kind: 'parent', policy_version: '2026-12-17' }] }])
  })

  it('ensures the player row and reports a deleted player with its code', async () => {
    const f = fakeClient()
    const remote = createSupabaseRemote(f.client)
    await remote.ensurePlayer('p2')
    expect(f.calls.upserts.at(-1)).toEqual({ table: 'players', rows: [{ user_id: 'u1', id: 'p2' }], onConflict: 'user_id,id' })
    f.upsertResults.push({ data: null, error: { code: '23503', message: 'player p2 was deleted' }, status: 409 })
    const err = await remote.ensurePlayer('p2').catch((e) => e)
    expect(err).toMatchObject({ kind: 'permanent', code: '23503' })
    expect(isPlayerDeleted(err)).toBe(true)
  })

  it('a missing new table (app deployed before the SQL) is a temporary error, so rows wait in the outbox', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.player_creatures'" }, status: 404 })
    const err = await createSupabaseRemote(f.client).upsert('creatures', []).catch((e) => e)
    expect(err).toMatchObject({ kind: 'temporary' })
    expect(classifyError({ status: 400, code: '42P10', message: 'no unique constraint matching ON CONFLICT' })).toBe('temporary')
    expect(classifyError({ status: 400, code: '42703', message: 'column does not exist' })).toBe('temporary')
  })

  it('throws a permanent RemoteError for a constraint violation', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: '23514', message: 'check violation' }, status: 400 })
    const err = await createSupabaseRemote(f.client).upsert('creatures', []).catch((e) => e)
    expect(err).toBeInstanceOf(RemoteError)
    expect(err.kind).toBe('permanent')
  })

  it('refreshes the session once on JWT expiry and retries', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    await createSupabaseRemote(f.client).upsert('creatures', [{ id: 'x', exp: 1, count: 1, first_caught_at: 1 }])
    expect(f.calls.refresh).toBe(1)
    expect(f.calls.upserts).toHaveLength(2)
  })

  it('a second auth failure after refresh is temporary', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    const err = await createSupabaseRemote(f.client).upsert('creatures', []).catch((e) => e)
    expect(err).toMatchObject({ kind: 'temporary' })
  })

  it('a thrown network error and a missing session are temporary', async () => {
    const f = fakeClient()
    f.raw.from = () => {
      throw new TypeError('Failed to fetch')
    }
    expect(await createSupabaseRemote(f.client).upsert('creatures', []).catch((e) => e)).toMatchObject({ kind: 'temporary' })
    const g = fakeClient()
    g.setSession(null)
    expect(await createSupabaseRemote(g.client).upsert('creatures', []).catch((e) => e)).toMatchObject({ kind: 'temporary' })
    expect(g.calls.upserts).toHaveLength(0)
  })

  it('refuses (blocked) when the browser session is not the expected user, before any request', async () => {
    const f = fakeClient() // セッションは u1
    const remote = createSupabaseRemote(f.client)
    const err = await remote.upsert('creatures', [{ id: 'x', exp: 1, count: 1, first_caught_at: 1 }], { expectedUserId: 'someone-else' }).catch((e) => e)
    expect(err).toMatchObject({ kind: 'blocked' })
    expect(f.calls.upserts).toHaveLength(0)
    expect(await remote.selectAll('creatures', { expectedUserId: 'someone-else' }).catch((e) => e)).toMatchObject({ kind: 'blocked' })
    expect(f.calls.ranges).toHaveLength(0)
    await remote.upsert('creatures', [], { expectedUserId: 'u1' })
    expect(f.calls.upserts).toHaveLength(1)
  })

  it('checks the session again before the retry after a refresh', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    f.raw.auth.refreshSession.mockImplementation(async () => {
      f.setSession({ user: { id: 'u2' } }) // 更新したら別の人のセッションだった
      return { data: { session: null }, error: null }
    })
    const err = await createSupabaseRemote(f.client).upsert('creatures', [], { expectedUserId: 'u1' }).catch((e) => e)
    expect(err).toMatchObject({ kind: 'blocked' })
    expect(f.calls.upserts).toHaveLength(1)
  })

  it('selectAll pages through more than 1000 rows', async () => {
    const stats = Array.from({ length: 2345 }, (_, i) => ({ id: `q${i}` }))
    const f = fakeClient({ rows: { player_question_stats: stats } })
    const got = await createSupabaseRemote(f.client).selectAll('question_stats')
    expect(got).toHaveLength(2345)
    expect(f.calls.ranges.map(([, a, b]) => [a, b])).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [2345, 3344],
    ])
  })

  it('selectAll keeps paging when the server caps pages below 1000', async () => {
    const stats = Array.from({ length: 1200 }, (_, i) => ({ id: `q${i}` }))
    const f = fakeClient({ rows: { player_question_stats: stats }, maxRows: 500 })
    expect(await createSupabaseRemote(f.client).selectAll('question_stats')).toHaveLength(1200)
  })
})

describe('readSupabaseEnv', () => {
  it('needs both values', () => {
    expect(readSupabaseEnv({})).toBeNull()
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull()
    expect(readSupabaseEnv({ VITE_SUPABASE_URL: ' https://x.supabase.co ', VITE_SUPABASE_ANON_KEY: 'sb_publishable_x' })).toEqual({
      url: 'https://x.supabase.co',
      key: 'sb_publishable_x',
    })
  })
})

describe('createSupabaseAuth', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/')
    localStorage.clear()
  })

  it('removes ?code= from the address but keeps the hash, after the session is read', async () => {
    window.history.replaceState(null, '', '/elemon/?code=abc&state=x#/stages')
    const f = fakeClient()
    let searchWhenRead = ''
    f.raw.auth.getSession.mockImplementation(async () => {
      searchWhenRead = window.location.search
      return { data: { session: { user: { id: 'u1', email: 'a@example.com' } } }, error: null }
    })
    const r = await createSupabaseAuth(f.client).init()
    expect(searchWhenRead).toBe('?code=abc&state=x')
    expect(window.location.search).toBe('')
    expect(window.location.pathname).toBe('/elemon/')
    expect(window.location.hash).toBe('#/stages')
    expect(r).toEqual({ user: { id: 'u1', email: 'a@example.com' } })
  })

  it('reports a failed login from ?error=', async () => {
    window.history.replaceState(null, '', '/?error=access_denied&error_description=denied#/')
    const f = fakeClient()
    f.setSession(null)
    const r = await createSupabaseAuth(f.client).init()
    expect(r).toEqual({ user: null, error: 'login-failed' })
    expect(window.location.search).toBe('')
  })

  it('a ?code= that does not give a session is a failed login', async () => {
    window.history.replaceState(null, '', '/elemon/?code=stale#/')
    const f = fakeClient()
    f.setSession(null)
    expect(await createSupabaseAuth(f.client).init()).toEqual({ user: null, error: 'login-failed' })
    expect(window.location.search).toBe('')
  })

  it('reports SIGNED_IN with the user', () => {
    const f = fakeClient()
    let handler: (e: string, s: unknown) => void = () => {}
    f.raw.auth.onAuthStateChange.mockImplementation(((cb: typeof handler) => {
      handler = cb
      return { data: { subscription: { unsubscribe: () => {} } } }
    }) as never)
    const seen: unknown[] = []
    createSupabaseAuth(f.client).onSignedIn((u) => seen.push(u))
    handler('TOKEN_REFRESHED', { user: { id: 'u1' } })
    handler('SIGNED_IN', { user: { id: 'u2', email: 'b@example.com' } })
    expect(seen).toEqual([{ id: 'u2', email: 'b@example.com' }])
  })

  it('auth errors that survive the refresh are marked as auth', async () => {
    const f = fakeClient()
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    f.upsertResults.push({ data: null, error: { code: 'PGRST303', message: 'JWT expired' }, status: 401 })
    expect(await createSupabaseRemote(f.client).upsert('creatures', []).catch((e) => e)).toMatchObject({ kind: 'temporary', auth: true })
  })

  it('stays logged in offline when the token refresh fails for network reasons', async () => {
    const f = fakeClient()
    const auth = createSupabaseAuth(f.client)
    await auth.init() // 覚える
    f.raw.auth.getSession.mockImplementation(async () => {
      const { AuthRetryableFetchError } = await import('@supabase/supabase-js')
      return { data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) }
    })
    expect(await createSupabaseAuth(f.client).init()).toEqual({ user: { id: 'u1', email: 'a@example.com' }, offline: true })
  })

  it('sends an email code and logs in with it', async () => {
    const f = fakeClient()
    const auth = createSupabaseAuth(f.client)
    await auth.sendEmailCode('kid@example.com')
    expect(f.raw.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'kid@example.com', options: { shouldCreateUser: true } })
    expect(await auth.verifyEmailCode('kid@example.com', '123456')).toEqual({ id: 'u1', email: 'a@example.com' })
    expect(f.raw.auth.verifyOtp).toHaveBeenCalledWith({ email: 'kid@example.com', token: '123456', type: 'email' })
  })

  it('tells why an email code failed', async () => {
    const f = fakeClient()
    const auth = createSupabaseAuth(f.client)
    f.raw.auth.signInWithOtp.mockResolvedValueOnce({ data: {}, error: { status: 429, code: 'over_email_send_rate_limit', message: 'rate limit' } })
    expect(await auth.sendEmailCode('a@example.com').catch((e) => e)).toMatchObject({ name: 'AuthCodeError', reason: 'rate' })
    f.raw.auth.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: { status: 403, code: 'otp_expired', message: 'Token has expired or is invalid' } })
    expect(await auth.verifyEmailCode('a@example.com', '000000').catch((e) => e)).toMatchObject({ reason: 'invalid' })
    f.raw.auth.verifyOtp.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await auth.verifyEmailCode('a@example.com', '000000').catch((e) => e)).toMatchObject({ reason: 'network' })
  })

  it('signs in with Google and comes back to this page', async () => {
    window.history.replaceState(null, '', '/elemon/#/settings')
    const f = fakeClient()
    await createSupabaseAuth(f.client).signInWithGoogle()
    expect(f.raw.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/elemon/` },
    })
  })

  it('deletes the account through the rpc and signs out locally', async () => {
    const f = fakeClient()
    const auth = createSupabaseAuth(f.client)
    await auth.deleteAccount()
    expect(f.raw.rpc).toHaveBeenCalledWith('delete_my_account')
    await auth.signOut()
    expect(f.raw.auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
    f.raw.rpc.mockImplementation(async () => ({ data: null, error: { message: 'not allowed' }, status: 403 }) as never)
    await expect(auth.deleteAccount()).rejects.toThrow()
  })
})
