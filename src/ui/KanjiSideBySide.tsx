import type { KanjiStrokes, Point } from '../core/strokes'

export interface KanjiSideBySideProps {
  model: KanjiStrokes
  /** 書いた線（パッド内の 0..1） */
  drawn: Point[][]
  /** 手本の画の番号のうち、ずれていたもの */
  badStrokes: number[]
  /** matches[手本の画] = 書いた画（画数ちがいのときは空） */
  matches: number[]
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
export function KanjiSideBySide({ model, drawn, badStrokes, matches }: KanjiSideBySideProps): React.JSX.Element {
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
        </svg>
        <figcaption>おてほん</figcaption>
      </figure>
    </div>
  )
}
