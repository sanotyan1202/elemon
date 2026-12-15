# エレモン 計画8：ログイン（Google）とサーバー保存（Supabase） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Google ログインを必須にし、遊びの記録を端末（IndexedDB）とサーバー（Supabase）の両方に置いて同期する。

**Architecture:** 記録の読み書きは今までどおり `src/storage/db.ts` の Store（IndexedDB）。Store の書きこみごとに「送る待ちの列」（Dexie の `outbox` 表）に行を積み、`src/sync/` の同期係がネットにつながっているときに Supabase へ upsert する。ログイン直後はサーバーの全行を読み、項目ごとの規則で端末の記録と合わせる。ログインは `@supabase/supabase-js` の Google OAuth（PKCE、HashRouter と両立するよう `flowType: 'pkce'` とリダイレクト先を `…/elemon/` の ? クエリで受ける）。

**Tech Stack:** 今まで＋ `@supabase/supabase-js`（依存を1つ足す）。

**Spec:** `docs/superpowers/specs/2026-12-16-elemon-accounts-design.md`（§5.3 で Google のみ）

## Global Constraints
- ログイン必須。ログイン方法は Google だけ。ログインしていなければログイン画面（「Googleで ログイン」）だけを出す
- Supabase の URL と公開キーは `.env.local` の `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`（ビルド時に埋め込む。公開してよい値）。secret / service role キーはどこにも入れない
- サーバーの表（全部 user_id + RLS「自分の行だけ」）: profiles, creatures, stage_progress, question_stats, test_records。作り方は `supabase/schema.sql`（ユーザーが SQL エディタで実行）
- 合わせ方: 数値（exp, count, best_*, boss_best, right, wrong）は大きいほう、cleared_at・first_caught_at は早いほう（null でないほう）、weakness・last_correct は last_at が新しいほう、test_records は id で両方残す、profile の companion・sound は「更新日時」が新しいほう、starter は先に決まっていたほう
- 最初のログインで、端末に今までの記録があれば「この きろくを このアカウントに うつす？」（はい→合わせて送る／いいえ→端末の記録を消してサーバーの記録で始める）。サーバーにも記録がない新しいアカウントで端末も空なら、モンスター選びから
- ログアウト（せってい）: 送る待ちが空になるまで送る。送れない（オフライン）ときは「ネットに つながってから ログアウトしてね」でやめる。送れたら端末の記録を全部消してログイン画面へ
- アカウント削除（せってい、2回確認）: サーバーの自分の行と auth のユーザーを消す（`delete_my_account()` という security definer の関数を schema.sql に用意）→ 端末も消す
- オフラインでも遊べる（ログイン済みの端末）。つながったら送る
- テストでは Supabase をにせもの（同じ形のインターフェース）に差しかえる。本物のネットに出ない
- 画面の文言はひらがな中心。UTF-8（BOMなし）・LF。360×640

## Review Focus
1. RLS: schema.sql の全表で RLS 有効・ポリシーは `auth.uid() = user_id` だけ（他人の行が読めない・書けない）
2. オフラインで遊んだ分が、つながったときに失われず送られる（送る途中で失敗しても列に残る）
3. 2台で遊んだ記録を合わせても、経験値やクリアが減らない
4. ログアウトで未送信の記録が消えない
5. ログインのリダイレクトから戻ったとき（URL の ?code=…）に、HashRouter の画面がこわれない

---

### Task 1: サーバーの表（schema.sql）と同期の型
- `supabase/schema.sql`: 5つの表（列は spec §3.3、主キーは (user_id, id)。test_records は (user_id, id)）、updated_at、RLS（select/insert/update/delete すべて `auth.uid() = user_id`）、`delete_my_account()`（security definer、自分の行と auth.users の自分を消す）
- `src/sync/rows.ts`: 端末の型 ⇄ サーバーの行（snake_case）の変換と、`mergeRow(kind, local, remote)`（Global Constraints の合わせ方）
- テスト: 変換の往復、合わせ方の各規則、schema.sql の全表に RLS とポリシーがあることを文字列で確かめるテスト
- コミット: `feat: supabase schema with RLS and row merge rules`

### Task 2: 送る待ちの列と同期係
- Dexie version 5: `outbox`（++seq, table, key, row, at）。Store の書きこみ（recordAnswer, saveTestRecord, stage/creature/profile 更新など）ごとに、変わった行を outbox に積む（同じ表・キーは最新だけにまとめてよい）
- `src/sync/sync.ts`: `createSync({ store, remote, online })` — `flush()`（outbox を順に upsert、成功分だけ消す、失敗は残して後で再試行・指数で待つ）、`pullAndMerge()`（サーバーの全行を読み mergeRow で端末に書く→合わせた結果を送る）、`pendingCount()`
- `remote` はインターフェース（`upsert(table, rows)`, `selectAll(table)`）。本物は supabase-js、テストはメモリのにせもの
- テスト: オフライン→オンラインで送られる、失敗で残る、2台分の合わせで値が減らない、同じ行の連続更新がまとまる
- コミット: `feat: outbox and sync engine`

### Task 3: ログイン・ログアウト・アカウント削除の画面
- `src/sync/supabase.ts`（クライアント作成。env がなければ「せってい が たりない」画面）
- App: 起動時にセッションを確かめ、なければログイン画面。OAuth の戻り（?code=）を受けてから HashRouter を描く
- ログイン後: 端末に記録があり、このアカウントで初めてなら「この きろくを このアカウントに うつす？」→ pullAndMerge / 消してから pull。その後モンスター未選択ならモンスター選び
- 同期係を起動（オンラインになったら flush、5秒ごとに outbox を確認、アプリが隠れるとき flush）
- せってい: アカウント（Google のメールを表示）、ログアウト（未送信があれば送る、オフラインなら止める）、アカウント削除（2回確認）
- しゅってん（出典）ページ: 保存しているもの・消し方の短い説明。プライバシーポリシーと利用規約のページ（文案）
- テスト: ログインしていないとログイン画面だけ、移すかの質問、ログアウトの止め方、削除
- コミット: `feat: Google login, first-login migration, logout and account deletion`

### Task 4: 使い方の説明
- `docs/supabase-setup.md`: Supabase / Google Cloud の設定手順（ユーザーに渡したもの）と schema.sql の実行、`.env.local`、無料プランの注意（1週間で一時停止など）
- コミット: `docs: supabase setup`
