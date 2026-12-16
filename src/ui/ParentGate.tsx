import { useCallback, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import type { Rng } from '../core/random'

/** 保護者の 確かめの 問題（2けた × 2けた の かけ算。例 37 × 24） */
export interface GateQuestion {
  a: number
  b: number
}

/** 10の 倍数を さけて 3 ずらす */
const notRound = (n: number) => (n % 10 === 0 ? n + 3 : n)

/** ひらく たびに 新しい 問題を 作る（10の 倍数は さける） */
export function makeGateQuestion(rng: Rng = Math.random): GateQuestion {
  const a = notRound(13 + Math.floor(rng() * 86)) // 13〜98
  const b = notRound(12 + Math.floor(rng() * 37)) // 12〜48
  return { a, b }
}

/** 入力が 答えと 同じか（全角の 数字・前後の 空白も うけつける） */
export function checkGateAnswer(q: GateQuestion, input: string): boolean {
  const s = input.trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  return /^\d{1,4}$/.test(s) && Number(s) === q.a * q.b
}

/**
 * 保護者の 確かめ（ペアレンタルゲート）。大人むけの かんたんな 計算を 数字で 入れる。
 * あって いれば onPass、まちがえたら・やめたら onClose（もう一度 ひらくと 新しい 問題）
 */
export function ParentGate({ onPass, onClose, rng }: { onPass: () => void; onClose: () => void; rng?: Rng }) {
  const [q] = useState(() => makeGateQuestion(rng))
  const [value, setValue] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (checkGateAnswer(q, value)) onPass()
    else onClose()
  }

  return (
    <div className="confirm" onClick={onClose}>
      <form
        className="confirm-box parent-gate"
        role="dialog"
        aria-modal="true"
        aria-label="ほごしゃの かくにん"
        onClick={(e: MouseEvent) => e.stopPropagation()}
        onSubmit={submit}
      >
        <p className="parent-gate__title">ほごしゃの かたへ</p>
        <p>つぎの けいさんの こたえを すうじで いれてください</p>
        <p className="parent-gate__q" data-a={q.a} data-b={q.b}>
          {q.a} × {q.b} = ？
        </p>
        <input
          className="parent-gate__input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label="こたえ"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="confirm-actions">
          <button type="submit" className="btn primary">
            OK
          </button>
          <button type="button" className="btn" onClick={onClose}>
            やめる
          </button>
        </div>
      </form>
    </div>
  )
}

/** 「保護者の 確かめを とおったら する」。element を 画面に おく */
export function useParentGate(rng?: Rng): { ask(action: () => void): void; element: ReactNode } {
  const [pending, setPending] = useState<{ action: () => void } | null>(null)
  const ask = useCallback((action: () => void) => setPending({ action }), [])
  const element = pending ? (
    <ParentGate
      rng={rng}
      onPass={() => {
        setPending(null)
        pending.action()
      }}
      onClose={() => setPending(null)}
    />
  ) : null
  return { ask, element }
}

function openExternal(href: string) {
  if (href.startsWith('mailto:')) window.location.href = href
  else window.open(href, '_blank', 'noopener,noreferrer')
}

/** アプリの そとへの リンク。子どもが おしても、保護者の 確かめを とおらないと ひらかない */
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  const gate = useParentGate()
  return (
    <>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          e.preventDefault()
          gate.ask(() => openExternal(href))
        }}
      >
        {children}
      </a>
      {gate.element}
    </>
  )
}
