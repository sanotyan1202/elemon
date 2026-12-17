import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { clearedBossGrades, kanjify, learnedKanji, NO_KANJI } from '../core/kanjiText'
import { useApp } from './AppContext'

interface LearnedKanjiValue {
  /** ならった 漢字（ボスを たおした ワールドの 漢字） */
  learned: ReadonlySet<string>
  /** store の きろくから 計算しなおす（ボスを たおした あと・プレイヤーが かわった あと） */
  refresh: () => void
}

const LearnedKanjiContext = createContext<LearnedKanjiValue>({ learned: NO_KANJI, refresh: () => {} })

/**
 * ならった 漢字の 集合を 1回 計算して 画面ぜんぶで 使い回す。
 * store の ステージの きろく（ボスの クリア）から 計算し、画面が かわった ときと refresh() で 計算しなおす。
 * HashRouter の 中に おく。
 */
export function LearnedKanjiProvider({ children }: { children: ReactNode }) {
  const { store, stages, gradeMap } = useApp()
  const { pathname } = useLocation()
  const [state, setState] = useState<{ key: string; learned: ReadonlySet<string> }>({ key: '', learned: NO_KANJI })
  const [tick, setTick] = useState(0)
  const refresh = useCallback(() => setTick((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    store.allStageProgress().then(
      (list) => {
        if (cancelled) return
        const grades = clearedBossGrades(stages, list)
        const key = grades.join(',')
        // おなじ 学年なら おなじ 集合のまま（画面を かきなおさない）
        setState((prev) => (prev.key === key ? prev : { key, learned: learnedKanji(gradeMap, grades) }))
      },
      (e) => console.warn('failed to load learned kanji', e),
    )
    return () => {
      cancelled = true
    }
  }, [store, stages, gradeMap, pathname, tick])

  const { learned } = state
  const value = useMemo(() => ({ learned, refresh }), [learned, refresh])
  return <LearnedKanjiContext.Provider value={value}>{children}</LearnedKanjiContext.Provider>
}

/** ならった 漢字（provider が なければ なし） */
export const useLearnedKanji = (): LearnedKanjiValue => useContext(LearnedKanjiContext)

/** 印つきの 文 `{漢字|よみ}` を、ならった 漢字で 出す 関数 */
export function useKanjiText(): (text: string) => string {
  const { learned } = useLearnedKanji()
  return useCallback((text: string) => kanjify(text, learned), [learned])
}
