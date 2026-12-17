// supabase/schema.sql と supabase/players.sql を、手元の Postgres（PGlite・WASM）で 流して 確かめる。
// Supabase の auth スキーマ（auth.users・auth.uid()・auth.jwt()）と ロール（anon・authenticated）は にせもの。
// 使いかた（リポジトリの 外の 作業フォルダで。アプリの 依存には 入れない）:
//   mkdir %TEMP%\pgcheck && cd %TEMP%\pgcheck && npm init -y && npm i @electric-sql/pglite@0.3.14
//   copy <repo>\supabase\check\players-check.mjs . && node players-check.mjs <repo>
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const repo = process.argv[2]
const schema = readFileSync(join(repo, 'supabase/schema.sql'), 'utf8')
const players = readFileSync(join(repo, 'supabase/players.sql'), 'utf8')

const db = new PGlite()
const A = '11111111-1111-1111-1111-111111111111'
const B = '22222222-2222-2222-2222-222222222222'
let failures = 0
const check = (label, cond, extra = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label} ${extra}`)
  if (!cond) failures++
}

await db.exec(`
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::json->>'sub', '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create role anon nologin;
create role authenticated nologin;
grant usage on schema public to anon, authenticated;
grant usage on schema auth to anon, authenticated;
insert into auth.users values ('${A}', 'a@example.com'), ('${B}', 'b@example.com');
`)

/** その人として 動かす（RLS が かかる） */
async function as(uid, sql) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated"}', false);`)
  try {
    return await db.query(sql)
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  }
}
async function asErr(uid, sql) {
  try {
    await as(uid, sql)
    return null
  } catch (e) {
    return e
  }
}
const q = async (sql) => (await db.query(sql)).rows

await db.exec(schema)
// 古い アプリが 書いた 行（A）
await as(A, `insert into public.profiles (starter, starter_at, companion, companion_at, sound, sound_at) values ('seiryu', 5, 'seiryu', 6, '{"bgmOn":true}', 7)`)
await as(A, `insert into public.creatures (id, exp, count, first_caught_at) values ('seiryu', 40, 1, 5), ('g1-01', 10, 1, 9)`)
await as(A, `insert into public.stage_progress (id, best_read, best_write, best_practice, boss_best, cleared_at) values ('g1-01', 100, 0, 0, 0, null)`)
await as(A, `insert into public.question_stats (id, "char", type, wrong, "right", weakness, last_correct, last_at) values ('q1', '一', 'read', 1, 2, 0.5, true, 10)`)
await as(A, `insert into public.test_records (id, at, grade, type, score, max, items) values ('t1', 1, 1, 'read', 1, 2, '[]')`)

// 1回目
await db.exec(players)
check('player 1 created with id = user id', (await q(`select id, name, starter from public.players`)).length === 1)
const p1 = (await q(`select * from public.players where id = '${A}'`))[0]
check('player 1 has the legacy profile', p1?.starter === 'seiryu' && p1?.companion === 'seiryu' && p1?.name === 'プレイヤー1')
check('creatures copied', (await q(`select * from public.player_creatures where player_id = '${A}'`)).length === 2)
check('stage copied', (await q(`select * from public.player_stage_progress`)).length === 1)
check('stats copied', (await q(`select * from public.player_question_stats`)).length === 1)
check('tests copied', (await q(`select * from public.player_test_records`)).length === 1)

// 2回目（くり返し 流しても よい）
await db.exec(players)
check('re-run keeps one player', (await q(`select * from public.players`)).length === 1)
check('re-run keeps rows', (await q(`select * from public.player_creatures`)).length === 2)
// schema.sql を もう一度 流しても こわれない
await db.exec(schema)
await db.exec(players)
check('schema.sql + players.sql re-run ok', (await q(`select * from public.player_creatures`)).length === 2)

