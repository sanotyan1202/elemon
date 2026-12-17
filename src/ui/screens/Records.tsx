import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { findStage, type GradeStages } from '../../core/stages'
import type { QuestionType } from '../../core/types'
import type { TestRecord } from '../../storage/db'
import { useApp } from '../AppContext'
import { battleName, LABELS, worldName } from '../labels'
import { useKanjiText } from '../KanjiText'
import { Phrases } from '../Phrases'
import { tallyText } from './TestResult'

const pad = (n: number) => String(n).padStart(2, '0')

/** M/D HH:mm（端末のローカル時刻） */
export function formatAt(at: number): string {
  const d = new Date(at)
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const typeName = (t: QuestionType) => (t === 'read' ? '{読|よ}み' : '{書|か}き')

/**
 * ステージ・ボスの きろくは「せいかい ○もん / ○もん」。答えの ならび（items）から 数えるので、
 * 前の 100点満点の きろくも 同じように 読める（やられた回は 答えた数まで）
 */
function recordTally(r: TestRecord): string {
  const correct = r.items.filter((x) => x.correct).length
  return tallyText(correct, r.items.length)
}

/**
 * ステージの きろくの バトルの よびかた。よみと かきが まざった バトルは 記録の type が 'read' のままなので、
 * 答えの ならび（items の questionId の うしろの :read・:write）で 見分ける。ぜんぶ 同じ 種類なら 前の よみ・かきバトル
 */
export function stageBattleLabel(r: TestRecord): string {
  const kinds = new Set(r.items.map((x) => (x.questionId.endsWith(':write') ? 'write' : 'read')))
  return kinds.size > 1 ? LABELS.battle : battleName(r.type)
}

/** ステージの番号（1から）。データにないステージは id の末尾の数字 */
function stageNumber(stages: GradeStages[], id: string): number | string {
  const s = findStage(stages, id)
  if (s) return s.index + 1
  const m = /(\d+)$/.exec(id)
  return m ? Number(m[1]) : id
}

export default function Records() {
  const { store, stages } = useApp()
  const [records, setRecords] = useState<TestRecord[] | null>(null)
  const [failed, setFailed] = useState(false)
  const t = useKanjiText()

  useEffect(() => {
    let cancelled = false
    store.listTestRecords().then(
      (r) => {
        if (!cancelled) setRecords(r)
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [store])

  return (
    <main className="screen">
      <Link className="back" to="/">ホームへ</Link>
      <h1>{t('{記録|きろく}')}</h1>
      {failed ? (
        <p>{t('{記録|きろく}が よみこめませんでした')}</p>
      ) : records === null ? (
        <p>よみこみちゅう…</p>
      ) : records.length === 0 ? (
        <p>{t('まだ {記録|きろく}が ないよ')}</p>
      ) : (
        <ul className="records">
          {records.map((r) =>
            r.kind === 'boss' ? (
              <li key={r.id}>
                <span className="records__at">{formatAt(r.at)}</span>
                <span className="records__label"><Phrases text={`${worldName(r.grade)} ボス`} /></span>
                <strong>{t(recordTally(r))}</strong>
              </li>
            ) : r.kind === 'stage' && r.stageId ? (
              <li key={r.id}>
                <span className="records__at">{formatAt(r.at)}</span>
                <span className="records__label">
                  <Phrases text={`${worldName(r.grade)} ステージ${stageNumber(stages, r.stageId)} ${stageBattleLabel(r)}`} />
                </span>
                <strong>{t(recordTally(r))}</strong>
              </li>
            ) : (
              <li key={r.id}>
                <span className="records__at">{formatAt(r.at)}</span>
                <span className="records__label"><Phrases text={`${worldName(r.grade)} ${typeName(r.type)}`} /></span>
                <strong>{r.score}/{r.max}{t('{点|てん}')}</strong>
              </li>
            ),
          )}
        </ul>
      )}
    </main>
  )
}
