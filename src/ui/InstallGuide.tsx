import { useState } from 'react'
import { dismissInstallGuide, isInstallGuideDismissed, isStandalone, shouldShowInstallGuide } from '../core/install'

interface Props {
  ua?: string
  standalone?: boolean
}

export default function InstallGuide({ ua = navigator.userAgent, standalone }: Props) {
  const [dismissed, setDismissed] = useState(isInstallGuideDismissed)
  const isStandaloneNow = standalone ?? isStandalone()
  if (dismissed || !shouldShowInstallGuide(ua, isStandaloneNow)) return null
  return (
    <aside className="install-guide">
      <p>したの 共有ボタン → 「ホーム画面に追加」を おしてね。きろくが きえにくく なるよ</p>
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
