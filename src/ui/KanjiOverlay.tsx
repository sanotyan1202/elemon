import type { KanjiStrokes, Point } from '../core/strokes'
import { fitToTemplate } from '../core/handwriting/geometry'

export interface KanjiOverlayProps {
  strokes: KanjiStrokes
  drawn?: Point[][]
  badStrokes?: number[]
}

const SIZE = 109

export function KanjiOverlay({ strokes, drawn, badStrokes = [] }: KanjiOverlayProps): React.JSX.Element {
  const bad = new Set(badStrokes)
  const fitted = drawn ? fitToTemplate(drawn, strokes.pts) : []
  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label="てほんと かさねた ず"
      style={{
        width: 'min(100%, 240px)',
        aspectRatio: '1 / 1',
        background: '#fff',
        border: '2px solid #888',
        borderRadius: 8,
      }}
    >
      {strokes.d.map((d, i) => (
        <path
          key={i}
          d={d}
          className={bad.has(i) ? 'bad' : undefined}
          fill="none"
          stroke={bad.has(i) ? '#dc2626' : '#94a3b8'}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      {fitted.map((s, i) =>
        s.length === 1 ? (
          <circle key={i} cx={s[0][0] * SIZE} cy={s[0][1] * SIZE} r={2} fill="#2563eb" fillOpacity={0.6} />
        ) : (
        <polyline
          key={i}
          points={s.map((p) => `${p[0] * SIZE},${p[1] * SIZE}`).join(' ')}
          fill="none"
          stroke="#2563eb"
          strokeOpacity={0.6}
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        ),
      )}
    </svg>
  )
}
