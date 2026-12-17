-- エレモン: プレイヤー（1アカウントに 子どもを なんにんも）の 表と、今の 表からの 移しかえ。
-- schema.sql の あとに SQL エディタで 実行する（くり返し 実行しても よい・エラーに ならない）。
--
-- 考えかた（docs/elemon-accounts-setup.md も 見る）
-- - 今の 表（profiles・creatures・stage_progress・question_stats・test_records）は 形を 変えない。
--   キャッシュに 残った 古い アプリは、これまでどおり その表を 読み書きできる（失敗しない・ほかの 子の 記録と 混ざらない）。
-- - 新しい アプリは プレイヤーごとの 表（players・player_*）だけを 使う。
-- - 1人目の プレイヤーの id は アカウントの id（auth.users.id）と 同じ。今の 表の 行は 1人目の 行として 写す。
-- - SQL を 流した あとに 古い アプリが 今の 表に 書いた 行も、転送トリガーで 1人目の 行として 写す。
-- - 合わせ方は schema.sql と 同じ（数は 大きいほう・日時は 早いほう など）なので、何度 写しても 減らない。
-- - プレイヤーを 消すと 墓標（deleted_players）を 残す。墓標の ある プレイヤーは よみがえらない。
-- 日時（*_at）は 端末と 同じ ms の bigint。created_at・updated_at・deleted_at・consented_at は サーバーの 時刻。

-- ---------- 表 ----------

create table if not exists public.players (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id uuid not null,
  name text,
  name_at bigint,
  starter text,
  starter_at bigint,
  companion text,
  companion_at bigint,
  sound jsonb,
  sound_at bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint players_name_len check (name is null or char_length(name) between 1 and 16),
  constraint players_starter_len check (char_length(starter) <= 64),
  constraint players_companion_len check (char_length(companion) <= 64),
  constraint players_sound_size check (sound is null or octet_length(sound::text) < 1024),
  primary key (user_id, id)
);

create table if not exists public.player_creatures (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_id uuid not null,
  id text not null,
  exp integer not null default 0,
  count integer not null default 0,
  first_caught_at bigint,
  updated_at timestamptz not null default now(),
  constraint player_creatures_id_len check (char_length(id) <= 64),
  constraint player_creatures_nonneg check (exp >= 0 and count >= 0),
  primary key (user_id, player_id, id)
);

create table if not exists public.player_stage_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_id uuid not null,
  id text not null,
  best_read integer not null default 0,
  best_write integer not null default 0,
  best_practice integer not null default 0,
  boss_best integer not null default 0,
  cleared_at bigint,
  updated_at timestamptz not null default now(),
  constraint player_stage_progress_id_len check (char_length(id) <= 64),
  constraint player_stage_progress_nonneg check (best_read >= 0 and best_write >= 0 and best_practice >= 0 and boss_best >= 0),
  primary key (user_id, player_id, id)
);

create table if not exists public.player_question_stats (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_id uuid not null,
  id text not null,
  "char" text not null,
  type text not null,
  wrong integer not null default 0,
  "right" integer not null default 0,
  weakness double precision not null default 0,
  last_correct boolean,
  last_at bigint,
  updated_at timestamptz not null default now(),
  constraint player_question_stats_id_len check (char_length(id) <= 64),
  constraint player_question_stats_type check (type in ('read', 'write')),
  constraint player_question_stats_nonneg check (wrong >= 0 and "right" >= 0),
  constraint player_question_stats_char_len check (char_length("char") <= 16),
  primary key (user_id, player_id, id)
);

create table if not exists public.player_test_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  player_id uuid not null,
  id text not null,
  at bigint not null,
  grade integer not null,
  type text not null,
  kind text,
  stage_id text,
  score integer not null,
  max integer not null,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint player_test_records_id_len check (char_length(id) <= 64),
  constraint player_test_records_grade check (grade between 1 and 6),
  constraint player_test_records_type check (type in ('read', 'write')),
  constraint player_test_records_kind check (kind is null or kind in ('stage', 'boss', 'grade')),
  constraint player_test_records_stage_id_len check (stage_id is null or char_length(stage_id) <= 64),
  constraint player_test_records_items_size check (octet_length(items::text) < 65536),
  primary key (user_id, player_id, id)
);

