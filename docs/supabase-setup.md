# Supabase と Google ログインの準備

エレモンは、Google でログインした人の遊びの記録を Supabase（Postgres）に保存します。
この文書は、そのためにした準備（2026-12-16 時点で済んでいるもの）と、やり直すときの手順をまとめたものです。

- Supabase のプロジェクト: `https://sfqiuntimsqhoyepfvhr.supabase.co`
- 公開アドレス: `https://sanotyan1202.github.io/elemon/`
- 開発用アドレス: `http://localhost:5173/`

アプリに入れるのは **公開してよいキー（anon key / `sb_publishable_…`）だけ** です。
`service_role` キーや `sb_secret_…` キーは、アプリにも `.env.local` にもリポジトリにも入れません。

## 1. Supabase のプロジェクト

1. https://supabase.com でアカウントを作り、New project でプロジェクトを作る（Free プラン）。
   リージョンは Northeast Asia (Tokyo)（エレモンのプロジェクトはこれ。プライバシーポリシーにも「東京の サーバー」と書いている）。データベースのパスワードは自分で保管する（アプリには使わない）。
2. Project Settings → API（または Connect）で次の2つを控える。
   - Project URL（`https://<project-ref>.supabase.co`）
   - Publishable key（`sb_publishable_…`。古い画面では anon public key）

## 2. Google Cloud の OAuth クライアント

1. https://console.cloud.google.com でプロジェクトを作る（または既存のものを使う）。
2. 「Google Auth Platform」（旧「OAuth 同意画面」）を設定する。
   - アプリ名: エレモン、サポートのメール、デベロッパーの連絡先
   - 対象（Audience）: 外部（External）
   - スコープ: `openid`、`.../auth/userinfo.email`、`.../auth/userinfo.profile` だけ（追加の審査が要らない基本のもの）
3. クライアント（Clients）→ クライアントを作成 → 種類は「ウェブ アプリケーション」。
   - 承認済みの JavaScript 生成元: `https://sanotyan1202.github.io`、`http://localhost:5173`
   - 承認済みのリダイレクト URI: **`https://sfqiuntimsqhoyepfvhr.supabase.co/auth/v1/callback`**
     （Google から戻る先は Supabase。アプリのアドレスではない）
4. 作られた クライアント ID と クライアント シークレット を控える（シークレットは Supabase にだけ入れる）。

### テストユーザーと公開
- 公開ステータスが「テスト中」の間は、「テストユーザー」に入れた Google アカウントだけがログインできる（100人まで）。
  家族のアカウントをテストユーザーに入れておく。
- 一般公開するときは「アプリを公開」で「本番」にする。そのとき、ホームページ・プライバシーポリシー・利用規約の URL が要る
  （アプリ内の `#/privacy`・`#/terms`。いまの文面は下書きなので、公開前に見直す）。
  基本のスコープだけなので、厳しい審査は不要の見込み。

## 3. Supabase の Google ログイン

1. Supabase のダッシュボード → Authentication → Sign In / Providers → Google を有効にする。
2. 2. で控えた Client ID と Client Secret を入れて保存する。
3. Callback URL（`https://sfqiuntimsqhoyepfvhr.supabase.co/auth/v1/callback`）が、Google 側のリダイレクト URI と同じことを確かめる。
4. **Anonymous sign-ins（匿名ログイン）は OFF のまま** にする（Authentication → Sign In / Providers の設定）。
   schema.sql のポリシーは匿名ユーザーを拒否しますが、使わない入口は閉じておく。
5. メール＋パスワードのログインは使わない（ログインは Google だけ）。Email プロバイダーは無効にしてよい。

## 4. URL の設定（戻り先）

Authentication → URL Configuration:

- Site URL: `https://sanotyan1202.github.io/elemon/`
- Redirect URLs（両方とも入れる）:
  - `https://sanotyan1202.github.io/elemon/**`
  - `http://localhost:5173/**`

