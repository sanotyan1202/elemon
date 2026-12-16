import { Link } from 'react-router-dom'
import { useApp } from '../AppContext'
import InstallButton from '../InstallButton'
import { useInstall } from '../install'
import { INSTALL_LABEL } from './Login'

/**
 * インストール用の ページ（#/install）。ログイン なしで ひらける。
 * この URL を おくれば、ひらいて ボタンを おすだけで インストール できる。
 */
export default function InstallPage() {
  const { art } = useApp()
  const { installed } = useInstall()
  return (
    <div className="login-page">
      {art.titleBg && <img className="title-bg" src={art.titleBg} alt="" decoding="async" draggable={false} />}
      <div className="title-veil" aria-hidden="true" />
      <main className="screen login install-page">
        <h1 className="logo login-title"><span className="logo__line">エレメンタリー</span><span className="logo__line">モンスターズ</span></h1>
        {installed ? (
          <Link className="btn primary login-google" to="/">あそぶ</Link>
        ) : (
          <InstallButton className="btn primary login-google" label={INSTALL_LABEL} />
        )}
      </main>
    </div>
  )
}
