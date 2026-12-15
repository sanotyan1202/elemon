import { Link } from 'react-router-dom'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import InstallGuide from '../InstallGuide'
import { MonsterImage } from '../MonsterImage'
import { useCompanion } from '../useCompanion'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

export default function Home() {
  const { store } = useApp()
  const companion = useCompanion()
  useBgm('home')

  return (
    <main className="screen">
      <InstallGuide />
      <Link className="settings-link" to="/settings">せってい</Link>
      <h1>エレモン</h1>
      {!store.available && <p className="notice">この ブラウザでは きろくが のこせません</p>}
      {companion && (
        <section className="home-monster">
          <div className="monster-band">
            <MonsterImage art={companion.entry} facing={companionFacing(companion.creature, companion.entry)} className="monster-hero" />
          </div>
          <p className="monster-name">{companion.entry.name}</p>
          <ExpBar exp={companion.exp} />
        </section>
      )}
      <nav className="menu">
        <Link className="btn primary stage-main" to="/stages">ステージ</Link>
        <Link className="btn" to="/zukan">ずかん</Link>
        <Link className="btn" to="/monster">モンスター</Link>
        <Link className="btn" to="/records">きろく</Link>
      </nav>
      <p className="credits-link"><Link to="/credits">しゅってん</Link></p>
    </main>
  )
}
