import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { practiceCleared } from '../../core/growth'
import { isStageLocked } from '../../core/roads'
import { findStage, type Stage } from '../../core/stages'
import type { QuestionType } from '../../core/types'
import { pickOnePerChar } from '../../core/weakness'
import { useApp } from '../AppContext'
import { Loading, TestLoader, TestSession, type BackLink } from '../TestSession'
import { clearedSet, useStageProgress } from '../useStages'

/**
 * ステージのバトル（/stages/:id/read・write）。練習をクリアしてから。
 * 字ごとに1問（まぜた順）を 出し、そのあと まちがえた字を もう一度…と 敵を たおすか やられるまで つづく
 */
export default function StageTest({ type }: { type: QuestionType }) {
  const { stages } = useApp()
  const id = useParams().id ?? ''
  const progress = useStageProgress()
  const stage = findStage(stages, id)
  if (!stage) return <Navigate to="/stages" replace />
  if (!progress) return <Loading />
  // まえの ステージが まだなら、ステージの詳細（いけないよ の案内）へ
  if (isStageLocked(stages, id, clearedSet(progress))) return <Navigate to={`/stages/${id}`} replace />
  // 練習がまだなら、テストは始めずにステージの詳細（練習への案内）へ
  if (!practiceCleared(progress.get(id)?.bestPractice ?? 0, stage.chars.length)) return <Navigate to={`/stages/${id}`} replace />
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
          back={back}
          onRetry={() => setAttempt((a) => a + 1)}
        />
      )}
    </TestLoader>
  )
}