// 古い アプリ（今の 表への upsert。schema.sql と 同じ on conflict）は そのまま 動き、1人目へ 写る
await as(A, `insert into public.creatures (id, exp, count, first_caught_at) values ('seiryu', 70, 2, 5) on conflict (user_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at`)
await as(A, `insert into public.creatures (id, exp, count, first_caught_at) values ('g1-02', 3, 1, 20) on conflict (user_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at`)
const fwd = await q(`select id, exp, count from public.player_creatures where player_id = '${A}' order by id`)
check('old app upsert forwarded (update)', fwd.find((r) => r.id === 'seiryu')?.exp === 70, JSON.stringify(fwd))
check('old app upsert forwarded (insert)', fwd.some((r) => r.id === 'g1-02'))
await as(A, `insert into public.profiles (companion, companion_at) values ('g1-01', 100) on conflict (user_id) do update set companion = excluded.companion, companion_at = excluded.companion_at`)
check('old app profile forwarded', (await q(`select companion from public.players where id = '${A}'`))[0].companion === 'g1-01')
await as(A, `insert into public.question_stats (id, "char", type, wrong, "right", weakness, last_correct, last_at) values ('q1', '一', 'read', 0, 0, 0.1, false, 5) on conflict (user_id, id) do update set wrong = excluded.wrong, "right" = excluded."right", weakness = excluded.weakness, last_correct = excluded.last_correct, last_at = excluded.last_at`)
const qs = (await q(`select wrong, "right", weakness from public.player_question_stats where player_id = '${A}'`))[0]
check('stale old-app stat does not lower values', qs.wrong === 1 && qs.right === 2 && qs.weakness === 0.5, JSON.stringify(qs))
// 古い アプリが 読むのは 今の 表（自分の行だけ）
const legacyRead = await as(A, `select * from public.creatures order by id`)
check('old app still reads the legacy table', legacyRead.rows.length === 3)

// 新しい アプリ: 2人目を 作って 記録を 書く
const P2 = '33333333-3333-3333-3333-333333333333'
await as(A, `insert into public.players (user_id, id, name, name_at) values ('${A}', '${P2}', 'じろう', 1) on conflict (user_id, id) do update set name = excluded.name, name_at = excluded.name_at`)
await as(A, `insert into public.player_creatures (user_id, player_id, id, exp, count, first_caught_at) values ('${A}', '${P2}', 'byakko', 5, 1, 1) on conflict (user_id, player_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at`)
await as(A, `insert into public.player_creatures (user_id, player_id, id, exp, count, first_caught_at) values ('${A}', '${P2}', 'byakko', 2, 1, 1) on conflict (user_id, player_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at`)
check('merge on the new table keeps the larger exp', (await q(`select exp from public.player_creatures where player_id = '${P2}'`))[0].exp === 5)
// 名前: 古い 日時は 負ける
await as(A, `insert into public.players (user_id, id, name, name_at, starter) values ('${A}', '${P2}', 'old', 0, 'byakko') on conflict (user_id, id) do update set name = excluded.name, name_at = excluded.name_at, starter = excluded.starter`)
const p2 = (await q(`select name, starter from public.players where id = '${P2}'`))[0]
check('older name does not win, profile columns merge', p2.name === 'じろう' && p2.starter === 'byakko', JSON.stringify(p2))
// 部分の upsert（名前なし）でも 失敗しない（null の 名前は 古いほう）
await as(A, `insert into public.players (user_id, id, companion, companion_at) values ('${A}', '${P2}', 'byakko', 9) on conflict (user_id, id) do update set companion = excluded.companion, companion_at = excluded.companion_at`)
check('partial profile upsert keeps the name', (await q(`select name from public.players where id = '${P2}'`))[0].name === 'じろう')

// ほかの 人（B）は 見えない・書けない
check('B sees no players of A', (await as(B, `select * from public.players`)).rows.length === 0)
check('B sees no rows of A', (await as(B, `select * from public.player_creatures`)).rows.length === 0)
check('B cannot write as A', !!(await asErr(B, `insert into public.player_creatures (user_id, player_id, id) values ('${A}', '${P2}', 'x')`)))
check('anon cannot read', !!(await (async () => { try { await db.exec(`set role anon`); await db.query(`select * from public.players`); return null } catch (e) { return e } finally { await db.exec('reset role') } })()))

