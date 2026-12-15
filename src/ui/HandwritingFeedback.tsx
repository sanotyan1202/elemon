import { useEffect, useRef } from 'react'
import type { JudgeResult } from '../core/handwriting/judge'
import type { KanjiStrokes, Point } from '../core/strokes'
import { KanjiSideBySide } from './KanjiSideBySide'

export interface HandwritingFeedbackProps {
  result: JudgeResult
  okText: string
  ngText: string
  model: KanjiStrokes
  drawn: Point[][]
  /** 「せいかいは ○」を出すときの正解の字 */
  answer?: string
  children: React.ReactNode
}

/** こたえあわせの結果。ペンのパッドの代わりに同じ場所へ出す。 */
export function HandwritingFeedback({ result, okText, ngText, model, drawn, answer, children }: HandwritingFeedbackProps) {
  const ref = useRef<HTMLDivElement>(null)
  // 書き順・線の向きの ✕ は 手本に 書き順の 番号を つけて 見せる
  const orderWrong = result.reason === 'order' || result.reason === 'direction'
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])

  return (
    <div className="feedback" role="status" ref={ref}>
      {result.ok ? <p className="ok">{okText}</p> : <p className="ng">{ngText}</p>}
      {result.reason === 'stroke-count' && <p>かくすうが ちがうよ（てほんは {model.pts.length}かく）</p>}
      {result.reason === 'too-small' && <p>もっと おおきく かこう</p>}
      {orderWrong && <p className="order-note">かきじゅんが ちがうよ</p>}
      {result.reason === 'direction' && <p>あかい せんの むきが ぎゃくだよ</p>}
      {result.reason === 'shape' && result.badStrokes.length > 0 && <p>あかい せんが ずれているよ</p>}
      {answer && (
        <>
          <p>せいかいは</p>
          <p className="kanji-answer">{answer}</p>
        </>
      )}
      <KanjiSideBySide
        model={model}
        drawn={drawn}
        badStrokes={result.badStrokes}
        matches={result.matches}
        numbered={orderWrong}
      />
      {children}
    </div>
  )
}
