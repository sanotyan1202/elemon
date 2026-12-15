import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { findStage, type GradeStages } from '../../core/stages'
import type { QuestionType } from '../../core/types'
import type { TestRecord } from '../../storage/db'
import { useApp } from '../AppContext'
import { battleName } from '../labels'

const pad = (n: number) => String(n).padStart(2, '0')

/** M/D HH:mm（端末のローカル時刻） */
export function formatAt(at: number): string {
  const d = new Date(at)
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const typeName = (t: QuestionType) => (t === 'read' ? 'よみ' : 'かき')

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
      <h1>きろく</h1>
      {failed ? (
        <p>きろくが よみこめませんでした</p>
      ) : records === null ? (
        <p>よみこみちゅう…</p>
      ) : records.length === 0 ? (
        <p>まだ きろくが ないよ</p>
      ) : (
        <ul className="records">
          {records.map((r) =>
            r.kind === 'boss' ? (
              <li key={r.id}>
                <span>{formatAt(r.at)}</span>
                <span>{`${r.grade}ねん ボス`}</span>
                <strong>{r.score}てん</strong>
              </li>
            ) : r.kind === 'stage' && r.stageId ? (
              <li key={r.id}>
                <span>{formatAt(r.at)}</span>
                <span>{`${r.grade}ねん ステージ${stageNumber(stages, r.stageId)} ${battleName(r.type)}`}</span>
                <strong>{r.score}てん</strong>
              </li>
            ) : (
              <li key={r.id}>
                <span>{formatAt(r.at)}</span>
                <span>{r.grade}ねん</span>
                <span>{typeName(r.type)}</span>
                <strong>{r.score}/{r.max}てん</strong>
              </li>
            ),
          )}
        </ul>
      )}
    </main>
  )
}
