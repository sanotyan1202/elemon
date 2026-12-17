import { useEffect, useRef } from 'react'
import type { JudgeResult } from '../core/handwriting/judge'
import type { KanjiStrokes, Point } from '../core/strokes'
import { useKanjiText } from './KanjiText'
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
  const t = useKanjiText()
  // 書き順・線の向きの ✕ は 手本に 書き順の 番号を つけて 見せる
  const orderWrong = result.reason === 'order' || result.reason === 'direction'
  useEffect(() => {
    ref.current?.scrollIntoView?.({ block: 'nearest' })
  }, [])

  return (
    <div className="feedback" role="status" ref={ref}>
      {result.ok ? <p className="ok">{t(okText)}</p> : <p className="ng">{t(ngText)}</p>}
      {result.reason === 'stroke-count' && <p>{t(`{画数|かくすう}が ちがうよ（{手本|てほん}は ${model.pts.length}{画|かく}）`)}</p>}
      {result.reason === 'too-small' && <p>{t('もっと {大|おお}きく {書|か}こう')}</p>}
      {orderWrong && <p className="order-note">{t('{書き順|かきじゅん}が ちがうよ')}</p>}
      {result.reason === 'direction' && <p>{t('{赤|あか}い {線|せん}の {向|む}きが {逆|ぎゃく}だよ')}</p>}
      {result.reason === 'shape' && result.badStrokes.length > 0 && <p>{t('{赤|あか}い {線|せん}が ずれているよ')}</p>}
      {answer && (
        <>
          <p>{t('{正解|せいかい}は')}</p>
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
