import type { Store } from '../storage/db'
import type { Auth, AuthUser } from './auth'
import type { Sync } from './sync'

export type MigrateChoice = 'move' | 'discard'

export type LogoutResult =
  /** 送り終えて、端末を消してログアウトした */
  | 'done'
  /** 送る待ちが残っている（ネットにつながっていない）。何も消していない */
  | 'offline'
  /** 送る待ちは空だが、サーバーが受けつけない行が残っている。discardDeadLetters で捨ててログアウトできる */
  | 'dead-letter'

export interface Account {
  /** この端末の記録の持ち主がこの人か（そうならすぐ遊べる。サーバーとは後ろで合わせる） */
  isOwner(user: AuthUser): Promise<boolean>
  /** 持ち主でないのに端末に記録がある → 「この きろくを このアカウントに うつす？」を聞く */
  needsMigrationQuestion(user: AuthUser): Promise<boolean>
  /**
   * この端末で初めてこの人として始める。discard なら端末の記録を消してから、サーバーの記録を読んで合わせる。
   * 読めたら持ち主を記録して true。読めなければ false（もう一度ためせる）
   */
  adopt(user: AuthUser, choice: MigrateChoice): Promise<boolean>
  /** 送る待ちを送りきってから、端末を消してログアウト。送れなければ消さない */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** サーバーのアカウントと記録を消し、端末も消してログアウト。サーバーで消せなければ投げる（端末はそのまま） */
  deleteAccount(): Promise<void>
}

export function createAccount({ store, auth, sync }: { store: Store; auth: Auth; sync: Sync }): Account {
  const isOwner = async (user: AuthUser) => (await store.getOwner()) === user.id
  return {
    isOwner,
    async needsMigrationQuestion(user) {
      if (await isOwner(user)) return false
      return (await store.localPresence()).hasAny
    },
    async adopt(user, choice) {
      if (choice === 'discard') await store.wipeLocal()
      if (!(await sync.pullAndMerge())) return false
      await store.setOwner(user.id)
      return true
    },
    async logout(opts = {}) {
      // 送る → 「送る待ちが空なら消す」を1つの tx で。まだ残っていれば（送っている間に積まれた分）もう1回
      for (let attempt = 0; attempt < 2; attempt++) {
        await sync.flush({ force: true })
        const r = await store.wipeLocal({ onlyIfOutboxEmpty: true, discardDeadLetters: opts.discardDeadLetters })
        if (r.wiped) {
          await auth.signOut()
          return 'done'
        }
        if (r.outbox === 0) return 'dead-letter'
      }
      return 'offline'
    },
    async deleteAccount() {
      await auth.deleteAccount()
      await store.wipeLocal()
      await auth.signOut()
    },
  }
}
