import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DEFAULT_SOUND, type SoundSettings } from '../../storage/db'
import { useAccount } from '../AccountContext'
import { useApp } from '../AppContext'
import InstallButton from '../InstallButton'
import { useInstall } from '../install'
import { useKanjiText } from '../KanjiText'
import { useMonster } from '../useMonster'

type ResetStep = 'idle' | 'first' | 'last'

const CONFIRM_GUARD_MS = 400

export default function Settings() {
  const { store, sound } = useApp()
  const account = useAccount()
  const { reload } = useMonster()
  const { installed } = useInstall()
  const navigate = useNavigate()
  const [settings, setSettings] = useState<SoundSettings>(DEFAULT_SOUND)
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState<ResetStep>('idle')
  const [failed, setFailed] = useState(false)
  const t = useKanjiText()
  // かくにんが でた直後の ダブルタップを むしする
  const shownAt = useRef(0)

  const goStep = (next: ResetStep) => {
    shownAt.current = Date.now()
    setStep(next)
  }
  const confirmed = () => Date.now() - shownAt.current >= CONFIRM_GUARD_MS

  useEffect(() => {
    let cancelled = false
    store.getSound().then(
      (s) => {
        if (cancelled) return
        setSettings(s)
        setLoaded(true)
      },
      () => {
        if (!cancelled) setLoaded(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  const change = (patch: Partial<SoundSettings>) => {
    const next = { ...settings, ...patch }
    setSettings(next)
    sound.apply(next)
    store.saveSound(next).catch((e) => console.warn('failed to save sound settings', e))
  }

  const erase = async () => {
    try {
      await store.resetAll()
      sound.apply(DEFAULT_SOUND)
      reload()
      navigate('/choose', { replace: true })
    } catch (e) {
      console.warn('failed to reset', e)
      setFailed(true)
      setStep('idle')
    }
  }

  return (
    <main className="screen settings">
      <Link className="back" to="/">ホームへ</Link>
      <h1>{t('{設定|せってい}')}</h1>

      <section>
        <h2>{t('{音|おと}')}</h2>
        <div className="setting-row">
          <label>
            <input
              type="checkbox"
              checked={settings.bgmOn}
              disabled={!loaded}
              onChange={(e) => change({ bgmOn: e.target.checked })}
            />
            {t('{音楽|おんがく}')}
          </label>
          <label>
            {t('{音楽|おんがく}の {大|おお}きさ')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={settings.bgmVolume}
              disabled={!loaded}
              onChange={(e) => change({ bgmVolume: Number(e.target.value) })}
            />
          </label>
        </div>
        <div className="setting-row">
          <label>
            <input
              type="checkbox"
              checked={settings.seOn}
              disabled={!loaded}
              onChange={(e) => change({ seOn: e.target.checked })}
            />
            {t('{効果音|こうかおん}')}
          </label>
          <label>
            {t('{効果音|こうかおん}の {大|おお}きさ')}
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={settings.seVolume}
              disabled={!loaded}
              onChange={(e) => change({ seVolume: Number(e.target.value) })}
            />
          </label>
        </div>
      </section>

      {!installed && (
        <section className="settings-app">
          <h2>アプリ</h2>
          <p>{t('ホーム{画面|がめん}から すぐ {遊|あそ}べるよ')}</p>
          <InstallButton />
        </section>
      )}

      {account ? (
        <AccountSection />
      ) : (
        // ログインなしで動いているとき（テストなど）だけ。ログイン中はサーバーから戻ってくるので出さない
        <section>
          <h2>きろく</h2>
          {failed && <p role="alert">けせなかったよ。もういちど ためしてね</p>}
          {step === 'idle' && (
            <button type="button" className="btn danger" onClick={() => goStep('first')}>
              きろくを ぜんぶ けす
            </button>
          )}
          {step === 'first' && (
            <div role="alertdialog" aria-label="かくにん">
              <p>ほんとうに けす？ モンスターも きえるよ</p>
              <button type="button" className="btn" onClick={() => setStep('idle')}>やめる</button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  if (confirmed()) goStep('last')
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
              <button type="button" className="btn" onClick={() => setStep('idle')}>やめる</button>
            </div>
          )}
        </section>
      )}
    </main>
  )
}

type LogoutState = 'idle' | 'busy' | 'offline' | 'auth' | 'dead-letter' | 'error'

/** ログイン中: アカウント（メール・ログアウト・アカウントを けす） */
function AccountSection() {
  const account = useAccount()!
  const { sound } = useApp()
  const navigate = useNavigate()
  const [logout, setLogout] = useState<LogoutState>('idle')
  const [deadLetters, setDeadLetters] = useState(0)
  const [step, setStep] = useState<ResetStep>('idle')
  const [deleting, setDeleting] = useState(false)
  const [deleteFailed, setDeleteFailed] = useState(false)
  const shownAt = useRef(0)
  const goStep = (next: ResetStep) => {
    shownAt.current = Date.now()
    setStep(next)
  }
  const confirmed = () => Date.now() - shownAt.current >= CONFIRM_GUARD_MS
  const email = account.phase.name === 'ready' ? account.phase.user.email : null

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
      setStep('idle')
    }
  }

  return (
    <section className="account">
      <h2>アカウント</h2>
      {email && <p className="account-email">{email}</p>}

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
        <button type="button" className="btn danger" disabled={deleting || logout === 'busy'} onClick={() => goStep('first')}>
          アカウントを けす
        </button>
      )}
      {step === 'first' && (
        <div role="alertdialog" aria-label="かくにん">
          <p>ほんとうに けす？ サーバーの きろくも モンスターも ぜんぶ きえて、もとに もどせないよ</p>
          <button type="button" className="btn" onClick={() => setStep('idle')}>やめる</button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirmed()) goStep('last')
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
          <button type="button" className="btn" disabled={deleting} onClick={() => setStep('idle')}>やめる</button>
        </div>
      )}
    </section>
  )
}
