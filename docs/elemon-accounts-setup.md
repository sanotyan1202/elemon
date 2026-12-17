# メールのコードでログイン・プレイヤー（きょうだい）を使えるようにする手順

2026-12-17 の変更（年齢の確認・メールのコードでログイン・保護者の同意・1つのアカウントに何人もプレイヤー）を
公開するための手順です。**上から順番に** やってください。順番に意味があります（「6. 順番の理由」）。

かかる時間の目安: 30分〜1時間。

> **秘密は、Supabase の画面に貼るだけにしてください。**
> Gmail のアプリパスワード・Supabase の `service_role` キー・Google のクライアントシークレットは、
> アプリ・リポジトリ・`.env.local`・チャット・メモ帳のファイルなどに書かないでください。

---

## 全体の順番（チェックリスト）

1. [ ] Gmail でアプリパスワードを作る
2. [ ] Supabase に Gmail を「メールの送り手」として設定する（カスタム SMTP）
3. [ ] Supabase のメールでのログイン（コード）の設定
4. [ ] メールの文面を貼りかえる（2つ）
5. [ ] SQL（`supabase/players.sql`）を実行して、確かめの SQL を流す
6. [ ] 新しいアプリを公開する（`npm run deploy`）
7. [ ] 公開したアプリで動作を確かめる

1〜5 は、今のアプリ（公開中・キャッシュに残っているもの）には影響しません。
5 のあとも、今のアプリはそのまま記録を送れます。

---

## 1. Gmail でアプリパスワードを作る

アプリパスワードは「Gmail を外のサービスから使うための、専用の16文字のパスワード」です。
ふだんの Gmail のパスワードとは別のもので、あとから消すこともできます。

1. ブラウザで、**sanosgames2026@gmail.com** の Google アカウントにログインします。
2. https://myaccount.google.com/security を開きます。
3. 「2段階認証プロセス」が **オン** になっていることを確かめます。
   オフなら、画面の案内に従ってオンにします（アプリパスワードは2段階認証がオンのときだけ作れます）。
4. https://myaccount.google.com/apppasswords を開きます。
   （見つからないときは、セキュリティの画面の上の検索欄に「アプリ パスワード」と入れます）
5. 「アプリ名」に `Supabase エレモン` と入れて「作成」を押します。
6. 16文字のパスワード（例: `abcd efgh ijkl mnop`）が出ます。**この画面を開いたまま**、次の「2.」に進みます。
   - どこにも保存しないでください。次の手順で Supabase に貼ったら、画面を閉じてかまいません。
   - なくしたら、同じ画面で消して、作り直せば大丈夫です。

## 2. Supabase に Gmail を設定する（カスタム SMTP）

Supabase が最初から使えるメールの送り手は、1時間に数通しか送れず、本番には使えません。
そこで Gmail から送るようにします。

1. https://supabase.com/dashboard でエレモンのプロジェクトを開きます。
2. 左のメニューの **Authentication** → **Emails** → **SMTP Settings**
   （画面によっては **Project Settings → Authentication → SMTP Settings**）を開きます。
3. **Enable Custom SMTP** をオンにして、次のとおり入れます。

   | 項目 | 入れるもの |
   |---|---|
   | Sender email（送り手のアドレス） | `sanosgames2026@gmail.com` |
   | Sender name（送り手の名前） | `エレモン` |
   | Host | `smtp.gmail.com` |
   | Port number | `465` |
   | Username | `sanosgames2026@gmail.com` |
   | Password | 「1.」の16文字（空白は入れても入れなくてもよい） |
   | Minimum interval between emails（同じ人へ送る間かく） | `60`（秒。そのままでよい） |

4. **Save** を押します。これで Gmail のアプリパスワードの画面は閉じてかまいません。

メモ:
- Gmail から送れるのは、1日に500通ほどまでです（Google の上限）。家族や知り合いで使うには十分です。
- 送ったメールは Gmail の「送信済み」に残ります。

## 3. メールでのログイン（コード）の設定