// 同意: kind と policy_version だけ 書ける。日時は サーバー
await as(A, `insert into public.consents (kind, policy_version) values ('parent', '2026-12-17')`)
check('consent recorded with the server time', (await q(`select * from public.consents`))[0]?.consented_at instanceof Date)
check('consent time cannot be set by the client', !!(await asErr(A, `insert into public.consents (kind, policy_version, consented_at) values ('parent', 'x', now() - interval '1 year')`)))
check('consent cannot be changed', !!(await asErr(A, `update public.consents set policy_version = 'y'`)) || (await q(`select policy_version from public.consents`))[0].policy_version === '2026-12-17')
check('B cannot read the consent of A', (await as(B, `select * from public.consents`)).rows.length === 0)

// プレイヤーを 消す（2人目）→ 記録も 消え、墓標が 残り、よみがえらない
await as(A, `delete from public.players where id = '${P2}'`)
check('deleted player rows are gone', (await q(`select * from public.player_creatures where player_id = '${P2}'`)).length === 0)
check('tombstone left', (await q(`select * from public.deleted_players where id = '${P2}'`)).length === 1)
const resurrect = await asErr(A, `insert into public.players (user_id, id, name, name_at) values ('${A}', '${P2}', 'x', 5) on conflict (user_id, id) do update set name = excluded.name`)
check('a deleted player cannot come back (23503)', resurrect?.code === '23503', resurrect?.code)
// 消された プレイヤーで あそび続けた 端末の 送る待ち（記録の 行）も 入らない
const ghost = await asErr(A, `insert into public.player_creatures (user_id, player_id, id, exp, count, first_caught_at) values ('${A}', '${P2}', 'ghost', 1, 1, 1) on conflict (user_id, player_id, id) do update set exp = excluded.exp`)
check('rows of a deleted player are rejected (23503)', ghost?.code === '23503', ghost?.code)
check('…and nothing reappears', (await q(`select * from public.player_creatures where player_id = '${P2}'`)).length === 0)
const noPlayer = await asErr(A, `insert into public.player_stage_progress (user_id, player_id, id) values ('${A}', '44444444-4444-4444-4444-444444444444', 'x')`)
check('rows of a player that does not exist are rejected (23503)', noPlayer?.code === '23503', noPlayer?.code)
check('B cannot read tombstones of A', (await as(B, `select * from public.deleted_players`)).rows.length === 0)
check('client cannot write tombstones', !!(await asErr(A, `insert into public.deleted_players (user_id, id) values ('${A}', '${B}')`)))

// 1人目を 消す → 今の 表の 行も 消え、SQL を もう一度 流しても よみがえらない。古い アプリの 書きこみも 写さない（失敗もしない）
await as(A, `delete from public.players where id = '${A}'`)
check('legacy rows of player 1 are deleted', (await q(`select * from public.creatures where user_id = '${A}'`)).length === 0)
await db.exec(players)
check('re-run does not bring back a deleted player 1', (await q(`select * from public.players where id = '${A}'`)).length === 0)
const oldWrite = await asErr(A, `insert into public.creatures (id, exp, count, first_caught_at) values ('zz', 1, 1, 1) on conflict (user_id, id) do update set exp = excluded.exp`)
check('old app write still succeeds after player 1 deletion', oldWrite === null, oldWrite?.message)
check('…and is not forwarded', (await q(`select * from public.players where id = '${A}'`)).length === 0)

// アカウントを 消す（delete_my_account）→ 全部 消える
await as(B, `insert into public.creatures (id, exp, count, first_caught_at) values ('seiryu', 1, 1, 1)`)
check('B legacy write creates B player 1', (await q(`select * from public.players where user_id = '${B}'`)).length === 1)
const del = await asErr(B, `select public.delete_my_account()`)
check('delete_my_account works with players', del === null, del?.message)
for (const t of ['players', 'player_creatures', 'deleted_players', 'consents', 'creatures']) {
  check(`no rows of B left in ${t}`, (await q(`select * from public.${t} where user_id = '${B}'`)).length === 0)
}
const delA = await asErr(A, `select public.delete_my_account()`)
check('delete_my_account works with tombstones and consents', delA === null, delA?.message)
for (const t of ['players', 'deleted_players', 'consents', 'creatures']) {
  check(`no rows of A left in ${t}`, (await q(`select * from public.${t} where user_id = '${A}'`)).length === 0)
}
check('legacy_first_player is not callable by users', !!(await asErr(A, `select public.legacy_first_player('${A}')`)))

console.log(failures ? `\n${failures} FAILED` : '\nall ok')
process.exit(failures ? 1 : 0)
