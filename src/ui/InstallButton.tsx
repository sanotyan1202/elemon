import { useState } from 'react'
import { useInstall } from './install'

/** iPhone の きょうゆうボタン（□に↑） */
function ShareIcon() {
  return (
    <svg className="share-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 9H6.5A1.5 1.5 0 0 0 5 10.5v9A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 17.5 9H16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 14V3M8 6.5 12 2.5l4 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * 「アプリに する」ボタン。ブラウザが インストール画面を 出せれば それを、
 * 出せなければ（iPhone など）てじゅんを 見せる。アプリとして ひらいて いれば 出さない。
 */
export default function InstallButton({ className = 'btn', label = 'インストール' }: { className?: string; label?: string }) {
  const install = useInstall()
  const [open, setOpen] = useState(false)
  if (install.installed) return null
  if (install.installedElsewhere) {
    return (
      <p className="install-done" role="status">
        インストール ずみだよ。ホームがめんの アイコンから ひらいてね
      </p>
    )
  }

  const onClick = async () => {
    if (install.canPrompt && (await install.prompt())) return
    setOpen(true)
  }

  return (
    <>
      <button type="button" className={`${className} install-btn`} onClick={onClick}>
        {label}
      </button>
      {open && (
        <div className="confirm" onClick={() => setOpen(false)}>
          <div
            className="confirm-box install-steps"
            role="dialog"
            aria-modal="true"
            aria-label="インストールの しかた"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="install-steps__title">インストールの しかた</p>
            {install.platform === 'ios' && install.iosOtherBrowser ? (
              <p>
                Safari（サファリ）で この ページを ひらいてから、
                <span className="nowrap">きょうゆうボタン</span>（<ShareIcon />）→『ホームがめんに ついか』を おしてね
              </p>
            ) : install.platform === 'ios' ? (
              <p>
                {install.iphone ? 'したの' : 'うえの'} <span className="nowrap">きょうゆうボタン</span>
                （<span className="nowrap">□に↑ <ShareIcon /></span>）→『ホームがめんに ついか』を おしてね
              </p>
            ) : (
              <p>
                ブラウザの メニュー（︙）→『アプリを インストール』か『ホームがめんに ついか』を えらんでね
              </p>
            )}
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              とじる
            </button>
          </div>
        </div>
      )}
    </>
  )
}
