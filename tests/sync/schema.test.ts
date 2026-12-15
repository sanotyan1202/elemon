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

const createdTables = [...flat.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1])
const policies = [...flat.matchAll(/create policy "[^"]+" on public\.(\w+) (.*?);/g)].map((m) => ({ table: m[1], body: m[2] }))

describe('supabase/schema.sql', () => {
  it('creates exactly the synced tables', () => {
    expect(createdTables.sort()).toEqual([...TABLES].sort())
  })

  it.each(TABLES)('%s has every synced column, user_id and updated_at', (t) => {
    const body = tableBody(t)
    expect(body).not.toBe('')
    for (const col of [...COLUMNS[t], 'user_id', 'updated_at']) {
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
      if (p.body.startsWith('for insert')) expect(p.body).toMatch(/with check \(auth\.uid\(\) = user_id\)$/)
      else if (p.body.startsWith('for update'))
        expect(p.body).toMatch(/using \(auth\.uid\(\) = user_id\) with check \(auth\.uid\(\) = user_id\)$/)
      else expect(p.body).toMatch(/using \(auth\.uid\(\) = user_id\)$/)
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
