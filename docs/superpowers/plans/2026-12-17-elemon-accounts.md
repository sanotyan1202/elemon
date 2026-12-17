# 計画: ポケモンGO型アカウント（年齢で分ける・メールのコード・プレイヤーごとのデータ）

spec: `docs/superpowers/specs/2026-12-17-elemon-accounts-design.md`

## 設計の決めごと（作る人に まかされた部分）

### サーバー（`supabase/players.sql`。`schema.sql` のあとに1回流す。くり返し流してよい）
- **今の表（profiles / creatures / stage_progress / question_stats / test_records）は さわらない。**
  公開中の古いアプリ（キャッシュの PWA）は、これまでどおり その表を読み書きでき、失敗も 混ざりも 起きない。
- 新しい表: `players`（プレイヤー1人1行。名前・最初の1匹・相棒・音）、`player_creatures`・`player_stage_progress`・
  `player_question_stats`・`player_test_records`（主キーに `player_id`）。RLS は今と同じ「自分の行だけ」。合わせ方のトリガーも同じ。
- **1人目のプレイヤーの id = アカウントの user_id**（サーバーと端末が 打ち合わせなしで 同じ id を 使える）。
- 移すもの: SQL を流すと、今の表の行を「1人目」の行として新しい表へ写す（合わせ方は max など。何度流しても同じ）。
- 古いアプリが SQL のあとに書いた行も 落とさない: 今の表に **転送トリガー** を付け、1人目の行として新しい表へ写す
  （失敗しても古いアプリの書きこみは止めない）。
- プレイヤーを消すと 墓標（`deleted_players`）を残し、そのプレイヤーの行（1人目なら今の表の行も）を消す。
  墓標のあるプレイヤーは よみがえらない（古い端末の送り待ちは「送れない行」になる）。
- 保護者の同意: `consents` 表（kind='parent'、policy_version、consented_at=サーバー時刻）。
- アカウント削除 `delete_my_account()` はそのまま（全部 user_id の on delete cascade）。

### 端末
- 端末に置くのは「アカウント＋プレイヤー」1組の記録だけ（今と同じ形）。持ち主 `owner` に `playerId` を足す
  （Dexie v8 の upgrade で今の持ち主に `playerId = id` を入れる → 今のデータは 1人目）。
- プレイヤーの名前は profile の `name`（`{name, updatedAt}`）。サーバーの `players.name`/`name_at` と同期（新しいほう）。
- 切りかえ = ログアウトと同じ安全な手順（送る → 送り待ちが空なら消す → 新しいプレイヤーの記録を読む）。送れなければ消さない。
- タブをまたいだ書きこみの守り: store の write guard（tx の中で持ち主を確かめる）＋ BroadcastChannel で ほかのタブに知らせる。
- Remote: 論理名（profiles…）→ サーバーの表、`player_id` を付けて送る／`player_id` でしぼって読む。プレイヤーの一覧・作る・消す・同意の記録。
- Auth: メールのコード（`signInWithOtp` → `verifyOtp({type:'email'})`）。

### 画面
- 年齢（ログインしていない端末で、まだ答えていなければ）: 年と月を えらぶ（初期値なし・誘導の文言なし）。
  端末に残すのは `13plus` / `under13` だけ（localStorage）。13歳になる月は 未満あつかい。
- 13歳以上: Google と メール（コード）。13歳未満: 保護者向けの説明＋同意チェック＋保護者のメール → コード。
- ログイン後: 持ち主なら そのまま。そうでなければ プレイヤー一覧 → 0人なら作る／1人なら そのまま／2人以上なら「だれが あそぶ？」。
- 設定: いまのプレイヤー・名前の変更・切りかえ・ふやす・ほかのプレイヤーを消す・ログアウト・アカウントを けす。
- プライバシーポリシー・利用規約・しゅってんの「きろくと プライバシー」を書きなおす。

## 公開の順番（くわしくは `docs/elemon-accounts-setup.md`）
1. Gmail のアプリパスワード → Supabase の カスタム SMTP、メールの文面、コードの長さ（6）。（古いアプリに影響なし）
2. `supabase/players.sql` を流す（古いアプリは今の表のまま動き、書いた行は転送トリガーで新しい表へ）。
3. 確かめの SQL。
4. 新しいアプリを公開（`npm run deploy`）。古いアプリは次に開いたとき autoUpdate で入れかわる。
5. 何週間かして全員が新しいアプリになったら、今の表は消してもよい（任意・別作業）。

順番をまちがえて アプリを先に出しても、新しい表が無いエラー（404 PGRST205）は「一時的」あつかいで
送り待ちに残る（消えない）。最初のログインは「サーバーと つながらなかったよ」で止まるだけ。

## 手順（TDD・小さくコミット）
1. rows: ProfileRow に name/name_at、合わせ方。サーバーの表の名前の対応。
2. storage: owner.playerId、Dexie v8、profile name、write guard。
3. sync: Remote に player、players API。memoryRemote を複数プレイヤーに。
4. supabase.ts: 表の対応・eq・OTP・同意・プレイヤー API。
5. account.ts: adopt(player)・switchPlayer・deletePlayer など。
6. players.sql＋テスト（＋PGlite で手元実行して確かめる）。
7. 画面: 年齢・ログイン（Google/メール/保護者）・プレイヤー選択・設定。
8. ポリシー・規約・メールの文面・手順書。フォントのサブセット。
