import { useEffect, useState } from 'react'
import { HashRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { createSoundEngine } from './audio/sound'
import { loadArtManifest } from './core/art'
import { browserArtFetcher, createArtWarmer } from './core/artCache'
import { loadAvailableGrades, loadGradeData, loadGradeMap } from './core/data'
import { memoByGrade } from './core/memoByGrade'
import { loadStages } from './core/stages'
import { loadStrokes } from './core/strokes'
import { openStore } from './storage/db'
import type { AccountServices } from './sync/auth'
import { loginEnabled } from './sync/loginFlag'
import { readSupabaseEnv } from './sync/supabaseEnv'
import VersionWatch from './ui/VersionWatch'
import { AccountProvider, RequireAccount } from './ui/AccountContext'
import { AppContext, useApp, type AppContextValue } from './ui/AppContext'
import { preloadFonts } from './ui/fonts'
import { useMonster } from './ui/useMonster'
import { WarmOwnedArt } from './ui/useArtWarm'
import BossTest from './ui/screens/BossTest'
import ChooseMonster from './ui/screens/ChooseMonster'
import ConfigMissing from './ui/screens/ConfigMissing'
import { PrivacyPolicy, Terms } from './ui/screens/Policy'
import Credits from './ui/screens/Credits'
import Home from './ui/screens/Home'
import InstallPage from './ui/screens/InstallPage'
import MonsterScreen from './ui/screens/MonsterScreen'
import Records from './ui/screens/Records'
import Settings from './ui/screens/Settings'
import StageDetail from './ui/screens/StageDetail'
import StageList from './ui/screens/StageList'
import StageTest, { ToStageBattle } from './ui/screens/StageTest'
import Zukan from './ui/screens/Zukan'
import ZukanDetail from './ui/screens/ZukanDetail'

/**
 * 本物のログインとサーバー。1つだけ作る（StrictMode で2回作ると ?code= の交換が2回走るため）。
 * - disabled: VITE_ENABLE_LOGIN=false の ビルド（ログインの 画面も 同期も なし。Supabase を 作らない）
 * - missing: ログインは オンなのに Supabase の 設定が ない
 */
type RealServices = { kind: 'login' } | { kind: 'disabled' } | { kind: 'missing' }
let realServices: RealServices | undefined
function getRealServices(): RealServices {
  if (realServices === undefined) {
    // ビルドの ときに 畳まれる 形で 書く（ログインなしの ビルドに Supabase の 設定を 入れない）
    if (import.meta.env.VITE_ENABLE_LOGIN === 'false' || !loginEnabled()) realServices = { kind: 'disabled' }
    else realServices = readSupabaseEnv() ? { kind: 'login' } : { kind: 'missing' }
  }
  return realServices
}

let servicesPromise: Promise<AccountServices | null> | undefined
/**
 * supabase-js は あとから 読む（動的 import）。VITE_ENABLE_LOGIN=false の ビルドでは この 分岐が
 * ビルドの ときに 消え、supabase-js は ファイルにも 入らない
 */
function loadServices(): Promise<AccountServices | null> {
  if (!servicesPromise) {
    servicesPromise = (async () => {
      if (import.meta.env.VITE_ENABLE_LOGIN === 'false') return null
      const { createSupabaseServices } = await import('./sync/supabase')
      return createSupabaseServices()
    })()
  }
  return servicesPromise
}

/** テスト用: 次の App で 読みなおす */
export function resetRealServicesForTest(): void {
  realServices = undefined
  servicesPromise = undefined
}

async function buildContext(withLogin: boolean): Promise<AppContextValue> {
  const account = withLogin ? ((await loadServices()) ?? undefined) : undefined
  const [store, gradeMap, availableGrades, art, stages] = await Promise.all([
    openStore(),
    loadGradeMap(),
    loadAvailableGrades(),
    loadArtManifest(),
    loadStages(),
    // フォントが あとから かわって 画面が ずれないよう、さきに 読む（上限つき）
    preloadFonts(),
  ])
  return {
    art,
    stages,
    store,
    loadGrade: memoByGrade(loadGradeData),
    loadStrokes: memoByGrade(loadStrokes),
    gradeMap,
    availableGrades,
    rng: Math.random,
    sound: createSoundEngine(),
    warmArt: createArtWarmer(browserArtFetcher).warm,
    account,
  }
}

/** 音まわりの仕組み: 保存した設定の反映、最初のタップで音を出す、ボタンの音、隠れたら止める。 */
function SoundBridge() {
  const { store, sound } = useApp()

  useEffect(() => {
    let cancelled = false
    store.getSound().then(
      (s) => {
        if (!cancelled) sound.apply(s)
      },
      (e) => console.warn('failed to load sound settings', e),
    )
    return () => {
      cancelled = true
    }
  }, [store, sound])

  useEffect(() => {
    const unlock = () => sound.unlock()
    const tap = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('.btn')) sound.playSe('tap')
    }
    const visibility = () => sound.setPaused(document.visibilityState === 'hidden')
    // unlock() は軽くて何度呼んでもよい。iOS で中断されたあとも、次のタップで resume する
    document.addEventListener('pointerdown', unlock)
    document.addEventListener('touchend', unlock)
    document.addEventListener('click', unlock)
    document.addEventListener('click', tap)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('touchend', unlock)
      document.removeEventListener('click', unlock)
      document.removeEventListener('click', tap)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [sound])

  return null
}

