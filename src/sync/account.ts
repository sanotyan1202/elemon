import { newUid, type LocalOwner, type Store } from '../storage/db'
import type { Auth, AuthUser } from './auth'
import type { PlayerInfo, Remote, Sync } from './sync'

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

export type SwitchResult =
  /** 前の プレイヤーの 記録を 送り終えて 消し、新しい プレイヤーの 記録を 読んだ */
  | 'done'
  /** 前の プレイヤーの 記録は 消したが、新しい プレイヤーの 記録を 読めなかった（もう一度 adopt でためせる） */
  | 'pull-failed'
  | Exclude<LogoutResult, 'done'>

/** ニックネームの 長さ（文字）の 上限 */
export const PLAYER_NAME_MAX = 8

/** なまえを ととのえる（前後の 空白を とり、8文字まで）。空なら null */
export function cleanPlayerName(raw: string): string | null {
  const name = [...raw.trim().replace(/\s+/g, ' ')].slice(0, PLAYER_NAME_MAX).join('')
  return name ? name : null
}

/** なまえの 出しかた（なまえの ない 古い プレイヤーは「プレイヤー」） */
export const playerLabel = (p: { name: string | null } | null | undefined): string => p?.name || 'プレイヤー'

/** ログインした人が、この端末でどう始めるか */
export type StartDecision =
  /** この端末の記録はこの人のもの。すぐ遊べる（サーバーとは後ろで合わせる） */
  | { kind: 'owner' }
  /** ログイン前の記録がある。「この きろくを このアカウントに うつす？」を聞く */
  | { kind: 'ask' }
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
   * この端末で初めてこの人（の この プレイヤー）として始める。discard なら端末の記録を消してから、
   * サーバーの記録を読んで合わせる。読めたら持ち主を記録して送り、true。読めなければ false（もう一度ためせる）
   */
  adopt(user: AuthUser, playerId: string, choice: MigrateChoice): Promise<boolean>
  /** 前の人のまだ送れていない記録を捨てる（確認のあとで呼ぶ）。このあと プレイヤーを えらんで adopt する */
  discardOther(): Promise<void>
  /** 送る待ちを送りきってから、端末を消してログアウト。送れなければ消さない */
  logout(opts?: { discardDeadLetters?: boolean }): Promise<LogoutResult>
  /** このアカウントの プレイヤー（つくった 順）。読めなければ 投げる */
  listPlayers(user: AuthUser): Promise<PlayerInfo[]>
  /** プレイヤーを つくる（サーバーに。ネットが いる） */
  createPlayer(user: AuthUser, name: string): Promise<PlayerInfo>
  /**
   * プレイヤーを 切りかえる。ログアウトと 同じく 送り終えてから 端末を 消し、新しい プレイヤーの 記録を 読む。
   * 送れなければ 何も 消さない
   */
  switchPlayer(user: AuthUser, playerId: string, opts?: { discardDeadLetters?: boolean }): Promise<SwitchResult>
  /** ほかの プレイヤーを 消す（サーバーの 記録ごと）。いま あそんでいる プレイヤーは 消さない（投げる） */
  deletePlayer(user: AuthUser, playerId: string): Promise<void>
  /** 端末は消さずにログアウトだけ（別の人がログインしなおすため） */
  signOutOnly(): Promise<void>
  /**
   * サーバーのアカウントと記録を消し、端末も消してログアウト。
   * サーバーで消せなければ投げる（端末はそのまま）。サーバーで消せたら、端末を消すのに失敗しても消したあつかい
   */
  deleteAccount(): Promise<void>
}

export function createAccount({ store, auth, sync, remote }: { store: Store; auth: Auth; sync: Sync; remote: Remote }): Account {
  const ownerOf = (user: AuthUser, playerId: string): LocalOwner => ({ id: user.id, email: user.email, playerId })

  const adopt = async (user: AuthUser, playerId: string, choice: MigrateChoice) => {
    if (choice === 'discard') await store.wipeLocal()
    const owner = await store.getOwner()
    if (owner && (owner.id !== user.id || owner.playerId !== playerId)) return false
    // 読んで合わせる（持ち主がまだ無いので、ここでは送らない）→ 持ち主を記録 → 送る
    if (!(await sync.pullAndMerge(playerId))) return false
    await store.setOwner(ownerOf(user, playerId))
    await sync.flush({ force: true })
    return true
  }

  /** 送る → 「送る待ちが空なら消す」を1つの tx で。まだ残っていれば（送っている間に積まれた分）もう1回 */
  const sendAndWipe = async (opts: { discardDeadLetters?: boolean }): Promise<LogoutResult> => {
    let reason: string | undefined
    for (let attempt = 0; attempt < 2; attempt++) {
      reason = (await sync.flush({ force: true })).reason
      if (reason === 'deleted') {
        // その プレイヤーは サーバーで 消されている。送れない 記録は もう 行き先が ないので 消してよい
        await store.wipeLocal()
        return 'done'
      }
      const r = await store.wipeLocal({ onlyIfOutboxEmpty: true, discardDeadLetters: opts.discardDeadLetters })
      if (r.wiped) return 'done'
      if (r.outbox === 0) return 'dead-letter'
    }
    return reason === 'auth' ? 'auth' : 'offline'
  }

  return {
    async decide(user) {
      const owner = await store.getOwner()
      if (owner?.id === user.id) return { kind: 'owner' }
      if (!owner) {
        if (!(await store.localPresence()).hasAny) return { kind: 'fresh' }
        // 「うつす？」はログインを入れる前に遊んだ記録だけ。一度ログインに使われた端末の持ち主のない記録は、
        // ログアウトのあとに古いタブが書いた残りなので、移さない（送れていなければ確認してから捨てる）
        if (!(await store.wasEverLoggedIn())) return { kind: 'ask' }
        const r = await store.wipeLocal({ onlyIfOutboxEmpty: true })
        return r.wiped ? { kind: 'fresh' } : { kind: 'other-owner', previous: null, pending: r.outbox + r.deadLetters }
      }
      const r = await store.wipeLocal({ onlyIfOutboxEmpty: true })
      if (r.wiped) return { kind: 'other-wiped', previous: owner }
      return { kind: 'other-owner', previous: owner, pending: r.outbox + r.deadLetters }
    },
    adopt,
    async discardOther() {
      await store.wipeLocal()
    },
    async logout(opts = {}) {
      const r = await sendAndWipe(opts)
      if (r === 'done') await auth.signOut()
      return r
    },
    listPlayers: (user) => remote.listPlayers({ expectedUserId: user.id }),
    async createPlayer(user, raw) {
      const name = cleanPlayerName(raw)
      if (!name) throw new Error('empty player name')
      const p = { id: newUid(), name, nameAt: Date.now() }
      await remote.savePlayer(p, { expectedUserId: user.id })
      return { id: p.id, name, createdAt: p.nameAt }
    },
    async switchPlayer(user, playerId, opts = {}) {
      const owner = await store.getOwner()
      if (owner && owner.id === user.id && owner.playerId === playerId) return 'done'
      const r = await sendAndWipe(opts)
      if (r !== 'done') return r
      return (await adopt(user, playerId, 'move')) ? 'done' : 'pull-failed'
    },
    async deletePlayer(user, playerId) {
      const owner = await store.getOwner()
      if (owner?.playerId === playerId) throw new Error('cannot delete the player in use')
      await remote.deletePlayer(playerId, { expectedUserId: user.id })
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
