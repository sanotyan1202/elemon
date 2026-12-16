import { isGuestOwner, type GuestClaim, type LocalOwner, type Store } from '../storage/db'
import type { Auth, AuthUser } from './auth'
import type { RemoteSummary, Sync } from './sync'

export type MigrateChoice = 'move' | 'discard'

export type LogoutResult =
  /** 送り終えて、端末を消してログアウトした */
  | 'done'
  /** 送る待ちが残っている（ネットにつながっていない）。何も消していない */
  | 'offline'
  /** ログインが切れていて送れない。何も消していない（もう一度ログインすれば送れる） */
  | 'auth'
  /** 送る待ちは空だが、サーバーが受けつけない行が残っている。discardDeadLetters で捨ててログアウトできる */
  | 'dead-letter'

/** ログインした人が、この端末でどう始めるか */
export type StartDecision =
  /** この端末の記録はこの人のもの。すぐ遊べる（サーバーとは後ろで合わせる） */
  | { kind: 'owner' }
  /**
   * ゲスト（ログインしないで あそんだ・ログインを 入れる まえの）記録が ある。
   * サーバーが 空なら その アカウントに むすびつけて 送る。サーバーに 記録が あれば 保護者に えらんで もらう
   */
  | { kind: 'link' }
  /** 端末が空。サーバーの記録で始める */
  | { kind: 'fresh' }
  /** 前の人（別のアカウント）の記録は送り終わっていたので、端末から消した。サーバーの記録で始める */
  | { kind: 'other-wiped'; previous: LocalOwner }
  /** 前の人の、まだ送れていない記録がある。勝手に消さず・移さず、止める（previous が null ならだれのものか分からない残り） */
  | { kind: 'other-owner'; previous: LocalOwner | null; pending: number }

export interface Account {
  /**
   * ログインした人について決める。別の人の記録は決して「うつす」の対象にしない。
   * 別の人の記録が送り終わっていれば、ここで端末から消す（1つの tx で確かめて消す）
   */
  decide(user: AuthUser): Promise<StartDecision>
  /**
   * この端末で初めてこの人として始める。discard なら端末の記録を消してから、サーバーの記録を読んで合わせる。
   * 読めたら持ち主を記録して送り、true。読めなければ false（もう一度ためせる）
   */
  adopt(user: AuthUser, choice: MigrateChoice): Promise<boolean>
  /** 前の人のまだ送れていない記録を捨てて、この人として始める（確認のあとで呼ぶ） */
  discardOtherAndAdopt(user: AuthUser): Promise<boolean>
  /** ゲストの 記録を むすびつける まえに、サーバーの 記録の 数を 読む（読めなければ null） */
  remoteSummary(): Promise<RemoteSummary | null>
  /** ログインしないで あそぶ（持ち主を ゲストに する。できなければ その わけ） */
  startGuest(): Promise<GuestClaim>
  /** 端末の 記録を すべて 消して（確認の あとで 呼ぶ）、ゲストとして はじめる */
  discardAndStartGuest(): Promise<GuestClaim>
  /** 送る待ちを送りきってから、端末を消してログアウト。送れなければ消さない */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** 端末は消さずにログアウトだけ（別の人がログインしなおすため） */
  signOutOnly(): Promise<void>
  /**
   * サーバーのアカウントと記録を消し、端末も消してログアウト。
   * サーバーで消せなければ投げる（端末はそのまま）。サーバーで消せたら、端末を消すのに失敗しても消したあつかい
   */
  deleteAccount(): Promise<void>
}

