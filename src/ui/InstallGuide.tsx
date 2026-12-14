import { useState } from 'react'
import { dismissInstallGuide, isInstallGuideDismissed, isStandalone, shouldShowInstallGuide } from '../core/install'

interface Props {
  ua?: string
  standalone?: boolean
  maxTouchPoints?: number
}

export default function InstallGuide({ ua = navigator.userAgent, standalone, maxTouchPoints = navigator.maxTouchPoints }: Props) {
  const [dismissed, setDismissed] = useState(isInstallGuideDismissed)
  const isStandaloneNow = standalone ?? isStandalone()
  if (dismissed || !shouldShowInstallGuide(ua, isStandaloneNow, maxTouchPoints)) return null
  // iPhone は画面の下、iPad は画面の上に共有ボタンがある
  const position = /iPhone|iPod/.test(ua) ? 'した' : 'うえ'
  return (
    <aside className="install-guide">
      <p>{position}の 共有ボタン（□↑）→『ホーム画面に追加』を おしてね。きろくが きえにくく なるよ</p>
      <button
        type="button"
        className="btn"
        onClick={() => {
          dismissInstallGuide()
          setDismissed(true)
        }}
      >
        とじる
      </button>
    </aside>
  )
}
