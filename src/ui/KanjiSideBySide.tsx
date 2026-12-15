import type { KanjiStrokes, Point } from '../core/strokes'

export interface KanjiSideBySideProps {
  model: KanjiStrokes
  /** 書いた線（パッド内の 0..1） */
  drawn: Point[][]
  /** 手本の画の番号のうち、ずれていたもの */
  badStrokes: number[]
  /** matches[手本の画] = 書いた画（画数ちがいのときは空） */
  matches: number[]
  /** 書き順の 番号を つける（手本は 正しい 書き順、書いた字は 書いた順） */
  numbered?: boolean
}

/** 画の はじめの 少し そとに 番号（白い まるの 上） */
function StrokeNumber({ at, n, bad }: { at: readonly [number, number]; n: number; bad?: boolean }) {
  const x = Math.min(SIZE - 6, Math.max(6, at[0] * SIZE - 5))
  const y = Math.min(SIZE - 6, Math.max(6, at[1] * SIZE - 5))
  return (
    <g className="stroke-num" aria-hidden="true">
      <circle cx={x} cy={y} r={5.5} fill="#fff" stroke={bad ? BAD : '#64748b'} strokeWidth={1} />
      <text x={x} y={y} dy="0.35em" textAnchor="middle" fontSize={8} fontWeight="bold" fill={bad ? BAD : '#0f172a'}>
        {n}
      </text>
    </g>
  )
}

const SIZE = 109
const BAD = '#dc2626'

const boxStyle: React.CSSProperties = {
  width: '100%',
  aspectRatio: '1 / 1',
  background: '#fff',
  border: '2px solid #888',
  borderRadius: 8,
}

/** 左に書いた字、右にお手本。ずれた画は左右とも赤。 */
export function KanjiSideBySide({ model, drawn, badStrokes, matches, numbered = false }: KanjiSideBySideProps): React.JSX.Element {
  const badModel = new Set(badStrokes)
  const badDrawn = new Set<number>()
  for (const t of badStrokes) {
    const d = matches[t]
    if (d !== undefined) badDrawn.add(d)
  }
  return (
    <div className="side-by-side">
      <figure>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="かいた じ" style={boxStyle}>
          {drawn.map((s, i) => {
            const bad = badDrawn.has(i)
            const color = bad ? BAD : '#2563eb'
            return s.length === 1 ? (
              <circle
                key={i}
                className={bad ? 'bad' : undefined}
                cx={s[0][0] * SIZE}
                cy={s[0][1] * SIZE}
                r={2}
                fill={color}
              />
            ) : (
              <polyline
                key={i}
                className={bad ? 'bad' : undefined}
                points={s.map((p) => `${p[0] * SIZE},${p[1] * SIZE}`).join(' ')}
                fill="none"
                stroke={color}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )
          })}
          {numbered &&
            drawn.map((s, i) => (s.length > 0 ? <StrokeNumber key={`n${i}`} at={s[0]} n={i + 1} bad={badDrawn.has(i)} /> : null))}
        </svg>
        <figcaption>かいた じ</figcaption>
      </figure>
      <figure>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label="おてほん" style={boxStyle}>
          {model.d.map((d, i) => (
            <path
              key={i}
              d={d}
              className={badModel.has(i) ? 'bad' : undefined}
              fill="none"
              stroke={badModel.has(i) ? BAD : '#475569'}
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {numbered && model.pts.map((s, i) => <StrokeNumber key={`n${i}`} at={s[0]} n={i + 1} bad={badModel.has(i)} />)}
        </svg>
        <figcaption>{numbered ? 'おてほん（かきじゅん）' : 'おてほん'}</figcaption>
      </figure>
    </div>
  )
}
