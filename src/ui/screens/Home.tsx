import { Link } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { formOf } from '../../core/growth'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import InstallGuide from '../InstallGuide'
import { MonsterImage } from '../MonsterImage'
import { useCreatures } from '../useCreatures'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

export default function Home() {
  const { store, art } = useApp()
  const { profile } = useMonster()
  const data = useCreatures()
  useBgm('home')

  // いま連れている子。決めていない・対応表にいない・読めないときは最初の1匹
  const rec = data?.records.find((r) => r.id === data.companionId)
  const picked = rec ? creature(art, rec.id) : null
  const c = picked ?? (profile ? creature(art, profile.species) : null)
  const exp = picked && rec ? rec.exp : (profile?.exp ?? 0)
  const entry = c ? formArt(c, formOf(c.forms.length, exp)) : null

  return (
    <main className="screen">
      <InstallGuide />
      <Link className="settings-link" to="/settings">せってい</Link>
      <h1>エレモン</h1>
      {!store.available && <p className="notice">この ブラウザでは きろくが のこせません</p>}
      {c && entry && data && (
        <section className="home-monster">
          <div className="monster-band">
            <MonsterImage art={entry} facing={companionFacing(c, entry)} className="monster-hero" />
          </div>
          <p className="monster-name">{entry.name}</p>
          <ExpBar exp={exp} formCount={c.forms.length} />
        </section>
      )}
      <nav className="menu">
        <Link className="btn primary stage-main" to="/stages">ステージ</Link>
        <Link className="btn" to="/practice">じゆうれんしゅう</Link>
        <Link className="btn" to="/test">がくねんテスト</Link>
        <Link className="btn" to="/zukan">ずかん</Link>
        <Link className="btn" to="/monster">モンスター</Link>
        <Link className="btn" to="/records">きろく</Link>
      </nav>
      <p className="credits-link"><Link to="/credits">しゅってん</Link></p>
    </main>
  )
}
