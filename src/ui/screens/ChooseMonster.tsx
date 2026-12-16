import { useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { SPECIES, type Species } from '../../core/monster'
import { requestPersist } from '../../storage/persist'
import { useApp } from '../AppContext'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'

const CONFIRM_GUARD_MS = 400

export default function ChooseMonster() {
  const { store, art } = useApp()
  const { profile } = useMonster()
  useBgm('home')
  const navigate = useNavigate()
  const [picked, setPicked] = useState<Species | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  // かくにんが でた直後の ダブルタップを むしする
  const shownAt = useRef(0)

  if (profile === undefined) return <p className="screen">よみこみちゅう…</p>
  if (profile) return <Navigate to="/" replace />

  // なまえは art-manifest.json が ただひとつの もと
  const nameOf = (sp: Species) => creature(art, sp)!.name

  const decide = async (species: Species) => {
    setBusy(true)
    setFailed(false)
    try {
      // 経験値は 0 から。maxLearned（計画4）はもう使わないので 0
      await store.chooseMonster(species, Date.now())
      // さいしょの 記録を 書いた: ブラウザに「かってに けさないで」と たのむ（ゲストの 記録は 端末だけに ある）
      void requestPersist()
      navigate('/', { replace: true })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <main className="screen choose">
      <h1>どの なかまに する？</h1>
      <div className="choose-list">
        {SPECIES.map((sp) => (
          <button
            key={sp}
            type="button"
            className="btn choose-card"
            onClick={() => {
              shownAt.current = Date.now()
              setPicked(sp)
            }}
            aria-label={nameOf(sp)}
          >
            <span className="choose-name">{nameOf(sp)}</span>
            <span className="choose-stage"><MonsterImage art={formArt(creature(art, sp)!, 1)} facing="right" /></span>
          </button>
        ))}
      </div>
      {picked && (
        <div className="confirm" role="dialog" aria-label="かくにん">
          <div className="confirm-box">
            <p>この こに する？ あとから かえられないよ</p>
            <p className="confirm-name">{nameOf(picked)}</p>
            {failed && <p className="notice">うまく いかなかったよ。もういちど おしてね</p>}
            <div className="confirm-actions">
              <button type="button" className="btn primary" disabled={busy}
                onClick={() => {
                  if (Date.now() - shownAt.current >= CONFIRM_GUARD_MS) decide(picked)
                }}
              >きめる</button>
              <button type="button" className="btn" disabled={busy} onClick={() => setPicked(null)}>やめる</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