-- 消した プレイヤー（墓標）。古い 端末が 送っても よみがえらせない
create table if not exists public.deleted_players (
  user_id uuid not null references auth.users (id) on delete cascade,
  id uuid not null,
  deleted_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- 保護者の 同意（13歳未満の 子の アカウント）。保護者の メールに 届いた コードで ログインした とき、アプリが 1行 書く
create table if not exists public.consents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id bigint generated always as identity,
  kind text not null,
  policy_version text not null,
  consented_at timestamptz not null default now(),
  constraint consents_kind check (kind in ('parent')),
  constraint consents_policy_version_len check (char_length(policy_version) <= 32),
  primary key (user_id, id)
);

-- ---------- プレイヤーの 記録は プレイヤーの 行が ないと 入らない（外部キー） ----------
-- 消した プレイヤーの 記録を、古い 端末の 送る待ちが よみがえらせない（23503。アプリは「消された」と わかる）。
-- プレイヤーを 消すと 記録も いっしょに 消える（on delete cascade）。
-- 前に この SQL を 流した あとに できた「プレイヤーの 行の ない 記録」があれば、先に かたづける:
-- 消した プレイヤーの 分は 消し、それ以外は なまえなしの プレイヤーを 作る（何度 流しても 同じ）

delete from public.player_creatures r using public.deleted_players d where d.user_id = r.user_id and d.id = r.player_id;
delete from public.player_stage_progress r using public.deleted_players d where d.user_id = r.user_id and d.id = r.player_id;
delete from public.player_question_stats r using public.deleted_players d where d.user_id = r.user_id and d.id = r.player_id;
delete from public.player_test_records r using public.deleted_players d where d.user_id = r.user_id and d.id = r.player_id;
insert into public.players (user_id, id)
select distinct r.user_id, r.player_id from (
  select user_id, player_id from public.player_creatures
  union select user_id, player_id from public.player_stage_progress
  union select user_id, player_id from public.player_question_stats
  union select user_id, player_id from public.player_test_records
) r
on conflict (user_id, id) do nothing;

alter table public.player_creatures drop constraint if exists player_creatures_player_fk;
alter table public.player_creatures add constraint player_creatures_player_fk
  foreign key (user_id, player_id) references public.players (user_id, id) on delete cascade;
alter table public.player_stage_progress drop constraint if exists player_stage_progress_player_fk;
alter table public.player_stage_progress add constraint player_stage_progress_player_fk
  foreign key (user_id, player_id) references public.players (user_id, id) on delete cascade;
alter table public.player_question_stats drop constraint if exists player_question_stats_player_fk;
alter table public.player_question_stats add constraint player_question_stats_player_fk
  foreign key (user_id, player_id) references public.players (user_id, id) on delete cascade;
alter table public.player_test_records drop constraint if exists player_test_records_player_fk;
alter table public.player_test_records add constraint player_test_records_player_fk
  foreign key (user_id, player_id) references public.players (user_id, id) on delete cascade;

-- ---------- 権限（anon は 何も できない。authenticated も RLS で 自分の 行だけ） ----------

revoke all on public.players from anon;
grant select, insert, update, delete on public.players to authenticated;
revoke all on public.player_creatures from anon;
grant select, insert, update, delete on public.player_creatures to authenticated;
revoke all on public.player_stage_progress from anon;
grant select, insert, update, delete on public.player_stage_progress to authenticated;
revoke all on public.player_question_stats from anon;
grant select, insert, update, delete on public.player_question_stats to authenticated;
revoke all on public.player_test_records from anon;
grant select, insert, update, delete on public.player_test_records to authenticated;
-- 墓標は 読むだけ（書くのは プレイヤーを 消した ときの トリガー）
revoke all on public.deleted_players from anon, authenticated;
grant select on public.deleted_players to authenticated;
-- 同意は 読むのと、kind・policy_version だけの 追加（日時・user_id は サーバーが 入れる。変更・削除は できない）
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;
grant insert (kind, policy_version) on public.consents to authenticated;

-- ---------- 行レベルセキュリティ（自分の 行だけ。匿名ユーザーは 不可） ----------

alter table public.players enable row level security;
alter table public.player_creatures enable row level security;
alter table public.player_stage_progress enable row level security;
alter table public.player_question_stats enable row level security;
alter table public.player_test_records enable row level security;
alter table public.deleted_players enable row level security;
alter table public.consents enable row level security;