export function createAccount({ store, auth, sync }: { store: Store; auth: Auth; sync: Sync }): Account {
  const ownerOf = (user: AuthUser): LocalOwner => ({ id: user.id, email: user.email })

  const adopt = async (user: AuthUser, choice: MigrateChoice) => {
    const owner = await store.getOwner()
    // ゲストの 記録は この人に むすびつけて よい（保護者が ログインした）。ほかの 人の 記録には まぜない
    if (owner && !isGuestOwner(owner) && owner.id !== user.id) return false
    // 先に サーバーを 全部 読む。読めなければ 端末は 何も かえない（discard でも 消さない）
    const snap = await sync.fetchAll()
    if (!snap) return false
    // discard: 読めたと 分かってから 端末を 消す
    if (choice === 'discard') await store.wipeLocal()
    // 合わせる（持ち主がまだ無い・ゲストなので、ここでは送らない）→ 持ち主を記録 → 送る
    if (!(await sync.mergeSnapshot(snap))) return false
    await store.setOwner(ownerOf(user))
    await store.restoreOrphansFor(user.id)
    await sync.flush({ force: true })
    return true
  }

  return {
    async decide(user) {
      const owner = await store.getOwner()
      if (owner?.id === user.id) {
        // あずかりの 記録が この人の ものなら 送る待ちに もどす
        await store.restoreOrphansFor(user.id)
        return { kind: 'owner' }
      }
      if (isGuestOwner(owner)) return (await store.localPresence()).hasAny ? { kind: 'link' } : { kind: 'fresh' }
      if (!owner) {
        if (!(await store.localPresence()).hasAny) return { kind: 'fresh' }
        // むすびつけるのは ゲスト・ログインを入れる前に遊んだ記録だけ。一度ログインに使われた端末の持ち主のない記録は、
        // ログアウトのあとに古いタブが書いた残りなので、移さない（送れていなければ確認してから捨てる）
        if (!(await store.wasEverLoggedIn())) return { kind: 'link' }
        const r = await store.wipeLocal({ onlyIfOutboxEmpty: true })
        return r.wiped ? { kind: 'fresh' } : { kind: 'other-owner', previous: null, pending: r.outbox + r.deadLetters }
      }
      const r = await store.wipeLocal({ onlyIfOutboxEmpty: true })
      if (r.wiped) return { kind: 'other-wiped', previous: owner }
      return { kind: 'other-owner', previous: owner, pending: r.outbox + r.deadLetters }
    },
    adopt,
    async discardOtherAndAdopt(user) {
      await store.wipeLocal()
      return adopt(user, 'move')
    },
    remoteSummary: () => sync.remoteSummary(),
    startGuest: () => store.claimForGuest(),
    async discardAndStartGuest() {
      await store.wipeLocal()
      return store.claimForGuest()
    },
    async logout(opts = {}) {
      // 送る → 「送る待ちが空なら消す」を1つの tx で。まだ残っていれば（送っている間に積まれた分）もう1回
      let reason: string | undefined
      for (let attempt = 0; attempt < 2; attempt++) {
        reason = (await sync.flush({ force: true })).reason
        const r = await store.wipeLocal({ onlyIfOutboxEmpty: true, discardDeadLetters: opts.discardDeadLetters })
        if (r.wiped) {
          await auth.signOut()
          return 'done'
        }
        if (r.outbox === 0) return 'dead-letter'
      }
      return reason === 'auth' ? 'auth' : 'offline'
    },
    signOutOnly: () => auth.signOut(),
    async deleteAccount() {
      await auth.deleteAccount()
      // ここからはサーバーでは消えている。端末を消すのに失敗しても、もう1回ためしてからログアウトする
      try {
        await store.wipeLocal()
      } catch (e) {
        console.warn('wipe after account deletion failed; retrying', e)
        await store.wipeLocal().catch((e2) => console.warn('wipe failed again', e2))
      } finally {
        await auth.signOut().catch((e) => console.warn('signOut failed', e))
      }
    },
  }
}

/** メールの一部をかくす（ab***@gmail.com） */
export function maskEmail(email: string | null): string {
  if (!email) return 'まえの ひと'
  const at = email.indexOf('@')
  if (at < 0) return email.slice(0, 2) + '***'
  return email.slice(0, Math.min(2, at)) + '***' + email.slice(at)
}
