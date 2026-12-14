import type { DisplayPart } from '../core/sentence'
import './SentenceView.css'

export function SentenceView({ parts }: { parts: DisplayPart[] }) {
  return (
    <p className="sentence">
      {parts.map((p, i) =>
        p.kind === 'plain' ? (
          <span key={i}>{p.text}</span>
        ) : (
          <span key={i} className={`sentence-${p.kind}`}>
            {p.text}
          </span>
        ),
      )}
    </p>
  )
}
