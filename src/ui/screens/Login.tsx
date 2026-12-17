import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { AuthCodeError } from '../../sync/auth'
import { CONTACT_EMAIL } from './Policy'
import { ageBandOf, birthYears, getAgeBand, setAgeBand, setPendingConsent, type AgeBand } from '../ageGate'
import { useAccount } from '../AccountContext'
import { useApp } from '../AppContext'
import InstallButton from '../InstallButton'
import { MonsterImage } from '../MonsterImage'

const STARTERS = ['seiryu', 'byakko', 'suzaku']

/** ログイン画面と インストール ページ（#/install）の ボタンの ことば */
export const INSTALL_LABEL = 'アプリを インストール'

/** iPhone のホーム画面に追加したアプリとして開いている（Google から戻れないことがある） */
export function isIosStandalone(): boolean {
  if (typeof navigator === 'undefined') return false
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/**
 * ログインしていないときの 画面。
 * まだ 年齢を 答えていない 端末は「うまれた とし」→ 13歳以上: Google か メール、13歳未満: おうちの人の メールだけ
 */
export default function LoginFlow({ error }: { error?: 'login-failed' }) {
  const [band, setBand] = useState<AgeBand | null>(() => getAgeBand())
  if (!band)
    return (
      <AgeScreen
        onAnswer={(b) => {
          setAgeBand(b)
          setBand(b)
        }}
      />
    )
  return band === '13plus' ? <Login error={error} /> : <ChildLogin />
}

/** タイトルの 絵と ロゴの 下に 中身を おく */
function TitleFrame({ children, className = '' }: { children: ReactNode; className?: string }) {
  const { art } = useApp()
  const starters = STARTERS.map((id) => creature(art, id)).filter((c) => c !== null)
  return (
    <div className="login-page">
      {art.titleBg && <img className="title-bg" src={art.titleBg} alt="" decoding="async" draggable={false} />}
      <div className="title-veil" aria-hidden="true" />
      <main className={`screen login ${className}`}>
        {starters.length > 0 && (
          <div className="login-hero" aria-hidden="true">
            {starters.map((c) => (
              <MonsterImage key={c.id} art={formArt(c, 1)} facing="right" />
            ))}
          </div>
        )}
        <h1 className="logo login-title"><span className="logo__line">エレメンタリー</span><span className="logo__line">モンスターズ</span></h1>
        {children}
        <PolicyLinks />
      </main>
    </div>
  )
}

function PolicyLinks() {
  return (
    <p className="login-links">
      <Link to="/privacy">プライバシーポリシー</Link>
      <span aria-hidden="true"> ・ </span>
      <Link to="/terms">りようきやく</Link>
    </p>
  )
}

/** 中立的な 年齢確認: 年と 月を えらぶ（初期値なし。何歳なら どう なるかは 出さない） */
export function AgeScreen({ onAnswer, now: nowProp }: { onAnswer: (b: AgeBand) => void; now?: Date }) {
  const [now] = useState(() => nowProp ?? new Date())
  const [year, setYear] = useState('')
  const [month, setMonth] = useState('')
  const ready = year !== '' && month !== ''
  return (
    <TitleFrame className="age">
      <h2 className="login-lead">うまれた とし と つきを おしえてね</h2>
      <div className="age-fields">
        <label>
          とし
          <select value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="" disabled>
              えらんでね
            </option>
            {birthYears(now).map((y) => (
              <option key={y} value={y}>
                {y}ねん
              </option>
            ))}
          </select>
        </label>
        <label>
          つき
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="" disabled>
              えらんでね
            </option>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {m}がつ
              </option>
            ))}
          </select>
        </label>
      </div>
      <button type="button" className="btn primary" disabled={!ready} onClick={() => onAnswer(ageBandOf(Number(year), Number(month), now))}>
        つぎへ
      </button>
      <p className="login-parents">うまれた とし と つきは どこにも のこさないよ</p>
    </TitleFrame>
  )
}

