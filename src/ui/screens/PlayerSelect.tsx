import { useState } from 'react'
import { PLAYER_NAME_MAX, cleanPlayerName, playerLabel } from '../../sync/account'
import type { PlayerInfo } from '../../sync/sync'

/** 「だれが あそぶ？」。プレイヤーが いなければ なまえを きめる ところから */
export default function PlayerSelect({
  players,
  onPick,
  onCreate,
  onSignOut,
}: {
  players: PlayerInfo[]
  onPick: (id: string) => void
  /** つくって その子で はじめる（失敗は 投げる） */
  onCreate: (name: string) => Promise<void>
  /** べつの アカウントで ログインしなおす（端末の 記録は 消さない） */
  onSignOut?: () => void
}) {
  const [adding, setAdding] = useState(players.length === 0)

  return (
    <main className="screen players">
      {adding ? (
        <>
          <h1>{players.length === 0 ? 'なまえを きめよう' : 'プレイヤーを ふやす'}</h1>
          <PlayerNameForm submitLabel="はじめる" onSubmit={onCreate} onCancel={players.length > 0 ? () => setAdding(false) : undefined} />
        </>
      ) : (
        <>
          <h1>だれが あそぶ？</h1>
          <div className="menu player-list">
            {players.map((p) => (
              <button key={p.id} type="button" className="btn primary" onClick={() => onPick(p.id)}>
                {playerLabel(p)}
              </button>
            ))}
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              ふやす
            </button>
          </div>
        </>
      )}
      {onSignOut && (
        <p className="players-signout">
          <button type="button" className="btn" onClick={onSignOut}>
            べつの アカウントで ログイン
          </button>
        </p>
      )}
    </main>
  )
}

/** ニックネームを いれる（8もじまで。ほんとうの なまえは いれない） */
export function PlayerNameForm({
  submitLabel,
  initial = '',
  onSubmit,
  onCancel,
}: {
  submitLabel: string
  initial?: string
  onSubmit: (name: string) => Promise<void>
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const clean = cleanPlayerName(name)

  return (
    <form
      className="player-name"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!clean || busy) return
        setBusy(true)
        setFailed(false)
        try {
          await onSubmit(clean)
        } catch (err) {
          console.warn('player name failed', err)
          setFailed(true)
        } finally {
          setBusy(false)
        }
      }}
    >
      <label>
        なまえ（ニックネーム）
        <input value={name} maxLength={PLAYER_NAME_MAX * 2} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <p className="hint">ほんとうの なまえは いれないでね。{PLAYER_NAME_MAX}もじ まで だよ</p>
      {failed && <p role="alert">できなかったよ。ネットに つながって いるか たしかめてね</p>}
      <button type="submit" className="btn primary" disabled={!clean || busy}>
        {submitLabel}
      </button>
      {onCancel && (
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>
          やめる
        </button>
      )}
    </form>
  )
}