**注意:** `http://localhost:5173/**` は、だれかの PC で動く偽のアプリにもログインの戻り先を許すことになります。
開発・確かめが終わったら Redirect URLs から localhost を消すか、開発には別の Supabase プロジェクト（と別の `.env.local`）を使います。

アプリは `redirectTo` に「いま開いているアドレス（origin + pathname）」を渡します。ここに無いアドレスへは戻れず、Site URL に戻されます。
ログインから戻ると、アドレスは `…/elemon/?code=…` になります（PKCE）。アプリは supabase-js に `?code=` を交換させ、
`?code=…` を消してから（`#/…` は残す）画面を出します。

## 5. 表を作る（schema.sql）

1. ダッシュボード → SQL Editor → New query。
2. `supabase/schema.sql` の中身を全部貼って Run。
3. 何度実行してもよい作りです（`if not exists`・`create or replace`・`drop policy if exists`）。
   ただし、すでにある表に後から足した制約（check など）は `create table if not exists` では足されません。
   制約を変えたときは、該当する `alter table … add constraint …` を別に実行するか、表を作り直します。
4. schema.sql を更新したら、もう一度 Run する（関数・トリガー・ポリシーが新しくなる）。
   2026-12-16 に `merge_profiles`（companion・sound の「どちらも日時なし」はサーバー側を残す）を変え、
   大きさの制約（`question_stats_char_len`・`test_records_kind_len`・`test_records_stage_id_len`・`test_records_items_size`。
   drop → add なので、すでにある表にも入る）を足したので、前に実行していれば再実行が要ります。

作られるもの: `profiles`・`creatures`・`stage_progress`・`question_stats`・`test_records`（全部 user_id 付き・RLS で自分の行だけ）、
値を減らさないための合わせ方のトリガー（`merge_*`）、`updated_at` のトリガー、アカウント削除の関数 `delete_my_account()`。

## 6. `.env.local`

リポジトリの一番上に `.env.local` を作る（`.gitignore` の `*.local` でコミットされません）。

```
VITE_SUPABASE_URL=https://sfqiuntimsqhoyepfvhr.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_xxxxxxxxxxxxxxxx
```

- どちらの値もビルドに埋め込まれ、公開されます（公開してよい値）。守りは RLS が受け持ちます。
- ログインは任意です（2026-12-16〜）。はじめはログインなし（ゲスト）で遊べ、記録は端末だけに保存します。
  保護者が「せってい」→「ほごしゃの かたへ」（かけ算の確かめのおく）から Google でログインしたときだけ、サーバーに保存・同期します。
- **`VITE_ENABLE_LOGIN=false`** でビルドすると、Google ログインの画面・ボタンとサーバーとの同期がすべてなくなります
  （Supabase のクライアントも作らず、`VITE_SUPABASE_*` も要りません）。Google Play 用のビルドでログインが問題になったときに使います。
  プライバシーポリシー・りようきやくの文も、ログインの部分が出なくなります。既定（書かない・`true`）はログインあり。
  消せるのは値がちょうど `false` のときだけです。このときは supabase-js も Supabase の URL・キーもビルドに入りません
  （ログインありのビルドでは `assets/supabase-*.js` に分かれ、起動時に読みます）。確かめ方: `VITE_ENABLE_LOGIN=false` で
  ビルドして、出力の js に `signInWithOAuth` や Supabase の URL が無いこと。
- ほかのタブに古い版（ログイン必須のころ）が開いたままだと、その古いタブはゲストを知りません。更新のあとは古いタブを閉じて
  開き直してください。この版からは、新しい版のタブが開くと古いタブに「ひらきなおしてね」を出します（`DATA_VERSION`）。
