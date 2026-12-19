import { useEffect, useState } from 'react'
import { HashRouter, Link, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { createSoundEngine } from './audio/sound'
import { loadArtManifest } from './core/art'
import { browserArtFetcher, createArtWarmer } from './core/artCache'
import { loadAvailableGrades, loadGradeData, loadGradeMap } from './core/data'
import { liftsFor } from './core/liftLevels'
import { memoByGrade } from './core/memoByGrade'
import { loadStages } from './core/stages'
import { loadStrokes } from './core/strokes'
import { openStore } from './storage/db'
import type { AccountServices } from './sync/auth'
import { createSupabaseServices } from './sync/supabase'
import { AccountProvider, RequireAccount } from './ui/AccountContext'
import { AppContext, useApp, type AppContextValue } from './ui/AppContext'
import { preloadFonts } from './ui/fonts'
import { LearnedKanjiProvider } from './ui/KanjiText'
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

/** 本物のログインとサーバー。1つだけ作る（StrictMode で2回作ると ?code= の交換が2回走るため） */
let realServices: AccountServices | null | undefined
function getRealServices(): AccountServices | null {
  if (realServices === undefined) realServices = createSupabaseServices()
  return realServices
}

async function buildContext(account: AccountServices): Promise<AppContextValue> {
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

/** 前に Lv.1 で なかまに なった 子を、つかまえた ときの 敵の レベルまで 上げる（ひらく たびに たしかめる。上げたあとは 何も しない） */
function LiftCaughtLevels() {
  const { store, art, stages } = useApp()
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [rows, records] = await Promise.all([store.allCreatures(), store.listTestRecords()])
      const lifts = liftsFor(art, stages, rows, records)
      for (const l of lifts) {
        if (cancelled) return
        await store.addExp(l.id, l.amount)
      }
    })().catch((e) => console.warn('failed to lift caught levels', e))
    return () => {
      cancelled = true
    }
  }, [store, art, stages])
  return null
}

/** モンスターをまだ選んでいなければ /choose へ。 */
function RequireMonster() {
  const { profile } = useMonster()
  if (profile === undefined) return <p className="screen">よみこみちゅう…</p>
  if (profile === null) return <Navigate to="/choose" replace />
  return (
    <>
      <LiftCaughtLevels />
      {/* なかまの 絵は はじめの ダウンロードに 入れないので、うしろで 読んでおく */}
      <WarmOwnedArt />
      <Outlet />
    </>
  )
}

function AppRoutes() {
  return (
    <HashRouter>
      {/* ならった 漢字（ボスを たおした ワールドの 漢字）を 地の文で 漢字に する */}
      <LearnedKanjiProvider>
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
      </LearnedKanjiProvider>
    </HashRouter>
  )
}

/**
 * context を渡さなければ本物（IndexedDB・Supabase のログイン必須）で動く。
 * テストは context を渡す。context.account があればログイン必須、なければログインなしで動く。
 */
export default function App({ context }: { context?: AppContextValue }) {
  const [services] = useState(() => (context ? undefined : getRealServices()))
  const [built, setBuilt] = useState<AppContextValue | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (context || !services) return
    let cancelled = false
    buildContext(services).then(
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
  }, [context, services])

  if (!context && !services) return <ConfigMissing />
  const value = context ?? built
  if (failed) return <p className="screen">よみこめなかったよ。もういちど ひらいてね</p>
  if (!value) return <p className="screen">よみこみちゅう…</p>

  return (
    <AppContext.Provider value={value}>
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