/** 13歳以上: Google か メールの コード */
function Login({ error }: { error?: 'login-failed' }) {
  const account = useAccount()
  const [busy, setBusy] = useState(false)
  const [byEmail, setByEmail] = useState(false)
  const [message, setMessage] = useState<string | null>(error ? 'ログイン できなかったよ。もういちど ためしてね' : null)

  const signIn = async () => {
    if (!account) return
    if (!account.online()) {
      setMessage('ネットに つながってから ログインしてね')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      // うまくいけば Google のページへ移る
      await account.signIn()
    } catch (e) {
      console.warn('sign in failed', e)
      setMessage('ログイン できなかったよ。もういちど ためしてね')
      setBusy(false)
    }
  }

  if (byEmail)
    return (
      <TitleFrame>
        <EmailCodeForm emailLabel="メールアドレス" onBack={() => setByEmail(false)} />
      </TitleFrame>
    )

  return (
    <TitleFrame>
      <p className="login-lead">かんじを おぼえて モンスターを そだてよう</p>
      {message && <p role="alert" className="notice">{message}</p>}
      <button type="button" className="btn primary login-google" disabled={busy} onClick={signIn}>
        Googleで ログイン
      </button>
      <button type="button" className="btn primary login-email" disabled={busy} onClick={() => setByEmail(true)}>
        メールで ログイン
      </button>
      {/* ログインの すぐ下に 大きく（アプリとして ひらいて いれば 出ない） */}
      <InstallButton className="btn login-install" label={INSTALL_LABEL} />
      {isIosStandalone() && (
        <p className="notice login-ios">
          iPhone の ホームがめんから Google で ログインできない ときは、「メールで ログイン」を つかうか、Safari で ひらいて ログインしてね。
          （ホームがめんの アプリと Safari では、この たんまつの きろくは べつべつだよ）
        </p>
      )}
      <p className="login-parents">
        ログインに つかう アカウント（Google か メールアドレス）と、あそびの きろくを サーバーに ほぞんします
      </p>
    </TitleFrame>
  )
}

/** 13歳未満: おうちの人の メールだけ（Google の ボタンは 出さない） */
function ChildLogin() {
  const [step, setStep] = useState<'start' | 'consent'>('start')
  if (step === 'consent')
    return (
      <TitleFrame className="parent">
        <ParentConsent onBack={() => setStep('start')} />
      </TitleFrame>
    )
  return (
    <TitleFrame>
      <p className="login-lead">かんじを おぼえて モンスターを そだてよう</p>
      <button type="button" className="btn primary login-parent" onClick={() => setStep('consent')}>
        おうちの人の メールで はじめる
      </button>
      <InstallButton className="btn login-install" label={INSTALL_LABEL} />
      <p className="login-parents">おうちの ひとと いっしょに すすめてね</p>
    </TitleFrame>
  )
}

/** 保護者への 説明と 同意（チェックしないと コードを 送れない） */
function ParentConsent({ onBack }: { onBack: () => void }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <>
      <section className="parent-info" aria-labelledby="parent-info-title">
        <h2 id="parent-info-title">保護者の方へ</h2>
        <p>
          エレモンは、お子さまの遊びの記録をサーバーに保存し、端末を替えても続きから遊べるようにしています。
          13歳未満のお子さまは、保護者の方のメールアドレスでアカウントを作ります（Google ログインは使いません）。
        </p>
        <h3>保存するもの</h3>
        <ul>
          <li>保護者の方のメールアドレス（ログインのコードを送るため）</li>
          <li>お子さまのニックネーム（本名は入れないでください）</li>
          <li>遊びの記録（モンスター・ステージ・漢字の答えの記録・テストの記録・音の設定）</li>
          <li>同意した日時、サーバーのアクセス記録（IP アドレスなど。自動で残ります）</li>
        </ul>
        <p>生年月日は保存しません（この端末に「13歳未満かどうか」だけを残します）。広告は出さず、記録を売ったり渡したりしません。</p>
        <h3>保存する場所</h3>
        <p>この端末と、Supabase（米国の会社）の日本（東京）のサーバーです。ほかの人の記録は読めない設定にしています。</p>
        <h3>消しかた</h3>
        <p>
          アプリの「せってい」から、お子さま1人分（プレイヤー）またはアカウントごと、いつでも消せます。
          お問い合わせ: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
        <p>
          くわしくは <Link to="/privacy">プライバシーポリシー</Link> と <Link to="/terms">りようきやく</Link> をご覧ください。
          メールに届くコードを入力してログインすると、同意したものとして日時を記録します。
        </p>
      </section>
      <label className="consent-check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        ほごしゃです。ないようを 読んで どういします
      </label>
      <EmailCodeForm emailLabel="ほごしゃの メールアドレス" disabled={!agreed} onSend={setPendingConsent} onBack={onBack} />
    </>
  )
}

