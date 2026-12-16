import { Link } from 'react-router-dom'

export const CONTACT_URL = 'https://github.com/sanotyan1202/elemon/issues'
/** 人に見られない連絡先 */
export const CONTACT_EMAIL = 'sanosgames2026@gmail.com'

function DraftNote() {
  return (
    <p className="notice draft-note">
      これは したがき（案）です。公開の前に、ほごしゃや 専門の人に 見てもらって 直す よていです。
    </p>
  )
}

function Contact() {
  return (
    <>
      <p>
        <a href={CONTACT_URL} target="_blank" rel="noreferrer">
          {CONTACT_URL}
        </a>
      </p>
      <p>
        ここに 書いた ことは だれでも 見られます。メールアドレスや 名前などは 書かないで ください。
      </p>
      <p>
        ひとに 見られたくない といあわせ（アカウントや きろくの こと など）は メールで:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </p>
    </>
  )
}

export function PrivacyPolicy() {
  return (
    <main className="screen credits policy">
      <Link className="back" to="/">もどる</Link>
      <h1>プライバシーポリシー</h1>
      <DraftNote />

      <section>
        <h2>ほぞんする もの</h2>
        <ul>
          <li>ログインに つかう Google アカウントの メールアドレスと、Google が つける ID</li>
          <li>
            Google アカウントの 表示名と プロフィール しゃしんの アドレス（URL）。ログインの しくみ（Supabase）が
            Google から うけとって 自動で ほぞんします。このアプリの 画面では つかいません
          </li>
          <li>
            あそびの きろく: えらんだ モンスター、つかまえた モンスターと けいけんち、ステージの せいせき、
            かんじの こたえの きろく（まちがえた かず・あたった かず など）、テストの きろく、おとの せってい
          </li>
          <li>
            サーバーの きろく（ログ）: アクセスした ときの IP アドレスや ブラウザの しゅるい など。
            Supabase の しくみが 自動で のこします
          </li>
        </ul>
        <p>年れい・学校・住所などは あつめません。このアプリが 自分で 名前や しゃしんを たずねる ことは ありません。</p>
      </section>

      <section>
        <h2>なんの ために つかうか</h2>
        <ul>
          <li>ログインした 人を 見わけて、その 人の きろくだけを 読み書き するため</li>
          <li>スマホを かえても、べつの たんまつでも、つづきから あそべる ように するため</li>
          <li>たんまつが こわれても きろくが きえない ように するため</li>
        </ul>
        <p>広告や、ほかの 会社への 売りわたしには つかいません。</p>
      </section>

      <section>
        <h2>どこに ほぞんするか</h2>
        <p>
          きろくは つかって いる たんまつ（ブラウザの 中）と、Supabase（データを あずかる サービス。Supabase, Inc. は
          アメリカの 会社です）の、日本（東京）に ある サーバーに ほぞんします。
        </p>
        <p>
          ログインには Google の しくみを つかいます。Google は、日本の そとで データを あつかう ことが あります。
          それぞれの 会社の きまりにも したがいます。
        </p>
        <p>サーバーでは、ほかの 人の きろくは 読めない ように せっていして います。</p>
      </section>

      <section>
        <h2>どのくらい ほぞんするか</h2>
        <p>
          アカウントを けすまで ほぞんします。ログアウト すると、その たんまつの 中の きろくは けしますが、
          サーバーの きろくは のこります（つぎに ログイン すると つづきから あそべます）。
          このアプリを やめる ときは、まえもって お知らせして、サーバーの きろくを けします。
        </p>
      </section>

      <section>
        <h2>けしかた</h2>
        <p>
          「せってい」の「アカウントを けす」から、サーバーの きろくと アカウントを けせます。けすと もとに もどせません。
          サーバーの しくみの つごうで、けしたあとも みじかい あいだ、ログなどに のこる ことが あります。
        </p>
        <p>
          ほかの たんまつで ログイン して いた ときは、その たんまつの 中の きろくは、その たんまつで だれかが ログイン
          する（または そこで のこった きろくを すてる）まで のこります。
        </p>
      </section>

      <section>
        <h2>といあわせ</h2>
        <Contact />
      </section>

      <section>
        <h2>かわる とき</h2>
        <p>この ないようを かえる ときは、このページで お知らせします。</p>
      </section>
    </main>
  )
}

export function Terms() {
  return (
    <main className="screen credits policy">
      <Link className="back" to="/">もどる</Link>
      <h1>りようきやく</h1>
      <DraftNote />

      <section>
        <h2>このアプリに ついて</h2>
        <p>エレメンタリーモンスターズ（エレモン）は、小学校で ならう かんじを、モンスターを そだてながら おぼえる むりょうの アプリです。</p>
      </section>

      <section>
        <h2>つかう とき</h2>
        <ul>
          <li>ログインには Google アカウントが いります。子どもが つかう ときは、ほごしゃの かたが いっしょに ログインして ください。</li>
          <li>1人 1つの アカウントで あそんで ください。きょうだいは それぞれの アカウントで ログインして ください。</li>
          <li>アプリや サーバーに わざと ふたんを かけたり、ほかの 人の きろくを 見ようと したり しないで ください。</li>
        </ul>
      </section>

      <section>
        <h2>おやくそく できない こと</h2>
        <ul>
          <li>アプリは できるだけ ただしく つくって いますが、まちがいが ない ことは おやくそく できません（読みや 例文など）。</li>
          <li>サーバーが とまったり、ないようが かわったり、アプリを おわりに する ことが あります。</li>
          <li>きろくが きえない ように 気を つけて いますが、ぜったいに きえない ことは おやくそく できません。</li>
        </ul>
      </section>

      <section>
        <h2>きろくと プライバシー</h2>
        <p>
          <Link to="/privacy">プライバシーポリシー</Link> を 見て ください。
        </p>
      </section>

      <section>
        <h2>といあわせ</h2>
        <Contact />
      </section>
    </main>
  )
}
