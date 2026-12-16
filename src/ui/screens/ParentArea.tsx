import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { readPersistRecord, type PersistState } from '../../storage/persist'
import { DEFAULT_SOUND, type OrphanRecords } from '../../storage/db'
import { maskEmail } from '../../sync/account'
import { loginEnabled } from '../../sync/loginFlag'
import { useAccount } from '../AccountContext'
import { useApp } from '../AppContext'
import InstallButton from '../InstallButton'
import { isIosStandalone, useInstall } from '../install'
import { useMonster } from '../useMonster'
import { CONTACT_EMAIL } from './Policy'

type ResetStep = 'idle' | 'first' | 'last'

const CONFIRM_GUARD_MS = 400

/** 保護者の 画面の 文（テストでも 使う） */
export const GUEST_DATA_STATUS = 'この たんまつだけに ほぞん されています。アプリを けす・きしゅへんこう・ブラウザの データを けすと きえます。'
export const GUEST_DATA_LOGIN = 'ログインすると サーバーに のこせます'

/** iPhone の ホーム画面に追加したアプリとして開いている（Google から戻れないことがある） */
export const IOS_STANDALONE_LOGIN_NOTE =
  'iPhone の ホームがめんの アプリから ログインできない ときは、Safari で ひらいて ログインしてください。（ホームがめんの アプリと Safari では、この たんまつの きろくは べつべつです）'

function useConfirmStep() {
  const [step, setStepState] = useState<ResetStep>('idle')
  const shownAt = useRef(0)
  const go = (next: ResetStep) => {
    shownAt.current = Date.now()
    setStepState(next)
  }
  const confirmed = () => Date.now() - shownAt.current >= CONFIRM_GUARD_MS
  return { step, go, reset: () => setStepState('idle'), confirmed }
}

