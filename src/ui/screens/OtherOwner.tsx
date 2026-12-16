import { useRef, useState } from 'react'
import type { LocalOwner } from '../../storage/db'
import { maskEmail } from '../../sync/account'

const CONFIRM_GUARD_MS = 400

/** 端末に、別のアカウントのまだ送れていない記録があるとき。移さず・勝手に消さない */
export default function OtherOwner({
  previous,
  pending,
  onRelogin,
  onDiscard,
}: {
  /** null: だれのものか分からない残り（ログアウトのあとに古いタブが書いたもの） */
  previous: LocalOwner | null
  pending: number
  /** ない ときは「ログインしなおす」を 出さない（だれの ものか 分からない・ログインして いない） */
  onRelogin?: () => Promise<void>
  onDiscard: () => void
}) {
  const who = maskEmail(previous?.email ?? null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const shownAt = useRef(0)

  return (
    <main className="screen other-owner">
      <h1>ちょっと まってね</h1>
      <p role="alert">この たんまつには {who} の おくれて いない きろくが あるよ</p>
      <div className="menu">
        {previous && onRelogin && (
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onRelogin()
              } finally {
                setBusy(false)
              }
            }}
          >
            {who}で ログインしなおす
          </button>
        )}
        {!confirming ? (
          <button
            type="button"
            className="btn danger"
            disabled={busy}
            onClick={() => {
              shownAt.current = Date.now()
              setConfirming(true)
            }}
          >
            おくれて いない きろくを すてる…
          </button>
        ) : (
          <div role="alertdialog" aria-label="かくにん">
            <p>
              {who} の おくれて いない きろく {pending}こが きえて、もとに もどせないよ
            </p>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              やめる
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                if (Date.now() - shownAt.current >= CONFIRM_GUARD_MS) onDiscard()
              }}
            >
              おくれて いない きろく {pending}こを すてて つづける
            </button>
          </div>
        )}
      </div>
    </main>
  )
}
