import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { BOSS_QUESTIONS, pickBossQuestions } from '../../core/boss'
import { makeReadingChoices } from '../../core/choices'
import { shuffle } from '../../core/random'
import type { GradeStages } from '../../core/stages'
import type { StrokeSet } from '../../core/strokes'
import type { SessionQuestion } from '../../core/testSession'
import { questionId, type Example, type QuestionType } from '../../core/types'
import { pickQuestions } from '../../core/weakness'
import { useApp } from '../AppContext'
import { useGradeData } from '../useGradeData'
import { isCleared, useStageProgress } from '../useStages'
import { useStrokes } from '../useStrokes'
import { Loading, Notice, TestSession, type BackLink } from '../TestSession'

/** ボス（/stages/:id/boss）。その学年のステージを全部クリアしてから。読み/書きがまざった10問 */
export default function BossTest() {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const gradeStages = stages.find((g) => g.bossId === id)
  if (!gradeStages) return <Navigate to="/stages" replace />
  if (!progress) return <Loading />
  if (!gradeStages.stages.every((s) => isCleared(progress, s.id))) return <Navigate to={`/stages/${id}`} replace />
  return <BossRun key={id} gradeStages={gradeStages} />
}

function BossRun({ gradeStages }: { gradeStages: GradeStages }) {
  // 「もういちど」で増やし、問題を作りなおす
  const [attempt, setAttempt] = useState(0)
  const { grade, bossId } = gradeStages
  // 開いている ボスの ページは すぐ バトルに なるので、もどる先は マップ（/stages）
  const back: BackLink = { to: '/stages', label: 'ステージへ' }
  return (
    <BossLoader key={attempt} gradeStages={gradeStages} back={back}>
      {(questions, strokes) => (
        <TestSession
          grade={grade}
          // 記録の種類は問題ごと（q.type）。ここはテスト記録の type に使うだけ
          type="read"
          questions={questions}
          strokes={strokes}
          mode={{ kind: 'boss', bossId }}
          back={back}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
    </BossLoader>
  )
}

interface LoaderProps {
  gradeStages: GradeStages
  back: BackLink
  children: (questions: SessionQuestion[], strokes: StrokeSet | null) => ReactNode
}

/** 学年データ・線データ・答えの記録から、ボスの問題を作る。線データがなければ その字は読みの問題にする */
function BossLoader({ gradeStages, back, children }: LoaderProps) {
  const { store, rng } = useApp()
  const { grade } = gradeStages
  const { data, failed: dataFailed } = useGradeData(grade)
  const { strokes, loading: strokesLoading } = useStrokes(grade)
  const [result, setResult] = useState<{ questions: SessionQuestion[] | null; failed: boolean }>({ questions: null, failed: false })

  useEffect(() => {
    if (!data || strokesLoading) return
    let cancelled = false
    ;(async () => {
      const byChar = new Map<string, Example[]>()
      for (const ex of data.examples) byChar.set(ex.char, [...(byChar.get(ex.char) ?? []), ex])
      const chars = [...new Set(gradeStages.stages.flatMap((s) => s.chars))].filter((c) => byChar.has(c))
      const picked = pickBossQuestions(chars, await store.allStats(), BOSS_QUESTIONS, rng)
      const plan = picked.map((p) => {
        const type: QuestionType = p.type === 'write' && !strokes?.[p.char] ? 'read' : p.type
        const cands = byChar.get(p.char)!.map((ex) => ({ id: questionId(ex.id, type), char: ex.char, ex }))
        return { type, cands }
      })
      const stats = await store.getStats(plan.flatMap((p) => p.cands.map((c) => c.id)))
      const questions = plan.map(({ type, cands }): SessionQuestion => {
        // 同じ字の例文からは苦手度の重みつきで1つ
        const [c] = pickQuestions(cands, stats, 1, rng) as typeof cands
        return {
          questionId: c.id,
          example: c.ex,
          type,
          choices: type === 'read' ? makeReadingChoices(c.ex, data.kanji, rng) : [],
        }
      })
      // まちがいの多い字から並ばないよう、出す順はまぜる
      if (!cancelled) setResult({ questions: shuffle(questions, rng), failed: false })
    })().catch(() => {
      if (!cancelled) setResult({ questions: null, failed: true })
    })
    return () => {
      cancelled = true
    }
  }, [data, strokes, strokesLoading, gradeStages, store, rng])

  if (dataFailed || result.failed) return <Notice back={back}>{'{問題|もんだい}を よみこめなかったよ'}</Notice>
  if (!result.questions) return <Loading />
  if (result.questions.length === 0) return <Notice back={back}>{'{問題|もんだい}が まだ ないよ'}</Notice>
  return <>{children(result.questions, strokes)}</>
}
