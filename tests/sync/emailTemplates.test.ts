import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe.each(['confirm-signup', 'magic-link'])('supabase/email-templates/%s.html', (name) => {
  const html = readFileSync(`supabase/email-templates/${name}.html`, 'utf8')
  it('sends the 6-digit code, not a link', () => {
    expect(html).toContain('{{ .Token }}')
    expect(html).not.toContain('ConfirmationURL')
  })
  it('explains the data to the parent and links the privacy policy', () => {
    for (const s of ['保護者の方へ', 'ニックネーム', '遊びの記録', '東京', '消しかた', '同意'])
      expect(html).toContain(s)
    expect(html).toContain('https://sanotyan1202.github.io/elemon/#/privacy')
  })
  it('contains no secret', () => {
    expect(html).not.toMatch(/service_role|sb_secret_|password|パスワード/i)
  })
})