/** モンスターをまだ選んでいなければ /choose へ。 */
function RequireMonster() {
  const { profile } = useMonster()
  if (profile === undefined) return <p className="screen">よみこみちゅう…</p>
  if (profile === null) return <Navigate to="/choose" replace />
  return (
    <>
      {/* なかまの 絵は はじめの ダウンロードに 入れないので、うしろで 読んでおく */}
      <WarmOwnedArt />
      <Outlet />
    </>
  )
}

function AppRoutes() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/install" element={<InstallPage />} />
        <Route element={<RequireAccount />}>
          <Route path="/choose" element={<ChooseMonster />} />
          <Route path="/credits" element={<Credits />} />
          <Route element={<RequireMonster />}>
            <Route path="/" element={<Home />} />
            <Route path="/stages" element={<StageList />} />
            <Route path="/stages/:id" element={<StageDetail />} />
            <Route path="/stages/:id/battle" element={<StageTest />} />
            {/* 前の じゅんび・よみバトル・かきバトルの URL は まざった バトルへ */}
            <Route path="/stages/:id/practice" element={<ToStageBattle />} />
            <Route path="/stages/:id/read" element={<ToStageBattle />} />
            <Route path="/stages/:id/write" element={<ToStageBattle />} />
            <Route path="/stages/:id/boss" element={<BossTest />} />
            <Route path="/monster" element={<MonsterScreen />} />
            <Route path="/zukan" element={<Zukan />} />
            <Route path="/zukan/:id" element={<ZukanDetail />} />
            <Route path="/records" element={<Records />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<main className="screen"><p>ページが ないよ</p><Link to="/">ホームへ</Link></main>} />
          </Route>
        </Route>
      </Routes>
    </HashRouter>
  )
}

/**
 * context を渡さなければ本物（IndexedDB・Supabase）で動く。ログインしなくても あそべ、保護者が あとから ログインできる。
 * テストは context を渡す。context.account があればログインの しくみつき、なければログインなし（Play 用ビルドと 同じ）で動く。
 */
export default function App({ context }: { context?: AppContextValue }) {
  const [real] = useState(() => (context ? undefined : getRealServices()))
  const [built, setBuilt] = useState<AppContextValue | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (context || !real || real.kind === 'missing') return
    let cancelled = false
    buildContext(real.kind === 'login').then(
      (c) => {
        if (!cancelled) setBuilt(c)
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [context, real])

  if (!context && real?.kind === 'missing') return <ConfigMissing />
  const value = context ?? built
  if (failed) return <p className="screen">よみこめなかったよ。もういちど ひらいてね</p>
  if (!value) return <p className="screen">よみこみちゅう…</p>

  return (
    <AppContext.Provider value={value}>
      {!context && <VersionWatch />}
      <SoundBridge />
      {value.account ? (
        <AccountProvider services={value.account}>
          <AppRoutes />
        </AccountProvider>
      ) : (
        <AppRoutes />
      )}
    </AppContext.Provider>
  )
}
