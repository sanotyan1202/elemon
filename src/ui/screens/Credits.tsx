import { Link } from 'react-router-dom'
import { loginEnabled } from '../../sync/loginFlag'
import { ExternalLink } from '../ParentGate'

export default function Credits() {
  const login = loginEnabled()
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
          <ExternalLink href="https://kanjivg.tagaini.net/">https://kanjivg.tagaini.net/</ExternalLink>
        </p>
        <p>
          ライセンス:{' '}
          <ExternalLink href="https://creativecommons.org/licenses/by-sa/3.0/">https://creativecommons.org/licenses/by-sa/3.0/</ExternalLink>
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
            <ExternalLink href="https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf">
              https://www.mext.go.jp/content/20230120-mxt_kyoiku02-100002604_01.pdf
            </ExternalLink>
          </li>
          <li>
            文部科学省「音訓の小・中・高等学校段階別割り振り表」（平成29年3月）
            <br />
            <ExternalLink href="https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf">
              https://www.mext.go.jp/a_menu/shotou/new-cs/__icsFiles/afieldfile/2017/05/15/1385768.pdf
            </ExternalLink>
          </li>
          <li>
            文化庁「常用漢字表」（平成22年内閣告示第2号）（訓読みの送り仮名の位置の確認のみに使用）
            <br />
            <ExternalLink href="https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf">
              https://www.bunka.go.jp/kokugo_nihongo/sisaku/joho/joho/kijun/naikaku/pdf/joyokanjihyo_20101130.pdf
            </ExternalLink>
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
          ログインしない ときは、あそびの きろく（モンスター・ステージ・こたえ・テスト・おとの せってい）を この たんまつだけに
          ほぞんします。
        </p>
        {login && (
          <p>
            ほごしゃの かたが ログインした ときだけ、きろくを サーバー（Supabase。日本・東京の サーバー）にも ほぞんします。
            そのときは、ログインに つかう Google の メールアドレスと ID も ほぞんします。ほかに、ログインの しくみが Google の
            表示名と プロフィール しゃしんの アドレスを、サーバーが アクセスの ログ（IP アドレス など）を 自動で のこします
            （アプリでは つかいません）。
          </p>
        )}
        <p>くわしくは プライバシーポリシーを 見てね。</p>
        <p>
          けしたい ときは「せってい」の「ほごしゃの かたへ」から けせます
          {login && '（ログイン して いれば「アカウントを けす」で サーバーの きろくごと けせます）'}。
        </p>
        <p>
          <Link to="/privacy">プライバシーポリシー</Link>
          <span aria-hidden="true"> ・ </span>
          <Link to="/terms">りようきやく</Link>
        </p>
      </section>
    </main>
  )
}