1. **Authentication** → **Sign In / Providers**（または **Providers**）→ **Email** を開きます。
2. 次のようにします。
   - **Enable Email provider**: オン（今まで「無効にしてよい」と書いていましたが、**オンにします**）
   - **Confirm email**: オン（そのまま）
   - **Secure email change**: オン（そのまま）
   - **Email OTP Expiration**（コードが使える時間）: `3600`（秒 = 1時間。長くしすぎない）
   - **Email OTP Length**（コードのけた数）: `6`
3. **Save** を押します。
4. **Authentication → Rate Limits** を開き、**Rate limit for sending emails** が `30`（1時間あたり）くらいになっていることを
   確かめます（カスタム SMTP にすると変えられるようになります。家族で使うならそのままでよい）。
5. **Anonymous sign-ins（匿名ログイン）は オフのまま** にします。

パスワードでのログインは、アプリの画面にはありません（コードだけ）。

## 4. メールの文面を貼りかえる（2つ）

コード（6けたの数字）と、保護者の方への説明が入った文面にします。

1. **Authentication** → **Emails** → **Templates**（または **Email Templates**）を開きます。
2. **Confirm signup**（はじめてのメールアドレス）を選びます。
   - **Subject（件名）**: `【エレモン】ログインのコード`
   - **Body（本文）**: リポジトリの `supabase/email-templates/confirm-signup.html` の中身を全部コピーして、もとの本文と入れかえます。
   - **Save** を押します。
3. **Magic link**（すでにあるアカウント）を選びます。
   - **Subject（件名）**: `【エレモン】ログインのコード`
   - **Body（本文）**: `supabase/email-templates/magic-link.html` の中身を全部コピーして入れかえます。
   - **Save** を押します。
4. どちらの本文にも `{{ .Token }}` が入っていることを確かめます（ここがコードの数字になります）。
   `{{ .ConfirmationURL }}`（リンク）は使いません。

## 5. SQL を実行する

1. **SQL Editor** → **New query** を開きます。
2. リポジトリの `supabase/players.sql` の中身を全部貼って、**Run** を押します。
   - 「Success. No rows returned」と出れば OK です。
   - 何度実行しても大丈夫です（同じ結果になります。記録が減ったり、2つになったりしません）。
   - 新しく Supabase のプロジェクトを作ったときは、先に `supabase/schema.sql`、次に `supabase/players.sql` の順で実行します。
3. 確かめの SQL を流します（**New query** に貼って Run）。

   ```sql
   -- (1) 今の記録が「1人目のプレイヤー」に写ったか。左右の数が同じなら OK
   select
     (select count(*) from public.creatures)      as old_creatures,
     (select count(*) from public.player_creatures) as new_creatures,
     (select count(*) from public.test_records)   as old_tests,
     (select count(*) from public.player_test_records) as new_tests;

   -- (2) 記録のある人には、1人目のプレイヤー（id = user_id）ができているか。0 なら OK
   select count(*) as missing_players
   from (select distinct user_id from public.creatures) u
   where not exists (select 1 from public.players p where p.user_id = u.user_id and p.id = u.user_id);
   ```

   new のほうが多いのはかまいません（新しいアプリで遊んだ分）。old のほうが多いときは、もう一度 `players.sql` を Run します。

