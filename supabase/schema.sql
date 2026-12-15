-- エレモン: Supabase の表（SQL エディタで1回実行する。くり返し実行してもエラーにならない）
-- すべての表は user_id（auth.users の id）を持ち、行レベルセキュリティ（RLS）で「自分の行だけ」読み書きできる。
-- 匿名ログイン（anonymous sign-in）のユーザーは読み書きできない。
-- 日時（*_at、at）は端末と同じ ms（Unix 時刻 × 1000）の bigint。
-- updated_at・created_at だけはサーバーの時刻（updated_at は追加・更新のたびにトリガーで now() にする）。
-- 注意: 表がすでにあると create table if not exists は何もしない（あとから足した制約は既存の表には入らない）。

-- ---------- 表 ----------

create table if not exists public.profiles (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  starter text,
  starter_at bigint,
  companion text,
  companion_at bigint,
  sound jsonb,
  sound_at bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_starter_len check (char_length(starter) <= 64),
  constraint profiles_companion_len check (char_length(companion) <= 64),
  primary key (user_id)
);

create table if not exists public.creatures (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  exp integer not null default 0,
  count integer not null default 0,
  first_caught_at bigint,
  updated_at timestamptz not null default now(),
  constraint creatures_id_len check (char_length(id) <= 64),
  constraint creatures_nonneg check (exp >= 0 and count >= 0),
  primary key (user_id, id)
);

create table if not exists public.stage_progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  best_read integer not null default 0,
  best_write integer not null default 0,
  best_practice integer not null default 0,
  boss_best integer not null default 0,
  cleared_at bigint,
  updated_at timestamptz not null default now(),
  constraint stage_progress_id_len check (char_length(id) <= 64),
  constraint stage_progress_nonneg check (best_read >= 0 and best_write >= 0 and best_practice >= 0 and boss_best >= 0),
  primary key (user_id, id)
);

create table if not exists public.question_stats (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  "char" text not null,
  type text not null,
  wrong integer not null default 0,
  "right" integer not null default 0,
  weakness double precision not null default 0,
  last_correct boolean,
  last_at bigint,
  updated_at timestamptz not null default now(),
  constraint question_stats_id_len check (char_length(id) <= 64),
  constraint question_stats_type check (type in ('read', 'write')),
  constraint question_stats_nonneg check (wrong >= 0 and "right" >= 0),
  primary key (user_id, id)
);

create table if not exists public.test_records (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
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
  constraint test_records_id_len check (char_length(id) <= 64),
  constraint test_records_grade check (grade between 1 and 6),
  constraint test_records_type check (type in ('read', 'write')),
  constraint test_records_kind check (kind is null or kind in ('stage', 'boss', 'grade')),
  primary key (user_id, id)
);

-- 大きすぎる値を入れられないように（アプリが送るのは char 1文字・stage_id 10文字ほど・items 数 KB まで）。
-- あとから足した制約なので、表がすでにあっても入るよう drop → add にする（何度実行してもよい）
alter table public.question_stats drop constraint if exists question_stats_char_len;
alter table public.question_stats add constraint question_stats_char_len check (char_length("char") <= 16);
alter table public.test_records drop constraint if exists test_records_kind_len;
alter table public.test_records add constraint test_records_kind_len check (kind is null or char_length(kind) <= 16);
alter table public.test_records drop constraint if exists test_records_stage_id_len;
alter table public.test_records add constraint test_records_stage_id_len check (stage_id is null or char_length(stage_id) <= 64);
alter table public.test_records drop constraint if exists test_records_items_size;
alter table public.test_records add constraint test_records_items_size check (octet_length(items::text) < 65536);

-- ---------- 権限（anon は何もできない。authenticated も RLS で自分の行だけ） ----------

revoke all on public.profiles from anon;
grant select, insert, update, delete on public.profiles to authenticated;
revoke all on public.creatures from anon;
grant select, insert, update, delete on public.creatures to authenticated;
revoke all on public.stage_progress from anon;
grant select, insert, update, delete on public.stage_progress to authenticated;
revoke all on public.question_stats from anon;
grant select, insert, update, delete on public.question_stats to authenticated;
revoke all on public.test_records from anon;
grant select, insert, update, delete on public.test_records to authenticated;

-- ---------- 行レベルセキュリティ（自分の行だけ。匿名ユーザーは不可） ----------
-- (select auth.uid()) と書くと、行ごとではなく1回だけ評価される（Supabase の auth_rls_initplan）

