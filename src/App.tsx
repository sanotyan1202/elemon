import { useEffect, useState, type ReactNode } from 'react'
import { HashRouter, Link, Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { createSoundEngine } from './audio/sound'
import { loadArtManifest } from './core/art'
import { loadAvailableGrades, loadGradeData, loadGradeMap } from './core/data'
import { memoByGrade } from './core/memoByGrade'
import { loadStages } from './core/stages'
import { loadStrokes } from './core/strokes'
import { openStore } from './storage/db'
import { AppContext, useApp, type AppContextValue } from './ui/AppContext'
import { parseGrade } from './ui/grade'
import { useMonster } from './ui/useMonster'
import BossTest from './ui/screens/BossTest'
import ChooseMonster from './ui/screens/ChooseMonster'
import Credits from './ui/screens/Credits'
import GradeSelect from './ui/screens/GradeSelect'
import Home from './ui/screens/Home'
import MonsterScreen from './ui/screens/MonsterScreen'
import PracticeDetail from './ui/screens/PracticeDetail'
import PracticeList from './ui/screens/PracticeList'
import ReadingTest from './ui/screens/ReadingTest'
import Records from './ui/screens/Records'
import Settings from './ui/screens/Settings'
import StageDetail from './ui/screens/StageDetail'
import StagePractice from './ui/screens/StagePractice'
import StageList from './ui/screens/StageList'
import StageTest from './ui/screens/StageTest'
import TestTypeSelect from './ui/screens/TestTypeSelect'
import WritingTest from './ui/screens/WritingTest'
import Zukan from './ui/screens/Zukan'
import ZukanDetail from './ui/screens/ZukanDetail'

async function buildContext(): Promise<AppContextValue> {
  const [store, gradeMap, availableGrades, art, stages] = await Promise.all([
    openStore(),
    loadGradeMap(),
    loadAvailableGrades(),
    loadArtManifest(),
    loadStages(),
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

/** URL の学年がデータのある学年でなければ、その区分の学年えらびに戻す。 */
function RequireGrade({ to, children }: { to: string; children: ReactNode }) {
  const { availableGrades } = useApp()
  const grade = parseGrade(useParams().grade)
  if (!grade || !availableGrades.includes(grade)) return <Navigate to={to} replace />
  return <>{children}</>
}

/** モンスターをまだ選んでいなければ /choose へ。 */
function RequireMonster() {
  const { profile } = useMonster()
  if (profile === undefined) return <p className="screen">よみこみちゅう…</p>
  if (profile === null) return <Navigate to="/choose" replace />
  return <Outlet />
}

export default function App({ context }: { context?: AppContextValue }) {
  const [built, setBuilt] = useState<AppContextValue | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (context) return
    let cancelled = false
    buildContext().then(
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
  }, [context])

  const value = context ?? built
  if (failed) return <p className="screen">よみこめなかったよ。もういちど ひらいてね</p>
  if (!value) return <p className="screen">よみこみちゅう…</p>

  return (
    <AppContext.Provider value={value}>
      <SoundBridge />
      <HashRouter>
        <Routes>
          <Route path="/choose" element={<ChooseMonster />} />
          <Route path="/credits" element={<Credits />} />
          <Route element={<RequireMonster />}>
            <Route path="/" element={<Home />} />
            <Route path="/stages" element={<StageList />} />
            <Route path="/stages/:id" element={<StageDetail />} />
            <Route path="/stages/:id/practice" element={<StagePractice />} />
            <Route path="/stages/:id/read" element={<StageTest type="read" />} />
            <Route path="/stages/:id/write" element={<StageTest type="write" />} />
            <Route path="/stages/:id/boss" element={<BossTest />} />
            <Route path="/monster" element={<MonsterScreen />} />
            <Route path="/zukan" element={<Zukan />} />
            <Route path="/zukan/:id" element={<ZukanDetail />} />
            <Route path="/test" element={<GradeSelect />} />
            <Route path="/test/:grade" element={<RequireGrade to="/test"><TestTypeSelect /></RequireGrade>} />
            <Route path="/test/:grade/read" element={<RequireGrade to="/test"><ReadingTest /></RequireGrade>} />
            <Route path="/test/:grade/write" element={<RequireGrade to="/test"><WritingTest /></RequireGrade>} />
            <Route path="/practice" element={<GradeSelect basePath="/practice" title="なんねんせいの かんじ？" />} />
            <Route path="/practice/:grade" element={<RequireGrade to="/practice"><PracticeList /></RequireGrade>} />
            <Route path="/practice/:grade/:char" element={<RequireGrade to="/practice"><PracticeDetail /></RequireGrade>} />
            <Route path="/records" element={<Records />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<main className="screen"><p>ページが ないよ</p><Link to="/">ホームへ</Link></main>} />
          </Route>
        </Routes>
      </HashRouter>
    </AppContext.Provider>
  )
}
