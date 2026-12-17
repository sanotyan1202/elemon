import { Fragment } from 'react'
import { useKanjiText } from './KanjiText'

/**
 * スペースで くぎった ことばを それぞれ 折れない かたまりに する（「ワールド1（10きゅう）」「8もん」など）。
 * 改行は スペースの ところだけ。text は 印つき（`{漢字|よみ}`）でも よい
 */
export function Phrases({ text }: { text: string }) {
  const t = useKanjiText()
  const words = t(text).split(' ').filter((w) => w !== '')
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className="nowrap">{w}</span>
        </Fragment>
      ))}
    </>
  )
}
