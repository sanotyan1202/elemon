import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { TestRecord } from '../../storage/db'
import { useApp } from '../AppContext'

const pad = (n: number) => String(n).padStart(2, '0')

/** M/D HH:mm（端末のローカル時刻） */
export function formatAt(at: number): string {
  const d = new Date(at)
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function Records() {
  const { store } = useApp()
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
          {records.map((r) => (
            <li key={r.id}>
              <span>{formatAt(r.at)}</span>
              <span>{r.grade}ねん</span>
              <span>{r.type === 'read' ? 'よみ' : 'かき'}</span>
              <strong>{r.score}/{r.max}てん</strong>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
