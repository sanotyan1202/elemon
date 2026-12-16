import { useEffect, useState } from 'react'
import { dismissReminder, loadReminderMemory, saveReminderMemory, shouldShowReminder } from '../core/saveReminder'
import { useIsGuest } from './AccountContext'
import { useApp } from './AppContext'
import { useInstall } from './install'
import { useMonster } from './useMonster'

/**
 * ゲストの 子への 小さな おしらせ（ホーム）。区切り（はじめて ボスを たおした・7日ごと）だけ 出し、とじられる。
 * あそびは 止めない。そとへの リンクは 置かない
 */
export default function SaveReminder({ now = Date.now }: { now?: () => number }) {
  const { store, stages } = useApp()
  const guest = useIsGuest()
  const { profile } = useMonster()
  const { installed, platform } = useInstall()
  const [bossCleared, setBossCleared] = useState<boolean | null>(null)
  const [memory, setMemory] = useState(loadReminderMemory)

  const [orphans, setOrphans] = useState(false)
  const [orphansClosed, setOrphansClosed] = useState(false)

  useEffect(() => {
    if (!guest) return
    let cancelled = false
    store.orphans().then(
      (o) => {
        if (!cancelled) setOrphans(!!o)
      },
      () => {},
    )
    store.getStageProgress(stages.map((g) => g.bossId)).then(
      (m) => {
        if (!cancelled) setBossCleared([...m.values()].some((p) => p.clearedAt !== null))
      },
      () => {
        if (!cancelled) setBossCleared(false)
      },
    )
    return () => {
      cancelled = true
    }
  }, [guest, store, stages])

  // あずかりの 記録が ある: 保護者を よんで もらう（あそびは 止めない・とじられる）
  if (guest && orphans && !orphansClosed) {
    return (
      <div className="save-reminder" role="status">
        <p className="save-reminder__text">おうちの ひとを よんでね</p>
        <p className="save-reminder__sub">まえの ひとの きろくを あずかって いるよ（そのまま あそべるよ）</p>
        <button type="button" className="save-reminder__close" aria-label="おしらせを とじる" onClick={() => setOrphansClosed(true)}>
          ×
        </button>
      </div>
    )
  }
  if (!guest || !profile || bossCleared === null) return null
  const input = { guest, startedAt: profile.chosenAt, bossCleared, now: now(), memory }
  if (!shouldShowReminder(input)) return null

  const close = () => {
    const next = dismissReminder(memory, input)
    saveReminderMemory(next)
    setMemory(next)
  }

  return (
    <div className="save-reminder" role="status">
      <p className="save-reminder__text">おうちの ひとに 『データの ほぞん』を たのんでね</p>
      {platform === 'ios' && !installed && <p className="save-reminder__sub">ホームがめんに ついか すると きえにくく なるよ</p>}
      <button type="button" className="save-reminder__close" aria-label="おしらせを とじる" onClick={close}>
        ×
      </button>
    </div>
  )
}
