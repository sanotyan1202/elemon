import { screen } from '@testing-library/react'
import type userEvent from '@testing-library/user-event'

type User = ReturnType<typeof userEvent.setup>

/** 保護者の 確かめの 問題を 読んで 答える（correct=false なら まちがえる） */
export async function answerGate(user: User, correct = true) {
  const q = await screen.findByText(/× \d+ = ？/)
  const a = Number(q.getAttribute('data-a'))
  const b = Number(q.getAttribute('data-b'))
  await user.type(screen.getByRole('textbox', { name: 'こたえ' }), String(correct ? a * b : a * b + 1))
  await user.click(screen.getByRole('button', { name: 'OK' }))
}

/** せってい → 「ほごしゃの かたへ」→ 確かめを とおる */
export async function openParentArea(user: User) {
  await user.click(await screen.findByRole('button', { name: 'ほごしゃの かたへ（データの ほぞん・ひきつぎ）' }))
  await answerGate(user)
  await screen.findByRole('heading', { name: 'ほごしゃの かたへ' })
}