drop policy if exists "players_select_own" on public.players;
drop policy if exists "players_insert_own" on public.players;
drop policy if exists "players_update_own" on public.players;
drop policy if exists "players_delete_own" on public.players;
create policy "players_select_own" on public.players for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "players_insert_own" on public.players for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "players_update_own" on public.players for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "players_delete_own" on public.players for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "player_creatures_select_own" on public.player_creatures;
drop policy if exists "player_creatures_insert_own" on public.player_creatures;
drop policy if exists "player_creatures_update_own" on public.player_creatures;
drop policy if exists "player_creatures_delete_own" on public.player_creatures;
create policy "player_creatures_select_own" on public.player_creatures for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_creatures_insert_own" on public.player_creatures for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_creatures_update_own" on public.player_creatures for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_creatures_delete_own" on public.player_creatures for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "player_stage_progress_select_own" on public.player_stage_progress;
drop policy if exists "player_stage_progress_insert_own" on public.player_stage_progress;
drop policy if exists "player_stage_progress_update_own" on public.player_stage_progress;
drop policy if exists "player_stage_progress_delete_own" on public.player_stage_progress;
create policy "player_stage_progress_select_own" on public.player_stage_progress for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_stage_progress_insert_own" on public.player_stage_progress for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_stage_progress_update_own" on public.player_stage_progress for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_stage_progress_delete_own" on public.player_stage_progress for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "player_question_stats_select_own" on public.player_question_stats;
drop policy if exists "player_question_stats_insert_own" on public.player_question_stats;
drop policy if exists "player_question_stats_update_own" on public.player_question_stats;
drop policy if exists "player_question_stats_delete_own" on public.player_question_stats;
create policy "player_question_stats_select_own" on public.player_question_stats for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_question_stats_insert_own" on public.player_question_stats for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_question_stats_update_own" on public.player_question_stats for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_question_stats_delete_own" on public.player_question_stats for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "player_test_records_select_own" on public.player_test_records;
drop policy if exists "player_test_records_insert_own" on public.player_test_records;
drop policy if exists "player_test_records_update_own" on public.player_test_records;
drop policy if exists "player_test_records_delete_own" on public.player_test_records;
create policy "player_test_records_select_own" on public.player_test_records for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_test_records_insert_own" on public.player_test_records for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_test_records_update_own" on public.player_test_records for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "player_test_records_delete_own" on public.player_test_records for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "deleted_players_select_own" on public.deleted_players;
create policy "deleted_players_select_own" on public.deleted_players for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "consents_select_own" on public.consents;
drop policy if exists "consents_insert_own" on public.consents;
create policy "consents_select_own" on public.consents for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "consents_insert_own" on public.consents for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

-- ---------- updated_at と 合わせ方（schema.sql の 関数を そのまま 使う。列の 名前が 同じ） ----------
-- 同じ 時点の トリガーは 名前順に 動く。*_merge（m）の あとに *_set_updated_at（s）が 動く

create or replace function public.merge_players() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- name・companion・sound: 更新日時が 新しいほう（両方とも 日時なし＝0 か null なら、サーバーに あったほう）
  if old.name is not null and (new.name is null or coalesce(old.name_at, -1) > coalesce(new.name_at, -1)
      or (coalesce(old.name_at, 0) = 0 and coalesce(new.name_at, 0) = 0)) then
    new.name := old.name;
    new.name_at := old.name_at;
  end if;
  -- starter: 先に 決まっていたほう
  if old.starter is not null and (new.starter is null or coalesce(old.starter_at, 9223372036854775807) < coalesce(new.starter_at, 9223372036854775807)) then
    new.starter := old.starter;
    new.starter_at := old.starter_at;
  end if;
  if old.companion is not null and (new.companion is null or coalesce(old.companion_at, -1) > coalesce(new.companion_at, -1)
      or (coalesce(old.companion_at, 0) = 0 and coalesce(new.companion_at, 0) = 0)) then
    new.companion := old.companion;
    new.companion_at := old.companion_at;
  end if;
  if old.sound is not null and (new.sound is null or coalesce(old.sound_at, -1) > coalesce(new.sound_at, -1)
      or (coalesce(old.sound_at, 0) = 0 and coalesce(new.sound_at, 0) = 0)) then
    new.sound := old.sound;
    new.sound_at := old.sound_at;
  end if;
  new.created_at := old.created_at;
  return new;
end $$;

-- 墓標の ある プレイヤーは 作れない。外部キーと 同じ 23503 にして、アプリが「この プレイヤーは 消された」と わかるように する
create or replace function public.players_not_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.deleted_players d where d.user_id = new.user_id and d.id = new.id) then
    raise exception 'player % was deleted', new.id using errcode = '23503';
  end if;
  return new;
end $$;

