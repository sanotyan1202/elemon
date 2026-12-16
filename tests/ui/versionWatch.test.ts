import { expect, it, vi } from 'vitest'
import { startVersionWatch } from '../../src/ui/VersionWatch'

/** 同じ 名前の チャンネルを つないだ にせもの */
function bus() {
  const members = new Set<{ cb?: (e: MessageEvent) => void }>()
  return () => {
    const me: { cb?: (e: MessageEvent) => void } = {}
    members.add(me)
    return {
      postMessage(msg: unknown) {
        for (const m of members) if (m !== me) m.cb?.({ data: msg } as MessageEvent)
      },
      addEventListener(_t: 'message', cb: (e: MessageEvent) => void) {
        me.cb = cb
      },
      removeEventListener() {
        me.cb = undefined
      },
      close() {
        members.delete(me)
      },
    }
  }
}

it('an older tab is told to reload when a newer version opens; not the other way round', () => {
  const open = bus()
  const oldNewer = vi.fn()
  const stopOld = startVersionWatch(oldNewer, open, 2)
  const newNewer = vi.fn()
  const stopNew = startVersionWatch(newNewer, open, 3)
  expect(oldNewer).toHaveBeenCalledTimes(1)
  expect(newNewer).not.toHaveBeenCalled()
  stopOld()
  stopNew()
})

it('does nothing without BroadcastChannel', () => {
  expect(() => startVersionWatch(() => {}, () => null)()).not.toThrow()
})
