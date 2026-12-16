import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { DEFAULT_SOUND, type SoundSettings } from '../../storage/db'
import { useApp } from '../AppContext'
import InstallButton from '../InstallButton'
import { useInstall } from '../install'
import { useParentGate } from '../ParentGate'
import ParentArea from './ParentArea'

export default function Settings() {
  const { store, sound } = useApp()
  const { installed } = useInstall()
  const [settings, setSettings] = useState<SoundSettings>(DEFAULT_SOUND)
  const [loaded, setLoaded] = useState(false)
  // 保護者の 確かめを とおった（この 画面を はなれたら もどる）
  const [parent, setParent] = useState(false)
  const gate = useParentGate()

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

  if (parent) {
    return (
      <main className="screen settings">
        <Link className="back" to="/">ホームへ</Link>
        <h1>せってい</h1>
        <ParentArea onClose={() => setParent(false)} />
      </main>
    )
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

      {!installed && (
        <section className="settings-app">
          <h2>アプリ</h2>
          <p>ホームがめんから すぐ あそべるよ</p>
          <InstallButton />
        </section>
      )}

      <section className="settings-parent">
        <h2>おうちの ひと</h2>
        <p>データの ほぞん・ひきつぎ・きろくを けす などは、おうちの ひとが するよ</p>
        <button type="button" className="btn" onClick={() => gate.ask(() => setParent(true))}>
          ほごしゃの かたへ（データの ほぞん・ひきつぎ）
        </button>
      </section>
      {gate.element}
    </main>
  )
}
