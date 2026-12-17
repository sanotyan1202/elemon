import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { makeReadingChoices } from '../../core/choices'
import { shuffle } from '../../core/random'
import { isStageLocked } from '../../core/roads'
import { findStage, type Stage } from '../../core/stages'
import type { StrokeSet } from '../../core/strokes'
import { mixReadWrite, type SessionQuestion } from '../../core/testSession'
import { questionId, type Example, type QuestionType } from '../../core/types'
import { pickQuestions } from '../../core/weakness'
import { useApp } from '../AppContext'
import { useGradeData } from '../useGradeData'
import { clearedSet, useStageProgress } from '../useStages'
import { useStrokes } from '../useStrokes'
import { Loading, Notice, TestSession, type BackLink } from '../TestSession'

/**
 * ステージの バトル（/stages/:id/battle）。よみと かきが まざった 問題を、敵を たおすか やられるまで 出す。
 * まえの ステージが まだなら ステージの ページ（いけないよ の 案内）へ
 */
export default function StageTest() {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const stage = findStage(stages, id)
  if (!stage) return <Navigate to="/stages" replace />
  if (!progress) return <Loading />
  if (isStageLocked(stages, id, clearedSet(progress))) return <Navigate to={`/stages/${id}`} replace />
  return <StageTestRun key={id} stage={stage} />
}

/** 前の よみ・かき・じゅんびの URL（/stages/:id/read・write・practice）は まざった バトルへ */
export function ToStageBattle() {
  const id = useParams().id ?? ''
  return <Navigate to={`/stages/${id}/battle`} replace />
}

function StageTestRun({ stage }: { stage: Stage }) {
  // 「もういちど」で増やし、問題を作りなおす
  const [attempt, setAttempt] = useState(0)
  // 開いている ステージの ページは すぐ バトルに なるので、もどる先は マップ（/stages）
  const back: BackLink = { to: '/stages', label: 'ステージへ' }
  return (
    <MixedLoader key={attempt} stage={stage} back={back}>
      {(questions, strokes) => (
        <TestSession
          grade={stage.grade}
          // 記録の type は 'read'（サーバーの 表の 形のまま）。問題ごとの 種類は q.type
          type="read"
          questions={questions}
          strokes={strokes}
          mode={{ kind: 'stage', stageId: stage.id }}
          back={back}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
    </MixedLoader>
  )
}

interface LoaderProps {
  stage: Stage
  back: BackLink
  children: (questions: SessionQuestion[], strokes: StrokeSet | null) => ReactNode
}

/**
 * そのステージの 字ごとに よみの 問題と かきの 問題を 1つずつ（例文は 苦手度の 重みつき）作り、
 * よみと かきを こうごに ならべる（mixReadWrite）。線データが ない字は よみの 問題だけ
 */
function MixedLoader({ stage, back, children }: LoaderProps) {
  const { store, rng } = useApp()
  const { data, failed: dataFailed } = useGradeData(stage.grade)
  const { strokes, loading: strokesLoading } = useStrokes(stage.grade)
  const [result, setResult] = useState<{ questions: SessionQuestion[] | null; failed: boolean }>({ questions: null, failed: false })

  useEffect(() => {
    if (!data || strokesLoading) return
    let cancelled = false
    ;(async () => {
      const byChar = new Map<string, Example[]>()
      for (const ex of data.examples) byChar.set(ex.char, [...(byChar.get(ex.char) ?? []), ex])
      // 字の 順を まぜる（よみと かきで 同じ 順。かきは mixReadWrite で 半分 ずれる）
      const chars = shuffle([...new Set(stage.chars)].filter((c) => byChar.has(c)), rng)
      const cands = (char: string, type: QuestionType) =>
        byChar.get(char)!.map((ex) => ({ id: questionId(ex.id, type), char, ex }))
      const all = chars.flatMap((c) => [...cands(c, 'read'), ...(strokes?.[c] ? cands(c, 'write') : [])])
      const stats = await store.getStats(all.map((c) => c.id))
      const build = (char: string, type: QuestionType): SessionQuestion => {
        const [c] = pickQuestions(cands(char, type), stats, 1, rng) as ReturnType<typeof cands>
        return {
          questionId: c.id,
          example: c.ex,
          type,
          choices: type === 'read' ? makeReadingChoices(c.ex, data.kanji, rng) : [],
        }
      }
      const reads = chars.map((c) => build(c, 'read'))
      const writes = chars.filter((c) => strokes?.[c]).map((c) => build(c, 'write'))
      const questions = mixReadWrite(reads, writes, rng() < 0.5)
      if (!cancelled) setResult({ questions, failed: false })
    })().catch(() => {
      if (!cancelled) setResult({ questions: null, failed: true })
    })
    return () => {
      cancelled = true
    }
  }, [data, strokes, strokesLoading, stage, store, rng])

  if (dataFailed || result.failed) return <Notice back={back}>{'{問題|もんだい}を よみこめなかったよ'}</Notice>
  if (!result.questions) return <Loading />
  if (result.questions.length === 0) return <Notice back={back}>{'{問題|もんだい}が まだ ないよ'}</Notice>
  return <>{children(result.questions, strokes)}</>
}
