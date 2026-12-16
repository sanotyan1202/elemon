import { Fragment } from 'react'

/**
 * スペースで くぎった ことばを それぞれ 折れない かたまりに する（「ワールド1（1ねんせい）」「8もん」など）。
 * 改行は スペースの ところだけ。
 */
export function Phrases({ text }: { text: string }) {
  const words = text.split(' ').filter((w) => w !== '')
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