/** ブラウザに「かってに けさないで」と たのめたか（いまの 状態を 読みなおす） */
function usePersistState(): PersistState | null {
  const [state, setState] = useState<PersistState | null>(() => readPersistRecord()?.state ?? null)
  useEffect(() => {
    let cancelled = false
    const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
    if (!storage || typeof storage.persisted !== 'function') return
    storage.persisted().then(
      (p) => {
        if (!cancelled && p) setState('granted')
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [])
  return state
}

/**
 * 保護者の 画面（せってい → 保護者の 確かめの おく）。
 * データの ほぞんの 状態・ログイン（Google）・ログアウト・アカウントの さくじょ・きろくを けす・そとへの リンク
 */
export default function ParentArea({ onClose }: { onClose: () => void }) {
  const account = useAccount()
  const loggedIn = account?.phase.name === 'ready'
  const guest = !account || account.phase.name === 'guest'

  return (
    <div className="parent-area">
      <section>
        <h2>ほごしゃの かたへ</h2>
        <button type="button" className="btn" onClick={onClose}>
          とじる
        </button>
      </section>

      <DataStatus loggedIn={loggedIn} email={account?.phase.name === 'ready' ? account.phase.user.email : null} canLogin={!!account} />

      {account && guest && <LoginSection />}
      {account && <OrphanSection />}
      {loggedIn && <AccountSection />}
      {guest && <EraseSection />}

      <section className="parent-links">
        <h2>きまり・といあわせ</h2>
        <p>
          <Link to="/privacy">プライバシーポリシー</Link>
          <span aria-hidden="true"> ・ </span>
          <Link to="/terms">りようきやく</Link>
        </p>
        <p>
          といあわせ: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </p>
      </section>
    </div>
  )
}

function DataStatus({ loggedIn, email, canLogin }: { loggedIn: boolean; email: string | null; canLogin: boolean }) {
  const { store } = useApp()
  const { installed, platform } = useInstall()
  const persist = usePersistState()

  return (
    <section className="data-status">
      <h2>データの ほぞん</h2>
      {loggedIn ? (
        <>
          <p role="status">
            Google アカウントで ログイン しています。あそびの きろくは この たんまつと サーバー（日本・東京）に ほぞん されています。
          </p>
          {email && <p className="account-email">{email}</p>}
        </>
      ) : (
        <p role="status" className="notice">
          {GUEST_DATA_STATUS}
          {canLogin && GUEST_DATA_LOGIN}
        </p>
      )}
      {!store.available ? (
        <p className="notice">この ブラウザでは、この たんまつに きろくを のこせません（プライベート ブラウズ など）。とじると きえます。</p>
      ) : persist === 'granted' ? (
        <p>ブラウザに「かってに けさないで」と たのんで あります。</p>
      ) : persist === 'denied' || persist === 'error' ? (
        <p>ブラウザが あき ようりょうの ために けす ことが あります。インストール して つかうと けされにくく なります。</p>
      ) : null}
      {platform === 'ios' && !installed && (
        <>
          <p className="notice">
            iPhone・iPad の Safari では、7日 つかわないと きろくが けされる ことが あります。ホームがめんに ついか（インストール）して
            つかうと けされにくく なります。
          </p>
          <InstallButton />
        </>
      )}
    </section>
  )
}

/** ゲストの とき: Google で ログイン（ゲストの 記録を アカウントに むすびつける） */
function LoginSection() {
  const account = useAccount()!
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  if (!loginEnabled()) return null

  const signIn = async () => {
    if (!account.online()) {
      setMessage('ネットに つながってから ログインしてください')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      // うまくいけば Google のページへ移る
      await account.signIn()
    } catch (e) {
      console.warn('sign in failed', e)
      setMessage('ログイン できませんでした。もういちど ためしてください')
      setBusy(false)
    }
  }

  return (
    <section className="account">
      <h2>ログイン（データの ほぞん・ひきつぎ）</h2>
      <p>
        Google アカウントで ログインすると、あそびの きろくを サーバーに ほぞんして、ほかの たんまつでも つづけられます。
        ログインは ほごしゃの かたが おこなって ください。
      </p>
      <p>
        この たんまつの きろくは、ログインした アカウントに むすびつけて おくります。アカウントに もう きろくが あるときは、
        どうするか えらべます（かってに まぜません）。
      </p>
      {message && <p role="alert" className="notice">{message}</p>}
      <button type="button" className="btn primary" disabled={busy} onClick={signIn}>
        Googleで ログイン
      </button>
      {isIosStandalone() && <p className="notice">{IOS_STANDALONE_LOGIN_NOTE}</p>}
    </section>
  )
}

/** あずかりの 記録（ログアウトの あとに 古いタブが 書いた、まだ 送れて いない 行） */
function OrphanSection() {
  const { store } = useApp()
  const [orphans, setOrphans] = useState<OrphanRecords | null>(null)
  const { step, go, reset, confirmed } = useConfirmStep()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    store.orphans().then(
      (o) => {
        if (!cancelled) setOrphans(o)
      },
      () => {},
    )
    return () => {
      cancelled = true
    }
  }, [store])

  if (!orphans) return null
  const who = maskEmail(orphans.owner?.email ?? null)
  const discard = async () => {
    try {
      await store.discardOrphans()
      setOrphans(null)
    } catch (e) {
      console.warn('discarding orphans failed', e)
      setFailed(true)
      reset()
    }
  }

  return (
    <section className="orphans">
      <h2>あずかって いる きろく</h2>
      <p role="status">
        まえに この たんまつで ログイン して いた {who} の、サーバーに おくれて いない きろくが {orphans.rows.length}こ
        あずかって あります（いまの きろくとは まぜて いません）。
      </p>
      {orphans.owner ? (
        <p>{who} の アカウントで ログインすると、その アカウントに おくります。</p>
      ) : (
        <p>だれの きろくか わからないので、おくれません。</p>
      )}
      {failed && <p role="alert">すてられませんでした。もういちど ためしてください</p>}
      {step === 'idle' && (
        <button type="button" className="btn danger" onClick={() => go('first')}>
          あずかって いる きろくを すてる…
        </button>
      )}
      {step !== 'idle' && (
        <div role="alertdialog" aria-label="かくにん">
          <p>あずかって いる きろく {orphans.rows.length}こが きえて、もとに もどせません</p>
          <button type="button" className="btn" onClick={reset}>やめる</button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirmed()) void discard()
            }}
          >
            すてる
          </button>
        </div>
      )}
    </section>
  )
}

type LogoutState ='idle' | 'busy' | 'offline' | 'auth' | 'dead-letter' | 'error'