4. ほかの人の記録が見えないことの確かめ（任意。`docs/supabase-setup.md` の「7.」と同じやり方）:

   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claims', json_build_object('sub', '<USER_ID>', 'role', 'authenticated')::text, true);
   select count(*) from public.players;          -- 自分のプレイヤーの数だけ
   insert into public.player_creatures (user_id, player_id, id) values ('00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000', 'x');
   -- ERROR: new row violates row-level security policy なら OK
   rollback;
   ```

## 6. 新しいアプリを公開する

```
npm run deploy
```

（いつもと同じです。`.env.local` の中身も変わりません。）

### 順番の理由（なぜ SQL が先か）と、古いアプリの動き

- **今の表（profiles・creatures など）は、形を変えません。** `players.sql` は新しい表（`players`・`player_…`）を作るだけです。
  キャッシュに残っている古いアプリは、これまでどおり今の表に記録を送れて、失敗もしません。
- `players.sql` を流した時点で、今の表の記録は全部「1人目のプレイヤー」に写ります。
  そのあと古いアプリが送った記録も、サーバーのしかけ（転送トリガー）が自動で1人目に写します。
  なので、古いアプリをしばらく使い続ける人がいても、記録は落ちません。
- 古いアプリが読むのは今の表だけなので、きょうだいのプレイヤーの記録が古いアプリに混ざることもありません。
  （新しいアプリで1人目が遊んだ分は、古いアプリには見えません。古いアプリが新しくなれば見えます。）
- 古いアプリは、次に開いたときに自動で新しいアプリに入れかわります（PWA の自動更新）。
  端末に残っていた記録とまだ送っていない記録は、そのまま「1人目のプレイヤー」の記録として送られます。
- **もし順番をまちがえて、アプリを先に公開してしまっても、記録は消えません。** 新しいアプリは、新しい表が無いと
  「一時的に送れない」あつかいにして、送る分を端末にためておきます（はじめてのログインは「サーバーと つながらなかったよ」で
  止まるだけ）。気づいたら、すぐに「5.」の SQL を実行してください。
- メールの設定（1〜4）が終わっていないと、メールでのログインはできません（コードのメールが届かない、またはリンクのメールが届く）。
  Google でのログインと、ログイン済みの人は、そのまま使えます。

## 7. 公開したアプリで確かめる

公開アドレス（https://sanotyan1202.github.io/elemon/）を、**ふだん使っていないブラウザ**（シークレットウィンドウなど）で開きます。

1. 「うまれた とし と つきを おしえてね」が出る。年も月も「えらんでね」のまま（最初から選ばれていない）。
2. 大人の年を選ぶ → 「Googleで ログイン」と「メールで ログイン」が出る。
3. 「メールで ログイン」→ 自分のメールアドレス → 「コードを おくる」→ 件名「【エレモン】ログインのコード」のメールが届き、
   6けたの数字が書いてある（届かないときは迷惑メールのフォルダも見る）。
4. 数字を入れて「ログイン」→「なまえを きめよう」→ モンスター選び。
5. 「せってい」→「プレイヤーを ふやす」→ 名前を入れる → 新しいプレイヤーに切りかわる。「〇〇に きりかえる」で戻れる。
6. 別のシークレットウィンドウで、子どもの年（例: 8年前）を選ぶ → 「おうちの人の メールで はじめる」だけが出る
   （Google のボタンは無い）→ 保護者への説明が出て、チェックを入れないと「コードを おくる」が押せない。
7. 6 でログインしたあと、SQL Editor で `select * from public.consents order by consented_at desc limit 5;` を流すと、
   同意の日時が記録されている。
8. 今までの Google アカウントでログインしている端末は、年齢の画面は出ずに、そのまま遊べる（記録も残っている）。

## あとで（急がない）

- 何週間か経って、古いアプリを使っている人がいなくなったら、今の表と転送トリガーは消してもかまいません
  （消さなくても困りません。消すときは別の作業として、先に `select count(*) …` で新しい表に写っていることを確かめてから）。
- Supabase の **Authentication → Users** で、メールでログインした人も Google の人と同じように見られます。

## 困ったとき

- **コードのメールが届かない**: 「2.」の設定（Host・Port・Username・Password）を見直す。迷惑メールのフォルダを見る。
  Supabase の **Logs → Auth** にエラーが出ていることがあります。Gmail のアプリパスワードを作り直して貼りなおすと直ることがあります。
- **コードではなくリンクのメールが届く**: 「4.」の文面が保存されていない（`{{ .Token }}` が入っていない）。
- **「おくりすぎたよ。しばらく まってから ためしてね」**: 同じアドレスへは 60秒に1通、全体で1時間に決まった数までしか送れません。少し待ちます。
- **「コードが ちがうか、きげんが きれて いるよ」**: いちばん新しいメールのコードを使う。1時間を過ぎたら「コードを おくりなおす」。
- **ログインできるのに記録が送られない**: `players.sql` を実行していない。ブラウザの開発者ツールの Console に `sync:` で始まる警告が出ます。
- SQL を手元で確かめたいとき（開発者向け）: `supabase/check/players-check.mjs` の先頭のコメントの手順で、
  手元の Postgres（PGlite）に `schema.sql` と `players.sql` を流して、移しかえ・転送・削除・RLS を確かめられます。
