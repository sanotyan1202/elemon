import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { findStage, type Stage } from '../../core/stages'
import type { QuestionType } from '../../core/types'
import { pickOnePerChar } from '../../core/weakness'
import { useApp } from '../AppContext'
import { TestLoader, TestSession, type BackLink } from '../TestSession'

/** ステージのテスト（/stages/:id/read・write）。字ごとに1問、HP は問題数ぶん。 */
export default function StageTest({ type }: { type: QuestionType }) {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const stage = findStage(stages, id)
  if (!stage) return <Navigate to="/stages" replace />
  return <StageTestRun key={`${id}-${type}`} stage={stage} type={type} />
}

function StageTestRun({ stage, type }: { stage: Stage; type: QuestionType }) {
  // 「もういちど」で増やし、問題を作りなおす
  const [attempt, setAttempt] = useState(0)
  const back: BackLink = { to: `/stages/${stage.id}`, label: 'ステージへ' }
  return (
    <TestLoader
      key={attempt}
      grade={stage.grade}
      type={type}
      back={back}
      pick={(cands, stats, rng) => pickOnePerChar(cands, stats, stage.chars, rng)}
    >
      {(questions, strokes) => (
        <TestSession
          grade={stage.grade}
          type={type}
          questions={questions}
          strokes={strokes}
          mode={{ kind: 'stage', stageId: stage.id }}
          hits={questions.length}
          back={back}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
    </TestLoader>
  )
}