/** ログイン中: ログアウト・アカウントを けす */
function AccountSection() {
  const account = useAccount()!
  const { sound } = useApp()
  const navigate = useNavigate()
  const [logout, setLogout] = useState<LogoutState>('idle')
  const [deadLetters, setDeadLetters] = useState(0)
  const { step, go, reset, confirmed } = useConfirmStep()
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)

  const doLogout = async (discardDeadLetters = false) => {
    setLogout('busy')
    try {
      const r = await account.logout({ discardDeadLetters })
      if (r === 'done') {
        sound.apply(DEFAULT_SOUND)
        navigate('/', { replace: true })
        return
      }
      if (r === 'dead-letter') setDeadLetters(await account.deadLetterCount())
      setLogout(r)
    } catch (e) {
      console.warn('logout failed', e)
      setLogout('error')
    }
  }

  const doDelete = async () => {
    setDeleting(true)
    setDeleteFailed(false)
    try {
      await account.deleteAccount()
      sound.apply(DEFAULT_SOUND)
      navigate('/', { replace: true })
    } catch (e) {
      console.warn('delete account failed', e)
      setDeleteFailed(true)
      setDeleting(false)
      reset()
    }
  }

  return (
    <section className="account">
      <h2>アカウント</h2>
      <p>ログアウトすると、この たんまつの きろくは けして（サーバーには のこります）、ログインしないで あそぶ はじめの じょうたいに もどります。</p>

      {logout === 'offline' && <p role="alert">ネットに つながってから ログアウトしてね</p>}
      {logout === 'error' && <p role="alert">ログアウト できなかったよ。もういちど ためしてね</p>}
      {logout === 'auth' && (
        <div role="alert">
          <p>ログインが きれて いて、きろくを おくれないよ。もういちど ログインしてね（きろくは この たんまつに のこるよ）</p>
          <button type="button" className="btn primary" onClick={() => account.signOutOnly()}>
            ログインしなおす
          </button>
        </div>
      )}
      {logout === 'dead-letter' && (
        <div role="alert">
          <p>サーバーに おくれない きろくが {deadLetters}こ あるよ。ログアウト すると その きろくは きえるよ</p>
          <button type="button" className="btn danger" onClick={() => doLogout(true)}>
            おくれない きろくを すてて ログアウト
          </button>
        </div>
      )}
      <button type="button" className="btn" disabled={logout === 'busy' || deleting} onClick={() => doLogout()}>
        {logout === 'busy' ? 'おくって いるよ…' : 'ログアウト'}
      </button>

      {deleteFailed && <p role="alert">けせなかったよ。ネットに つながって いるか たしかめてね</p>}
      {step === 'idle' && (
        <button type="button" className="btn danger" disabled={deleting || logout === 'busy'} onClick={() => go('first')}>
          アカウントを けす
        </button>
      )}
      {step === 'first' && (
        <div role="alertdialog" aria-label="かくにん">
          <p>ほんとうに けす？ サーバーの きろくも モンスターも ぜんぶ きえて、もとに もどせないよ</p>
          <button type="button" className="btn" onClick={reset}>やめる</button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirmed()) go('last')
            }}
          >
            けす
          </button>
        </div>
      )}
      {step === 'last' && (
        <div role="alertdialog" aria-label="さいごの かくにん">
          <p>さいごの かくにん</p>
          <button
            type="button"
            className="btn danger"
            disabled={deleting}
            onClick={() => {
              if (confirmed()) doDelete()
            }}
          >
            アカウントを ぜんぶ けす
          </button>
          <button type="button" className="btn" disabled={deleting} onClick={reset}>やめる</button>
        </div>
      )}
    </section>
  )
}

/** ゲスト（と ログインなしの ビルド）: この たんまつの きろくを ぜんぶ けす */
function EraseSection() {
  const { store, sound } = useApp()
  const { reload } = useMonster()
  const navigate = useNavigate()
  const { step, go, reset, confirmed } = useConfirmStep()
  const [failed, setFailed] = useState(false)

  const erase = async () => {
    try {
      await store.resetAll()
      sound.apply(DEFAULT_SOUND)
      reload()
      navigate('/choose', { replace: true })
    } catch (e) {
      console.warn('failed to reset', e)
      setFailed(true)
      reset()
    }
  }

  return (
    <section>
      <h2>きろく</h2>
      {failed && <p role="alert">けせなかったよ。もういちど ためしてね</p>}
      {step === 'idle' && (
        <button type="button" className="btn danger" onClick={() => go('first')}>
          きろくを ぜんぶ けす
        </button>
      )}
      {step === 'first' && (
        <div role="alertdialog" aria-label="かくにん">
          <p>ほんとうに けす？ モンスターも きえるよ</p>
          <button type="button" className="btn" onClick={reset}>やめる</button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirmed()) go('last')
            }}
          >
            けす
          </button>
        </div>
      )}
      {step === 'last' && (
        <div role="alertdialog" aria-label="さいごの かくにん">
          <p>さいごの かくにん</p>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirmed()) erase()
            }}
          >
            ぜんぶ けす
          </button>
          <button type="button" className="btn" onClick={reset}>やめる</button>
        </div>
      )}
    </section>
  )
}
