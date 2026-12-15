import { useEffect, useState } from 'react'
import type { LocalPresence } from '../../storage/db'
import type { MigrateChoice } from '../../sync/account'
import type { AuthUser } from '../../sync/auth'
import { useApp } from '../AppContext'

/** 最初のログインで、この端末にある記録をこのアカウントに移すか聞く */
export default function MigrateQuestion({ user, onAnswer }: { user: AuthUser; onAnswer: (c: MigrateChoice) => void }) {
  const { store } = useApp()
  const [presence, setPresence] = useState<LocalPresence | null>(null)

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
      <h1>この きろくを このアカウントに うつす？</h1>
      {user.email && <p className="migrate-email">{user.email}</p>}
      {presence && (
        <ul className="migrate-summary">
          <li>モンスター {presence.creatures}ひき</li>
          <li>ステージ {presence.stages}こ</li>
          <li>テストの きろく {presence.tests}かい</li>
        </ul>
      )}
      <div className="menu">
        <button type="button" className="btn primary" onClick={() => onAnswer('move')}>
          はい、うつす
        </button>
        <button type="button" className="btn" onClick={() => onAnswer('discard')}>
          いいえ、この たんまつの きろくは けす
        </button>
      </div>
      <p className="migrate-note">
        「いいえ」に すると、この たんまつの きろくは きえて、アカウントの きろくで はじめるよ。
        きょうだいの きろくなら「いいえ」に してね
      </p>
    </main>
  )
}
