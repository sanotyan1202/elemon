import { useEffect, useRef, useState } from 'react'
import type { LocalPresence } from '../../storage/db'
import type { MigrateChoice } from '../../sync/account'
import type { AuthUser } from '../../sync/auth'
import type { RemoteSummary } from '../../sync/sync'
import { useApp } from '../AppContext'

const CONFIRM_GUARD_MS = 400

/**
 * 保護者が ログインした アカウントに もう 記録が あり、この 端末にも（ログインしないで あそんだ）記録が ある。
 * どうするか 保護者が えらぶ（かってに まぜない）
 */
export default function MigrateQuestion({
  user,
  remote,
  onAnswer,
  onCancel,
}: {
  user: AuthUser
  remote: RemoteSummary
  onAnswer: (c: MigrateChoice) => void
  onCancel: () => Promise<void>
}) {
  const { store } = useApp()
  const [presence, setPresence] = useState<LocalPresence | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [busy, setBusy] = useState(false)
  const shownAt = useRef(0)

  useEffect(() => {
    let cancelled = false
    store.localPresence().then(
      (p) => {
        if (!cancelled) setPresence(p)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [store])

  return (
    <main className="screen migrate">
      <h1>この アカウントには もう きろくが あります</h1>
      {user.email && <p className="migrate-email">{user.email}</p>}
      <div className="migrate-compare">
        <div>
          <h2>この たんまつ</h2>
          {presence && (
            <ul className="migrate-summary">
              <li>モンスター {presence.creatures}ひき</li>
              <li>ステージ {presence.stages}こ</li>
              <li>テストの きろく {presence.tests}かい</li>
            </ul>
          )}
        </div>
        <div>
          <h2>アカウント</h2>
          <ul className="migrate-summary">
            <li>モンスター {remote.creatures}ひき</li>
            <li>ステージ {remote.stages}こ</li>
            <li>テストの きろく {remote.tests}かい</li>
          </ul>
        </div>
      </div>
      <div className="menu">
        <button type="button" className="btn primary" disabled={busy} onClick={() => onAnswer('move')}>
          この たんまつの きろくも アカウントに あわせる
        </button>
        {!confirmDiscard ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              shownAt.current = Date.now()
              setConfirmDiscard(true)
            }}
          >
            アカウントの きろくで つづける（この たんまつの きろくは けす）
          </button>
        ) : (
          <div role="alertdialog" aria-label="かくにん">
            <p>この たんまつの きろくが きえて、もとに もどせません</p>
            <button type="button" className="btn" onClick={() => setConfirmDiscard(false)}>
              やめる
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (Date.now() - shownAt.current >= CONFIRM_GUARD_MS) onAnswer('discard')
              }}
            >
              けして アカウントの きろくで つづける
            </button>
          </div>
        )}
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={async () => {
            setBusy(true)
            try {
              await onCancel()
            } finally {
              setBusy(false)
            }
          }}
        >
          ログインを やめる（この たんまつの きろくは そのまま）
        </button>
      </div>
      <p className="migrate-note">
        「あわせる」は、りょうほうの きろくを ひとつに します（けいけんちや せいせきは 大きい ほうを のこします）。
        きょうだいの アカウントなど、ちがう アカウントで ログインした ときは「ログインを やめる」を えらんでください。
      </p>
    </main>
  )
}