- **`VITE_` で始まる変数はすべて公開されます。** service_role キー・`sb_secret_…`・Google のクライアント シークレットなどを `VITE_` の変数に入れてはいけません。
- 無いままビルドすると（`VITE_ENABLE_LOGIN=false` でなければ）、アプリは「せってい が たりないよ」の画面だけを出します。
- `npm run dev` → http://localhost:5173/ の「せってい」→「ほごしゃの かたへ」で「Googleで ログイン」を試せます。`npm run deploy` も同じ値でビルドします。

## 7. 手で確かめる SQL（3つ）

SQL Editor は管理者（RLS を通らない）で動くので、ログインした人のふりをしてから試します。
`<USER_ID>` には、一度アプリでログインしたあとの Authentication → Users の User UID を入れます。
どれも最後に `rollback` するので、記録は残りません。

### (1) 小さい exp を upsert しても、大きいほうが残る

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '<USER_ID>', 'role', 'authenticated')::text, true);

insert into public.creatures (id, exp, count, first_caught_at) values ('zz-check', 100, 1, 1)
  on conflict (user_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at;
insert into public.creatures (id, exp, count, first_caught_at) values ('zz-check', 10, 1, 1)
  on conflict (user_id, id) do update set exp = excluded.exp, count = excluded.count, first_caught_at = excluded.first_caught_at;

select id, exp from public.creatures where id = 'zz-check';  -- exp = 100 なら OK
rollback;
```

### (2) ほかの人の user_id では書けない

```sql
begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '<USER_ID>', 'role', 'authenticated')::text, true);

insert into public.creatures (user_id, id, exp, count, first_caught_at)
  values ('00000000-0000-0000-0000-000000000000', 'zz-other', 1, 1, 1);
-- ERROR: new row violates row-level security policy for table "creatures" なら OK
rollback;
```

（ついでに、`select count(*) from public.creatures;` が自分の行の数だけになることも確かめられます。）

### (3) ログインしていない人（anon）は delete_my_account を呼べない

```sql
begin;
set local role anon;
select public.delete_my_account();
-- ERROR: permission denied for function delete_my_account なら OK
rollback;
```

## 8. 無料プランの注意

- **1週間ほど使われないと、プロジェクトが一時停止（pause）します。** 止まっている間はログインも同期もできません
  （アプリは端末の記録で遊べ、送る分は端末にたまります）。ダッシュボードの「Restore project」で再開できます。
  しばらく遊ばない時期があるときは、ときどきダッシュボードを開くか、アプリでログインします。
- 上限（2026-12 時点の目安。変わることがあるので https://supabase.com/pricing で確かめる）:
  - データベース 500 MB（エレモンの記録は1人あたり数百 KB 程度の見込み）
  - 月間アクティブユーザー 50,000
  - 転送量 5 GB/月
  - 無料のプロジェクトは2つまで
  - 自動バックアップはありません（消えた記録は戻せません）
- 上限を超えそう・止まると困るようになったら、Pro プランを検討します。

## 9. 困ったとき

- 「Googleで ログイン」を押すと `redirect_uri_mismatch`: Google 側のリダイレクト URI が `…supabase.co/auth/v1/callback` になっていない。
- ログイン後に公開アドレスではなく別のアドレスへ戻る: Supabase の Redirect URLs に、そのアドレス（`…/**`）が無い。
- 「アクセスをブロック: このアプリはテスト中」: Google のテストユーザーに入っていないアカウント。
- ログインできるのに記録が送られない: schema.sql を実行していない、または古い（もう一度 Run）。ブラウザの開発者ツールの Console に `sync:` で始まる警告が出ます。
- iPhone のホーム画面アプリから Google ログインして戻ってこない: いったん Safari でログインしてから、ホーム画面のアプリを開き直す（spec §5.3。実機で確かめる）。
  この注意は保護者の画面（「ほごしゃの かたへ」）にだけ出します。ホーム画面のアプリと Safari では端末の記録が別々なので、
  ゲストで遊んだ記録をアカウントにむすびつけるときは、遊んでいたほう（ホーム画面のアプリ）でログインします。
