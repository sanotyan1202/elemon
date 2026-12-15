import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DEFAULT_SOUND, type SoundSettings } from '../../storage/db'
import { useApp } from '../AppContext'
import { useMonster } from '../useMonster'

type ResetStep = 'idle' | 'first' | 'last'

const CONFIRM_GUARD_MS = 400

export default function Settings() {
  const { store, sound } = useApp()
  const { reload } = useMonster()
  const navigate = useNavigate()
  const [settings, setSettings] = useState<SoundSettings>(DEFAULT_SOUND)
  const [loaded, setLoaded] = useState(false)
  const [step, setStep] = useState<ResetStep>('idle')
  const [failed, setFailed] = useState(false)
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
      <h1>せってい</h1>

      <section>
        <h2>おと</h2>
        <div className="setting-row">
          <label>
            <input
              type="checkbox"
              checked={settings.bgmOn}
              disabled={!loaded}
              onChange={(e) => change({ bgmOn: e.target.checked })}
            />
            おんがく
          </label>
          <label>
            おんがくの おおきさ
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
            こうかおん
          </label>
          <label>
            こうかおんの おおきさ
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
    </main>
  )
}