-- プレイヤーを 消したら: 墓標を 残し、その プレイヤーの 記録を 消す。1人目なら 今の 表の 行も 消す
-- （アカウントごと 消す ときは auth.users の cascade で ここに 来る。そのときは 墓標を 残さない）
create or replace function public.players_after_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = old.user_id) then
    insert into public.deleted_players (user_id, id) values (old.user_id, old.id) on conflict do nothing;
  end if;
  delete from public.player_creatures where user_id = old.user_id and player_id = old.id;
  delete from public.player_stage_progress where user_id = old.user_id and player_id = old.id;
  delete from public.player_question_stats where user_id = old.user_id and player_id = old.id;
  delete from public.player_test_records where user_id = old.user_id and player_id = old.id;
  if old.id = old.user_id then
    delete from public.profiles where user_id = old.user_id;
    delete from public.creatures where user_id = old.user_id;
    delete from public.stage_progress where user_id = old.user_id;
    delete from public.question_stats where user_id = old.user_id;
    delete from public.test_records where user_id = old.user_id;
  end if;
  return null;
end $$;

create or replace trigger players_merge before update on public.players for each row execute function public.merge_players();
create or replace trigger players_not_deleted before insert on public.players for each row execute function public.players_not_deleted();
create or replace trigger players_after_delete after delete on public.players for each row execute function public.players_after_delete();
create or replace trigger player_creatures_merge before update on public.player_creatures for each row execute function public.merge_creatures();
create or replace trigger player_stage_progress_merge before update on public.player_stage_progress for each row execute function public.merge_stage_progress();
create or replace trigger player_question_stats_merge before update on public.player_question_stats for each row execute function public.merge_question_stats();

create or replace trigger players_set_updated_at before insert or update on public.players for each row execute function public.set_updated_at();
create or replace trigger player_creatures_set_updated_at before insert or update on public.player_creatures for each row execute function public.set_updated_at();
create or replace trigger player_stage_progress_set_updated_at before insert or update on public.player_stage_progress for each row execute function public.set_updated_at();
create or replace trigger player_question_stats_set_updated_at before insert or update on public.player_question_stats for each row execute function public.set_updated_at();
create or replace trigger player_test_records_set_updated_at before insert or update on public.player_test_records for each row execute function public.set_updated_at();

-- ---------- 古い アプリの 書きこみを 1人目へ 写す（転送トリガー） ----------
-- 失敗しても 古い アプリの 書きこみは 止めない（警告だけ）。1人目が 墓標なら 写さない。

create or replace function public.legacy_first_player(uid uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.deleted_players d where d.user_id = uid and d.id = uid) then
    return false;
  end if;
  insert into public.players (user_id, id, name, name_at) values (uid, uid, 'プレイヤー1', 0) on conflict (user_id, id) do nothing;
  return true;
end $$;

revoke execute on function public.legacy_first_player(uuid) from public, anon, authenticated;

create or replace function public.forward_legacy_profiles() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.legacy_first_player(new.user_id) then
      update public.players set starter = new.starter, starter_at = new.starter_at, companion = new.companion,
        companion_at = new.companion_at, sound = new.sound, sound_at = new.sound_at
        where user_id = new.user_id and id = new.user_id;
    end if;
  exception when others then
    raise warning 'forward_legacy_profiles: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.forward_legacy_creatures() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.legacy_first_player(new.user_id) then
      insert into public.player_creatures (user_id, player_id, id, exp, count, first_caught_at)
        values (new.user_id, new.user_id, new.id, new.exp, new.count, new.first_caught_at)
        on conflict (user_id, player_id, id) do update
          set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at;
    end if;
  exception when others then
    raise warning 'forward_legacy_creatures: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.forward_legacy_stage_progress() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.legacy_first_player(new.user_id) then
      insert into public.player_stage_progress (user_id, player_id, id, best_read, best_write, best_practice, boss_best, cleared_at)
        values (new.user_id, new.user_id, new.id, new.best_read, new.best_write, new.best_practice, new.boss_best, new.cleared_at)
        on conflict (user_id, player_id, id) do update
          set best_read = excluded.best_read, best_write = excluded.best_write, best_practice = excluded.best_practice,
            boss_best = excluded.boss_best, cleared_at = excluded.cleared_at;
    end if;
  exception when others then
    raise warning 'forward_legacy_stage_progress: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.forward_legacy_question_stats() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.legacy_first_player(new.user_id) then
      insert into public.player_question_stats (user_id, player_id, id, "char", type, wrong, "right", weakness, last_correct, last_at)
        values (new.user_id, new.user_id, new.id, new."char", new.type, new.wrong, new."right", new.weakness, new.last_correct, new.last_at)
        on conflict (user_id, player_id, id) do update
          set "char" = excluded."char", type = excluded.type, wrong = excluded.wrong, "right" = excluded."right",
            weakness = excluded.weakness, last_correct = excluded.last_correct, last_at = excluded.last_at;
    end if;
  exception when others then
    raise warning 'forward_legacy_question_stats: %', sqlerrm;
  end;
  return null;
