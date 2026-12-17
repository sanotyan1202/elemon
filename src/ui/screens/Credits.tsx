import { Link } from 'react-router-dom'

export default function Credits() {
  return (
    <main className="screen credits">
      <Link className="back" to="/">ホームへ</Link>
      <h1>しゅってん</h1>

      <section>
        <h2>筆順データ</h2>
        <p>
          KanjiVG（作者: Ulrich Apel ほか）を利用しています。ライセンスは
          クリエイティブ・コモンズ 表示-継承 3.0（CC BY-SA 3.0）です。
        </p>
        <p>
          <a href="https://kanjivg.tagaini.net/" target="_blank" rel="noreferrer">https://kanjivg.tagaini.net/</a>
        </p>
        <p>
          ライセンス:{' '}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noreferrer">https://creativecommons.org/licenses/by-sa/3.0/</a>
        </p>
        <p>改変: 筆画のパスを、手書きの判定のために点列に変換して利用しています。表示には元のパスも使っています。</p>
        <p>変換した筆画データも、元と同じライセンスで共有します。</p>
      </section>

      <section>
        <h2>漢字の学年・読み</h2>
        <p>次の公開資料をもとに、学年と小学校で習う音訓を作っています（取得日 2026-12-14）。</p>
        <ul>
          <li>
            文部科学省「小学校学習指導要領（平成29年告示）」別表「学年別漢字配当表」
            <br />
            <a href="https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf" target="_blank" rel="noreferrer">
              https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf
            </a>
          </li>
          <li>
            文部科学省「音訓の小・中・高等学校段階別割り振り表」（平成29年3月）
            <br />
            <a
              href="https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf"
              target="_blank"
              rel="noreferrer"
            >
              https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf
            </a>
          </li>
          <li>
            文化庁「常用漢字表」（平成22年内閣告示第2号）（訓読みの送り仮名の位置の確認のみに使用）
            <br />
            <a
              href="https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf"
              target="_blank"
              rel="noreferrer"
            >
              https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf
            </a>
          </li>
        </ul>
      </section>

      <section>
        <h2>おんがく・え</h2>
        <p>おんがく・こうかおん・モンスターの え: このアプリのために AI（Claude）が つくったもの</p>
      </section>

      <section>
        <h2>例文</h2>
        <p>例文は AI が書き、AI が確認しました。人の目による確認はしていません。</p>
      </section>

      <section>
        <h2>きろくと プライバシー</h2>
        <p>
          あそびの きろくは、この たんまつと サーバー（Supabase。日本・東京の サーバー）に ほぞんします。
          ほぞんするのは、ログインに つかう メールアドレス（Google で ログインした ときは Google の メールアドレスと ID・
          表示名・プロフィール しゃしんの アドレス）、プレイヤーの ニックネーム、あそびの きろく（モンスター・ステージ・こたえ・
          テスト・おとの せってい）、13さい みまんの ときは ほごしゃの どういの 日時です。サーバーは アクセスの ログ
          （IP アドレス など）を 自動で のこします。くわしくは プライバシーポリシーを 見てね。
        </p>
        <p>けしたい ときは「せってい」の「プレイヤー」から 1人ずつ、「アカウントを けす」から ぜんぶ、サーバーの きろくごと けせます。</p>
        <p>
          <Link to="/privacy">プライバシーポリシー</Link>
          <span aria-hidden="true"> ・ </span>
          <Link to="/terms">りようきやく</Link>
        </p>
      </section>
    </main>
  )
}
