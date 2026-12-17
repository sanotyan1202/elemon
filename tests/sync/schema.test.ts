import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COLUMNS, TABLES } from '../../src/sync/rows'

const sql = readFileSync('supabase/schema.sql', 'utf8')
// コメントを除き、空白を1つにそろえて小文字にする
const flat = sql
  .replace(/--[^\n]*/g, '')
  .replace(/\s+/g, ' ')
  .toLowerCase()

const tableBody = (t: string) => {
  const m = flat.match(new RegExp(`create table if not exists public\\.${t} \\((.*?)\\);`))
  return (m?.[1] ?? '').trim()
}

/** 自分の行だけ・匿名ユーザーは不可（auth.uid() は initplan で1回だけ評価） */
const OWN = "(select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false"

const createdTables = [...flat.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1])
const policies = [...flat.matchAll(/create policy "[^"]+" on public\.(\w+) (.*?);/g)].map((m) => ({ table: m[1], body: m[2] }))

describe('supabase/schema.sql', () => {
  it('creates exactly the synced tables', () => {
    expect(createdTables.sort()).toEqual([...TABLES].sort())
  })

  it.each(TABLES)('%s has every column the old app syncs, user_id and updated_at', (t) => {
    const body = tableBody(t)
    expect(body).not.toBe('')
    // 古い 表（古い アプリが 使う）。プレイヤーの なまえは 新しい players 表だけ
    const legacy = (COLUMNS[t] as readonly string[]).filter((c) => !(t === 'profiles' && (c === 'name' || c === 'name_at')))
    for (const col of [...legacy, 'user_id', 'updated_at']) {
      expect(body, `${t}.${col}`).toMatch(new RegExp(`(^|, )"?${col}"? `))
    }
    expect(body).toMatch(/user_id uuid not null default auth\.uid\(\) references auth\.users ?\(id\) on delete cascade/)
    expect(body).toContain('updated_at timestamptz not null default now()')
  })

  it.each(TABLES)('%s primary key', (t) => {
    const body = tableBody(t)
    if (t === 'profiles') expect(body).toContain('primary key (user_id)')
    else expect(body).toContain('primary key (user_id, id)')
  })

  it.each(TABLES)('%s has RLS enabled', (t) => {
    expect(flat).toContain(`alter table public.${t} enable row level security;`)
  })

  it.each(TABLES)('%s has select/insert/update/delete policies limited to the owner', (t) => {
    const own = policies.filter((p) => p.table === t)
    const cmds = own.map((p) => p.body.match(/^for (\w+)/)?.[1]).sort()
    expect(cmds).toEqual(['delete', 'insert', 'select', 'update'])
    for (const p of own) {
      expect(p.body).toContain('to authenticated')
      if (p.body.startsWith('for insert')) expect(p.body.endsWith(`with check (${OWN})`)).toBe(true)
      else if (p.body.startsWith('for update')) expect(p.body.endsWith(`using (${OWN}) with check (${OWN})`)).toBe(true)
      else expect(p.body.endsWith(`using (${OWN})`)).toBe(true)
    }
  })

  it.each(TABLES)('%s: anon has no privileges, authenticated has only CRUD', (t) => {
    expect(flat).toContain(`revoke all on public.${t} from anon;`)
    expect(flat).toContain(`grant select, insert, update, delete on public.${t} to authenticated;`)
    expect(flat).not.toMatch(new RegExp(`grant [^;]* on public\\.${t} to (anon|public)`))
  })

  it.each(TABLES)('%s sets updated_at on insert and update', (t) => {
    expect(flat).toContain(
      `create or replace trigger ${t}_set_updated_at before insert or update on public.${t} for each row execute function public.set_updated_at();`,
    )
  })

  it('updated_at trigger runs after the merge trigger (name order)', () => {
    expect('_merge' < '_set_updated_at').toBe(true)
    expect(flat).toContain('new.updated_at := now()')
  })

  it('has light checks that the client always satisfies', () => {
    for (const t of ['creatures', 'stage_progress', 'question_stats', 'test_records'])
      expect(tableBody(t)).toContain('check (char_length(id) <= 64)')
    expect(tableBody('question_stats')).toContain("check (type in ('read', 'write'))")
    expect(tableBody('test_records')).toContain("check (kind is null or kind in ('stage', 'boss', 'grade'))")
    expect(tableBody('test_records')).toContain('check (grade between 1 and 6)')
    expect(tableBody('creatures')).toContain('check (exp >= 0 and count >= 0)')
  })

  it('limits sizes even on tables created before (drop then add constraint)', () => {
    for (const [t, c, check] of [
      ['question_stats', 'question_stats_char_len', 'check (char_length("char") <= 16)'],
      ['test_records', 'test_records_kind_len', 'check (kind is null or char_length(kind) <= 16)'],
      ['test_records', 'test_records_stage_id_len', 'check (stage_id is null or char_length(stage_id) <= 64)'],
      ['test_records', 'test_records_items_size', 'check (octet_length(items::text) < 65536)'],
    ]) {
      expect(sql).toContain(`alter table public.${t} drop constraint if exists ${c};`)
      expect(sql).toContain(`alter table public.${t} add constraint ${c} ${check};`)
    }
  })

  it('every policy is an owner-only policy (no other policies exist)', () => {
    expect(policies.length).toBe(TABLES.length * 4)
    expect(flat).not.toMatch(/using \(true\)|with check \(true\)/)
  })

  it('defines delete_my_account as security definer with an empty search_path, callable only by authenticated users', () => {
    const fn = flat.match(/create or replace function public\.delete_my_account\(\)(.*?)\$\$;/)?.[1] ?? ''
    expect(fn).toContain('security definer')
    expect(fn).toContain("set search_path = ''")
    expect(fn).toContain('delete from auth.users where id = auth.uid()')
    expect(flat).toContain('revoke execute on function public.delete_my_account() from public, anon;')
    expect(flat).toContain('grant execute on function public.delete_my_account() to authenticated;')
  })

  it('every function pins its search_path', () => {
    const fns = [...flat.matchAll(/create or replace function (public\.\w+)\(\)(.*?)\$\$/g)]
    expect(fns.length).toBeGreaterThan(1)
    for (const f of fns) expect(f[2], f[1]).toContain("set search_path = ''")
  })

  it('merges on the server too, so a stale upsert never lowers progress', () => {
    for (const t of ['profiles', 'creatures', 'stage_progress', 'question_stats'])
      expect(flat).toMatch(new RegExp(`create or replace trigger \\w+ before update on public\\.${t} for each row execute function public\\.\\w+\\(\\);`))
    expect(flat).toContain('new.exp := greatest(old.exp, new.exp)')
    expect(flat).toContain('new.cleared_at := least(old.cleared_at, new.cleared_at)')
  })
})