const codeErrorText = (e: unknown): string => {
  const reason = e instanceof AuthCodeError ? e.reason : 'other'
  switch (reason) {
    case 'network':
      return 'ネットに つながってから ためしてね'
    case 'rate':
      return 'おくりすぎたよ。しばらく まってから ためしてね'
    case 'invalid':
      return 'コードが ちがうか、きげんが きれて いるよ'
    case 'email':
      return 'この メールアドレスは つかえないよ'
    default:
      return 'うまく いかなかったよ。もういちど ためしてね'
  }
}

const looksLikeEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim())

/** メールに 6けたの コードを 送って、入れて ログインする */
function EmailCodeForm({
  emailLabel,
  disabled = false,
  onSend,
  onBack,
}: {
  emailLabel: string
  disabled?: boolean
  /** コードを 送れた とき（保護者の 同意の 記録用） */
  onSend?: (email: string) => void
  onBack: () => void
}) {
  const account = useAccount()
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const send = async () => {
    if (!account || disabled) return
    if (!looksLikeEmail(email)) return setMessage('メールアドレスを たしかめてね')
    if (!account.online()) return setMessage('ネットに つながってから ためしてね')
    setBusy(true)
    setMessage(null)
    try {
      const to = email.trim()
      // 送る まえに 同意を 覚える（ログインできたら サーバーに 記録する）
      onSend?.(to)
      await account.sendEmailCode(to)
      setSentTo(to)
      setCode('')
    } catch (e) {
      console.warn('send code failed', e)
      setMessage(codeErrorText(e))
    } finally {
      setBusy(false)
    }
  }

  const verify = async () => {
    if (!account || !sentTo) return
    const c = code.replace(/\s/g, '')
    if (!/^\d{6,10}$/.test(c)) return setMessage('メールに かいてある すうじを いれてね')
    setBusy(true)
    setMessage(null)
    try {
      await account.verifyEmailCode(sentTo, c)
    } catch (e) {
      console.warn('verify code failed', e)
      setMessage(codeErrorText(e))
      setBusy(false)
    }
  }

  if (sentTo)
    return (
      <form
        className="email-code"
        onSubmit={(e) => {
          e.preventDefault()
          void verify()
        }}
      >
        <p>
          {sentTo} に 6けたの コードを おくったよ。メールを みて いれてね（とどかない ときは まよいメールも みてね）
        </p>
        {message && <p role="alert" className="notice">{message}</p>}
        <label>
          コード
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
          />
        </label>
        <button type="submit" className="btn primary" disabled={busy}>
          ログイン
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => void send()}>
          コードを おくりなおす
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            setSentTo(null)
            setMessage(null)
          }}
        >
          メールアドレスを かえる
        </button>
      </form>
    )

  return (
    <form
      className="email-code"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {message && <p role="alert" className="notice">{message}</p>}
      <label>
        {emailLabel}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </label>
      <button type="submit" className="btn primary" disabled={busy || disabled || email.trim() === ''}>
        コードを おくる
      </button>
      <button type="button" className="btn" disabled={busy} onClick={onBack}>
        もどる
      </button>
    </form>
  )
}
