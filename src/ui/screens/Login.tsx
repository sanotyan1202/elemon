import { useState } from 'react'
import { Link } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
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

export default function Login({ error }: { error?: 'login-failed' }) {
  const { art } = useApp()
  const account = useAccount()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(error ? 'ログイン できなかったよ。もういちど ためしてね' : null)

  const starters = STARTERS.map((id) => creature(art, id)).filter((c) => c !== null)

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

  return (
    <div className="login-page">
      {art.titleBg && <img className="title-bg" src={art.titleBg} alt="" decoding="async" draggable={false} />}
      <div className="title-veil" aria-hidden="true" />
      <main className="screen login">
        {starters.length > 0 && (
          <div className="login-hero" aria-hidden="true">
            {starters.map((c) => (
              <MonsterImage key={c.id} art={formArt(c, 1)} facing="right" />
            ))}
          </div>
        )}
        <h1 className="logo login-title"><span className="logo__line">エレメンタリー</span><span className="logo__line">モンスターズ</span></h1>
        <p className="login-lead">かんじを おぼえて モンスターを そだてよう</p>
        {message && <p role="alert" className="notice">{message}</p>}
        <button type="button" className="btn primary login-google" disabled={busy} onClick={signIn}>
          Googleで ログイン
        </button>
        {/* ログインの すぐ下に 大きく（アプリとして ひらいて いれば 出ない） */}
        <InstallButton className="btn login-install" label={INSTALL_LABEL} />
        {isIosStandalone() && (
          <p className="notice login-ios">
            iPhone の ホームがめんから ログインできない ときは、Safari で ひらいて ログインしてね。
            （ホームがめんの アプリと Safari では、この たんまつの きろくは べつべつだよ）
          </p>
        )}
        <p className="login-parents">
          ほごしゃの かたへ：Google アカウントで ログインします。あそびの きろくを サーバーに ほぞんします
        </p>
        <p className="login-links">
          <Link to="/privacy">プライバシーポリシー</Link>
          <span aria-hidden="true"> ・ </span>
          <Link to="/terms">りようきやく</Link>
        </p>
      </main>
    </div>
  )
}