end $$;

create or replace function public.forward_legacy_test_records() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if public.legacy_first_player(new.user_id) then
      insert into public.player_test_records (user_id, player_id, id, at, grade, type, kind, stage_id, score, max, items)
        values (new.user_id, new.user_id, new.id, new.at, new.grade, new.type, new.kind, new.stage_id, new.score, new.max, new.items)
        on conflict (user_id, player_id, id) do nothing;
    end if;
  exception when others then
    raise warning 'forward_legacy_test_records: %', sqlerrm;
  end;
  return null;
end $$;

create or replace trigger profiles_forward after insert or update on public.profiles for each row execute function public.forward_legacy_profiles();
create or replace trigger creatures_forward after insert or update on public.creatures for each row execute function public.forward_legacy_creatures();
create or replace trigger stage_progress_forward after insert or update on public.stage_progress for each row execute function public.forward_legacy_stage_progress();
create or replace trigger question_stats_forward after insert or update on public.question_stats for each row execute function public.forward_legacy_question_stats();
create or replace trigger test_records_forward after insert or update on public.test_records for each row execute function public.forward_legacy_test_records();

-- ---------- 今の 表の 行を 1人目へ 写す（何度 流しても 同じ。合わせ方で 減らない） ----------

insert into public.players (user_id, id, name, name_at, starter, starter_at, companion, companion_at, sound, sound_at)
select u.user_id, u.user_id, 'プレイヤー1', 0, p.starter, p.starter_at, p.companion, p.companion_at, p.sound, p.sound_at
from (
  select user_id from public.profiles
  union select user_id from public.creatures
  union select user_id from public.stage_progress
  union select user_id from public.question_stats
  union select user_id from public.test_records
) u
left join public.profiles p on p.user_id = u.user_id
where not exists (select 1 from public.deleted_players d where d.user_id = u.user_id and d.id = u.user_id)
on conflict (user_id, id) do update
  set starter = excluded.starter, starter_at = excluded.starter_at, companion = excluded.companion,
    companion_at = excluded.companion_at, sound = excluded.sound, sound_at = excluded.sound_at;

insert into public.player_creatures (user_id, player_id, id, exp, count, first_caught_at)
select c.user_id, c.user_id, c.id, c.exp, c.count, c.first_caught_at from public.creatures c
where exists (select 1 from public.players p where p.user_id = c.user_id and p.id = c.user_id)
on conflict (user_id, player_id, id) do update
  set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at;

insert into public.player_stage_progress (user_id, player_id, id, best_read, best_write, best_practice, boss_best, cleared_at)
select s.user_id, s.user_id, s.id, s.best_read, s.best_write, s.best_practice, s.boss_best, s.cleared_at from public.stage_progress s
where exists (select 1 from public.players p where p.user_id = s.user_id and p.id = s.user_id)
on conflict (user_id, player_id, id) do update
  set best_read = excluded.best_read, best_write = excluded.best_write, best_practice = excluded.best_practice,
    boss_best = excluded.boss_best, cleared_at = excluded.cleared_at;

insert into public.player_question_stats (user_id, player_id, id, "char", type, wrong, "right", weakness, last_correct, last_at)
select q.user_id, q.user_id, q.id, q."char", q.type, q.wrong, q."right", q.weakness, q.last_correct, q.last_at from public.question_stats q
where exists (select 1 from public.players p where p.user_id = q.user_id and p.id = q.user_id)
on conflict (user_id, player_id, id) do update
  set "char" = excluded."char", type = excluded.type, wrong = excluded.wrong, "right" = excluded."right",
    weakness = excluded.weakness, last_correct = excluded.last_correct, last_at = excluded.last_at;

insert into public.player_test_records (user_id, player_id, id, at, grade, type, kind, stage_id, score, max, items)
select t.user_id, t.user_id, t.id, t.at, t.grade, t.type, t.kind, t.stage_id, t.score, t.max, t.items from public.test_records t
where exists (select 1 from public.players p where p.user_id = t.user_id and p.id = t.user_id)
on conflict (user_id, player_id, id) do nothing;
