import { Link } from 'react-router-dom'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import InstallButton from '../InstallButton'
import { MonsterImage } from '../MonsterImage'
import { useCompanion } from '../useCompanion'
import { useKanjiText } from '../KanjiText'
import { useBgm } from '../useSound'
import { companionFacing } from './CompanionSelect'

/** はぐるま（せってい） */
function Gear() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <g fill="currentColor">
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <rect key={a} x="9.6" y="0.8" width="4.8" height="6" rx="1.4" transform={`rotate(${a} 12 12)`} />
        ))}
        <circle cx="12" cy="12" r="7.6" />
      </g>
      <circle cx="12" cy="12" r="3.2" fill="#fff6e3" />
    </svg>
  )
}

/** タイトル画面ふうの ホーム */
export default function Home() {
  const { store, art } = useApp()
  const companion = useCompanion()
  const t = useKanjiText()
  useBgm('home')

  return (
    <main className="home">
      {art.titleBg && <img className="title-bg" src={art.titleBg} alt="" decoding="async" draggable={false} />}
      <div className="title-veil" aria-hidden="true" />
      <div className="screen home__inner">
        <Link className="home__gear" to="/settings" aria-label="せってい">
          <Gear />
        </Link>
        <h1 className="logo"><span className="logo__line">エレメンタリー</span><span className="logo__line">モンスターズ</span></h1>
        {!store.available && <p className="notice">{t('この ブラウザでは {記録|きろく}が {残|のこ}せません')}</p>}
        {/* 読み込みの前から 場所を とっておく（あとから ずれない） */}
        <section className="home-monster">
          <div className="home__hero">
            <span className="home__glow" aria-hidden="true" />
            {companion && (
              <MonsterImage art={companion.entry} facing={companionFacing(companion.creature, companion.entry)} className="monster-hero" />
            )}
          </div>
          <div className="panel home__status">
            {companion && <ExpBar name={companion.entry.name} exp={companion.exp} />}
          </div>
        </section>
        <nav className="menu">
          <Link className="btn primary stage-main" to="/stages">ステージ</Link>
          <div className="home__sub">
            <Link className="btn" to="/zukan">ずかん</Link>
            <Link className="btn" to="/monster">モンスター</Link>
            <Link className="btn" to="/records">{t('{記録|きろく}')}</Link>
          </div>
        </nav>
        <p className="credits-link">
          <InstallButton className="install-link" />
          <Link to="/credits">{t('{出典|しゅってん}')}</Link>
        </p>
      </div>
    </main>
  )
}
