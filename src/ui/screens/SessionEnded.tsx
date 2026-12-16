import { useRef, useState } from 'react'
import type { LocalOwner } from '../../storage/db'
import { maskEmail } from '../../sync/account'
import { useAccount } from '../AccountContext'
import { isIosStandalone } from '../install'
import { useParentGate } from '../ParentGate'
import { IOS_STANDALONE_LOGIN_NOTE } from './ParentArea'

const CONFIRM_GUARD_MS = 400

/**
 * ログインが 切れた（端末には その人の 記録が ある）。ゲストの 記録と まぜないよう、ここで 止める。
 * ログインしなおす・この 端末の 記録を 消して ゲストで はじめる は 保護者の 確かめの おく
 */
export default function SessionEnded({ previous, pending }: { previous: LocalOwner; pending: number }) {
  const account = useAccount()!
  const who = maskEmail(previous.email)
  const gate = useParentGate()
  const [parent, setParent] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const shownAt = useRef(0)

  const signIn = async () => {
    if (!account.online()) {
      setMessage('ネットに つながってから ログインしてください')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      await account.signIn()
    } catch (e) {
      console.warn('sign in failed', e)
      setMessage('ログイン できませんでした。もういちど ためしてください')
      setBusy(false)
    }
  }

  return (
    <main className="screen session-ended">
      <h1>ログインが きれたよ</h1>
      <p role="alert">
        この たんまつには {who} の きろくが あるよ。おうちの ひとに もういちど ログイン して もらってね
      </p>
      {!parent ? (
        <button type="button" className="btn primary" onClick={() => gate.ask(() => setParent(true))}>
          ほごしゃの かたへ
        </button>
      ) : (
        <div className="menu">
          {message && <p role="alert" className="notice">{message}</p>}
          <button type="button" className="btn primary" disabled={busy} onClick={signIn}>
            Googleで ログイン
          </button>
          {isIosStandalone() && <p className="notice">{IOS_STANDALONE_LOGIN_NOTE}</p>}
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
              この たんまつの きろくを けして、ログインしないで あそぶ…
            </button>
          ) : (
            <div role="alertdialog" aria-label="かくにん">
              <p>
                {pending > 0
                  ? `サーバーに おくれて いない きろく ${pending}こが きえて、もとに もどせません`
                  : 'この たんまつの きろくを けします（サーバーの きろくは のこるので、ログインすれば もどせます）'}
              </p>
              <button type="button" className="btn" onClick={() => setConfirming(false)}>
                やめる
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => {
                  if (Date.now() - shownAt.current < CONFIRM_GUARD_MS) return
                  setBusy(true)
                  account.discardAndStartGuest().catch((e) => {
                    console.warn('discard failed', e)
                    setBusy(false)
                  })
                }}
              >
                けして はじめる
              </button>
            </div>
          )}
        </div>
      )}
      {gate.element}
    </main>
  )
}
