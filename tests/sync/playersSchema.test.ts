import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLUMNS, SERVER_TABLES, TABLES } from '../../src/sync/rows'

// supabase/players.sql（プレイヤーごとの 表）。本物の Postgres で 流す 確かめは supabase/check/players-check.mjs
const sql = readFileSync('supabase/players.sql', 'utf8')
const legacySql = readFileSync('supabase/schema.sql', 'utf8')
const flatten = (s: string) =>
  s
    .replace(/--[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
const flat = flatten(sql)

const tableBody = (t: string) => (flat.match(new RegExp(`create table if not exists public\\.${t} \\((.*?)\\);`))?.[1] ?? '').trim()
const OWN = "(select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false"
const policies = [...flat.matchAll(/create policy "[^"]+" on public\.(\w+) (.*?);/g)].map((m) => ({ table: m[1], body: m[2] }))
const SERVER = TABLES.map((t) => SERVER_TABLES[t])
const LEGACY = ['profiles', 'creatures', 'stage_progress', 'question_stats', 'test_records']

describe('supabase/players.sql', () => {
  it('creates the per-player tables, the tombstones and the consents, and never alters the old tables', () => {
    const created = [...flat.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]).sort()
    expect(created).toEqual([...SERVER, 'consents', 'deleted_players'].sort())
    for (const t of LEGACY) {
      expect(flat).not.toMatch(new RegExp(`alter table public\\.${t} `))
      expect(flat).not.toMatch(new RegExp(`drop table [^;]*public\\.${t}\\b`))
    }
    expect(flat).not.toContain('drop table')
  })

  it.each(TABLES)('%s: the server table has every synced column', (t) => {
    const body = tableBody(SERVER_TABLES[t])
    expect(body).not.toBe('')
    for (const col of [...COLUMNS[t], 'user_id', 'updated_at']) expect(body, `${t}.${String(col)}`).toMatch(new RegExp(`(^|, )"?${String(col)}"? `))
    expect(body).toMatch(/user_id uuid not null default auth\.uid\(\) references auth\.users ?\(id\) on delete cascade/)
    if (t === 'profiles') expect(body).toContain('primary key (user_id, id)')
    else {
      expect(body).toContain('player_id uuid not null')
      expect(body).toContain('primary key (user_id, player_id, id)')
    }
  })

  it('every table has RLS and only owner policies (no open policies)', () => {
    for (const t of [...SERVER, 'consents', 'deleted_players']) expect(flat).toContain(`alter table public.${t} enable row level security;`)
    for (const t of SERVER) {
      const cmds = policies.filter((p) => p.table === t).map((p) => p.body.match(/^for (\w+)/)?.[1]).sort()
      expect(cmds, t).toEqual(['delete', 'insert', 'select', 'update'])
    }
    for (const p of policies) {
      expect(p.body).toContain('to authenticated')
      if (p.body.startsWith('for insert')) expect(p.body.endsWith(`with check (${OWN})`)).toBe(true)
      else if (p.body.startsWith('for update')) expect(p.body.endsWith(`using (${OWN}) with check (${OWN})`)).toBe(true)
      else expect(p.body.endsWith(`using (${OWN})`)).toBe(true)
    }
    expect(flat).not.toMatch(/using \(true\)|with check \(true\)/)
    expect(flat).not.toMatch(/grant [^;]* to (anon|public)/)
  })

  it('consents: the client may only add kind and policy_version (time and user are set by the server)', () => {
    expect(flat).toContain('grant insert (kind, policy_version) on public.consents to authenticated;')
    expect(flat).not.toMatch(/grant [^;]*(update|delete)[^;]* on public\.consents/)
    expect(tableBody('consents')).toContain('consented_at timestamptz not null default now()')
    expect(flat).not.toMatch(/grant [^;]*insert[^;]* on public\.deleted_players/)
  })

  it('merges on the server like the app (a stale upsert never lowers progress or renames back)', () => {
    expect(flat).toContain('create or replace trigger players_merge before update on public.players for each row execute function public.merge_players();')
    for (const [t, fn] of [
      ['player_creatures', 'merge_creatures'],
      ['player_stage_progress', 'merge_stage_progress'],
      ['player_question_stats', 'merge_question_stats'],
    ])
      expect(flat).toContain(`create or replace trigger ${t}_merge before update on public.${t} for each row execute function public.${fn}();`)
    // 使い回す 関数は schema.sql に ある
    for (const fn of ['merge_creatures', 'merge_stage_progress', 'merge_question_stats', 'set_updated_at'])
      expect(flatten(legacySql)).toContain(`create or replace function public.${fn}()`)
    expect(flat).toContain('if old.name is not null and (new.name is null or coalesce(old.name_at, -1) > coalesce(new.name_at, -1)')
    for (const t of SERVER)
      expect(flat).toContain(`create or replace trigger ${t}_set_updated_at before insert or update on public.${t} for each row execute function public.set_updated_at();`)
  })

  it('forwards every write of the old app to player 1 without ever failing it', () => {
    for (const t of LEGACY) {
      expect(flat).toContain(`create or replace trigger ${t}_forward after insert or update on public.${t} for each row execute function public.forward_legacy_${t}();`)
      const fn = flat.match(new RegExp(`create or replace function public\\.forward_legacy_${t}\\(\\)(.*?)end \\$\\$;`))?.[1] ?? ''
      expect(fn, t).toContain('exception when others then raise warning')
      expect(fn, t).toContain('public.legacy_first_player(new.user_id)')
    }
  })

  it('copies the old rows to player 1 (id = user id) and keeps deleted players deleted', () => {
    expect(flat).toContain("select u.user_id, u.user_id, 'プレイヤー1', 0")
    for (const t of ['creatures', 'stage_progress', 'question_stats', 'test_records'])
      expect(flat).toMatch(new RegExp(`insert into public\\.player_${t} \\([^)]*\\) select \\w\\.user_id, \\w\\.user_id, `))
    expect(flat).toContain("raise exception 'player % was deleted', new.id using errcode = '23503'")
    // 記録の 行は プレイヤーの 行が ないと 入らない（消した プレイヤーの 記録が よみがえらない）
    for (const t of ['creatures', 'stage_progress', 'question_stats', 'test_records']) {
      expect(flat).toContain(`alter table public.player_${t} drop constraint if exists player_${t}_player_fk;`)
      expect(flat).toContain(
        `alter table public.player_${t} add constraint player_${t}_player_fk foreign key (user_id, player_id) references public.players (user_id, id) on delete cascade;`,
      )
    }
    expect(flat).toContain('create or replace trigger players_not_deleted before insert on public.players')
  })

  it('every function pins its search_path; helpers are not callable by users', () => {
    const fns = [...flat.matchAll(/create or replace function (public\.\w+)\([^)]*\)(.*?)\$\$/g)]
    expect(fns.length).toBeGreaterThan(5)
    for (const f of fns) expect(f[2], f[1]).toContain("set search_path = ''")
    expect(flat).toContain('revoke execute on function public.legacy_first_player(uuid) from public, anon, authenticated;')
  })
})