alter table public.profiles enable row level security;
alter table public.creatures enable row level security;
alter table public.stage_progress enable row level security;
alter table public.question_stats enable row level security;
alter table public.test_records enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "profiles_insert_own" on public.profiles for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "profiles_delete_own" on public.profiles for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "creatures_select_own" on public.creatures;
drop policy if exists "creatures_insert_own" on public.creatures;
drop policy if exists "creatures_update_own" on public.creatures;
drop policy if exists "creatures_delete_own" on public.creatures;
create policy "creatures_select_own" on public.creatures for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "creatures_insert_own" on public.creatures for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "creatures_update_own" on public.creatures for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "creatures_delete_own" on public.creatures for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "stage_progress_select_own" on public.stage_progress;
drop policy if exists "stage_progress_insert_own" on public.stage_progress;
drop policy if exists "stage_progress_update_own" on public.stage_progress;
drop policy if exists "stage_progress_delete_own" on public.stage_progress;
create policy "stage_progress_select_own" on public.stage_progress for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "stage_progress_insert_own" on public.stage_progress for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "stage_progress_update_own" on public.stage_progress for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "stage_progress_delete_own" on public.stage_progress for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "question_stats_select_own" on public.question_stats;
drop policy if exists "question_stats_insert_own" on public.question_stats;
drop policy if exists "question_stats_update_own" on public.question_stats;
drop policy if exists "question_stats_delete_own" on public.question_stats;
create policy "question_stats_select_own" on public.question_stats for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "question_stats_insert_own" on public.question_stats for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "question_stats_update_own" on public.question_stats for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "question_stats_delete_own" on public.question_stats for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

drop policy if exists "test_records_select_own" on public.test_records;
drop policy if exists "test_records_insert_own" on public.test_records;
drop policy if exists "test_records_update_own" on public.test_records;
drop policy if exists "test_records_delete_own" on public.test_records;
create policy "test_records_select_own" on public.test_records for select to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "test_records_insert_own" on public.test_records for insert to authenticated
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "test_records_update_own" on public.test_records for update to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false)
  with check ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);
create policy "test_records_delete_own" on public.test_records for delete to authenticated
  using ((select auth.uid()) = user_id and coalesce(((select auth.jwt())->>'is_anonymous')::boolean, false) = false);

-- ---------- updated_at（追加・更新のたびにサーバーの時刻） ----------

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- 同じ時点のトリガーは名前順に動く。*_merge（m）のあとに *_set_updated_at（s）が動く
create or replace trigger profiles_set_updated_at before insert or update on public.profiles for each row execute function public.set_updated_at();
create or replace trigger creatures_set_updated_at before insert or update on public.creatures for each row execute function public.set_updated_at();
create or replace trigger stage_progress_set_updated_at before insert or update on public.stage_progress for each row execute function public.set_updated_at();
create or replace trigger question_stats_set_updated_at before insert or update on public.question_stats for each row execute function public.set_updated_at();
create or replace trigger test_records_set_updated_at before insert or update on public.test_records for each row execute function public.set_updated_at();

-- ---------- サーバー側の合わせ方 ----------
-- 端末は行まるごとを upsert する。古い記録を持つ端末が送っても減らないよう、
-- 更新のときにアプリ（src/sync/rows.ts の mergeRow）と同じ規則でサーバーの値と合わせる。

create or replace function public.merge_profiles() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- starter: 先に決まっていたほう
  if old.starter is not null and (new.starter is null or coalesce(old.starter_at, 9223372036854775807) < coalesce(new.starter_at, 9223372036854775807)) then
    new.starter := old.starter;
    new.starter_at := old.starter_at;
  end if;
  -- companion・sound: 更新日時が新しいほう（両方とも日時なし＝0 か null なら、サーバーにあったほう）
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

create or replace function public.merge_creatures() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.exp := greatest(old.exp, new.exp);
  new.count := greatest(old.count, new.count);
  new.first_caught_at := least(old.first_caught_at, new.first_caught_at);
  return new;
end $$;

create or replace function public.merge_stage_progress() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.best_read := greatest(old.best_read, new.best_read);
  new.best_write := greatest(old.best_write, new.best_write);
  new.best_practice := greatest(old.best_practice, new.best_practice);
  new.boss_best := greatest(old.boss_best, new.boss_best);
  new.cleared_at := least(old.cleared_at, new.cleared_at);
  return new;
end $$;

create or replace function public.merge_question_stats() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.wrong := greatest(old.wrong, new.wrong);
  new."right" := greatest(old."right", new."right");
  -- 苦手度と最後の正誤: last_at が新しいほう
  if coalesce(old.last_at, -1) > coalesce(new.last_at, -1) then
    new.weakness := old.weakness;
    new.last_correct := old.last_correct;
    new.last_at := old.last_at;
  end if;
  return new;
end $$;

create or replace trigger profiles_merge before update on public.profiles for each row execute function public.merge_profiles();
create or replace trigger creatures_merge before update on public.creatures for each row execute function public.merge_creatures();
create or replace trigger stage_progress_merge before update on public.stage_progress for each row execute function public.merge_stage_progress();
create or replace trigger question_stats_merge before update on public.question_stats for each row execute function public.merge_question_stats();

-- ---------- アカウント削除 ----------
-- 呼んだ人自身を auth.users から消す。各表の行は on delete cascade で消える。

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
