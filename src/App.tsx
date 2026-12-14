import { useEffect, useState, type ReactNode } from 'react'
import { HashRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { loadAvailableGrades, loadGradeData, loadGradeMap } from './core/data'
import { memoByGrade } from './core/memoByGrade'
import { loadStrokes } from './core/strokes'
import { openStore } from './storage/db'
import { AppContext, useApp, type AppContextValue } from './ui/AppContext'
import { parseGrade } from './ui/grade'
import Credits from './ui/screens/Credits'
import GradeSelect from './ui/screens/GradeSelect'
import Home from './ui/screens/Home'
import PracticeDetail from './ui/screens/PracticeDetail'
import PracticeList from './ui/screens/PracticeList'
import ReadingTest from './ui/screens/ReadingTest'
import Records from './ui/screens/Records'
import TestTypeSelect from './ui/screens/TestTypeSelect'
import WritingTest from './ui/screens/WritingTest'

async function buildContext(): Promise<AppContextValue> {
  const [store, gradeMap, availableGrades] = await Promise.all([openStore(), loadGradeMap(), loadAvailableGrades()])
  return {
    store,
    loadGrade: memoByGrade(loadGradeData),
    loadStrokes: memoByGrade(loadStrokes),
    gradeMap,
    availableGrades,
    rng: Math.random,
  }
}

/** URL の学年がデータのある学年でなければ、その区分の学年えらびに戻す。 */
function RequireGrade({ to, children }: { to: string; children: ReactNode }) {
  const { availableGrades } = useApp()
  const grade = parseGrade(useParams().grade)
  if (!grade || !availableGrades.includes(grade)) return <Navigate to={to} replace />
  return <>{children}</>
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
      <HashRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/test" element={<GradeSelect />} />
          <Route path="/test/:grade" element={<RequireGrade to="/test"><TestTypeSelect /></RequireGrade>} />
          <Route path="/test/:grade/read" element={<RequireGrade to="/test"><ReadingTest /></RequireGrade>} />
          <Route path="/test/:grade/write" element={<RequireGrade to="/test"><WritingTest /></RequireGrade>} />
          <Route path="/practice" element={<GradeSelect basePath="/practice" title="なんねんせいの かんじ？" />} />
          <Route path="/practice/:grade" element={<RequireGrade to="/practice"><PracticeList /></RequireGrade>} />
          <Route path="/practice/:grade/:char" element={<RequireGrade to="/practice"><PracticeDetail /></RequireGrade>} />
          <Route path="/records" element={<Records />} />
          <Route path="/credits" element={<Credits />} />
          <Route path="*" element={<main className="screen"><p>ページが ないよ</p><Link to="/">ホームへ</Link></main>} />
        </Routes>
      </HashRouter>
    </AppContext.Provider>
  )
}
