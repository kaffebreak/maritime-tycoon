import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FLAVOR, GLOBAL_UPGRADES, NEWS, PHASE_LABEL, SHIPS, SHIP_UPGRADE_TIERS,
} from './data';
import * as G from './game';
import { duration, yen } from './format';
import { ShipArt } from './ShipArt';
import { Berth } from './Berth';

type Tab = 'ships' | 'upgrades' | 'market' | 'company';
type BuyAmount = 1 | 10 | 'max';

interface Floater { id: number; x: number; y: number; text: string; big?: boolean }
interface Bubble { id: number; x: number; y: number; kind: 'rush' | 'canal'; until: number }
interface AdRequest { label: string; onDone: () => void }

const TICK_MS = 100;

function initialState(): { state: G.GameState; offline: number } {
  const loaded = G.load();
  if (!loaded) return { state: G.newGame(), offline: 0 };
  const away = (Date.now() - loaded.lastSaved) / 1000;
  return { state: loaded, offline: G.offlineEarnings(loaded, away) };
}

export default function App() {
  const init = useMemo(initialState, []);
  const stateRef = useRef<G.GameState>(init.state);
  const [, setFrame] = useState(0);
  const [tab, setTab] = useState<Tab>('ships');
  const [buyAmount, setBuyAmount] = useState<BuyAmount>(1);
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [offline, setOffline] = useState(init.offline);
  const [ad, setAd] = useState<AdRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [newsIdx, setNewsIdx] = useState(0);
  const nextBubbleAt = useRef(40);
  const idRef = useRef(0);

  const s = stateRef.current;
  const update = useCallback((fn: (s: G.GameState) => G.GameState) => {
    stateRef.current = fn(stateRef.current);
    setFrame((f) => f + 1);
  }, []);

  const showToast = useCallback((text: string) => {
    setToast(text);
    window.setTimeout(() => setToast((t) => (t === text ? null : t)), 3500);
  }, []);

  // main loop
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(5, (now - last) / 1000);
      last = now;
      stateRef.current = G.tick(stateRef.current, dt);
      const t = stateRef.current.time;
      if (t >= nextBubbleAt.current) {
        nextBubbleAt.current = t + 45 + Math.random() * 60;
        setBubble({
          id: ++idRef.current,
          x: 10 + Math.random() * 70,
          y: 15 + Math.random() * 45,
          kind: Math.random() < 0.6 ? 'rush' : 'canal',
          until: t + 10,
        });
      }
      setBubble((b) => (b && t > b.until ? null : b));
      setFrame((f) => f + 1);
    }, TICK_MS);
    const saveId = window.setInterval(() => G.save(stateRef.current), 5000);
    const onHide = () => G.save(stateRef.current);
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.clearInterval(id);
      window.clearInterval(saveId);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNewsIdx((n) => n + 1), 9000);
    return () => window.clearInterval(id);
  }, []);

  const phase = G.marketPhase(s);
  const fi = G.freightIndex(s);
  const ips = G.incomePerSec(s);
  const news = useMemo(() => {
    const pool = [...NEWS[phase], ...FLAVOR];
    return pool[newsIdx % pool.length];
  }, [phase, newsIdx]);

  const onTap = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { state, gained, freight } = G.tap(stateRef.current);
    stateRef.current = state;
    const add: Floater[] = [{
      id: ++idRef.current,
      x: e.clientX - rect.left + (Math.random() - 0.5) * 40,
      y: e.clientY - rect.top,
      text: '荷役料 +' + yen(gained),
    }];
    if (freight > 0) {
      add.push({ id: ++idRef.current, x: rect.width * 0.5, y: rect.height * 0.45, text: `出港！運賃 +${yen(freight)}`, big: true });
    }
    setFloaters((fs) => [...fs.slice(-12), ...add]);
    for (const f of add) {
      window.setTimeout(() => setFloaters((fs) => fs.filter((x) => x.id !== f.id)), f.big ? 1600 : 900);
    }
    setFrame((n) => n + 1);
  };

  const onBubble = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!bubble) return;
    if (bubble.kind === 'rush') {
      const cur = stateRef.current;
      const reward = Math.max(G.incomePerSec(cur) * 90, Math.min(cur.cash * 0.15, G.incomePerSec(cur) * 900), 50);
      update((st) => G.addCash(st, reward));
      showToast(`緊急輸送を引き受けた！ +${yen(reward)}円`);
    } else {
      update((st) => G.startEventBoost(st, 7, 30));
      showToast('運河で座礁事故！迂回で船が足りず、運賃が7倍に（30秒）');
    }
    setBubble(null);
  };

  const watchAd = (label: string, onDone: () => void) => setAd({ label, onDone });

  // visible ships at sea: biggest classes first, a few of each
  const fleet = useMemo(() => {
    const list: { type: number; key: string; lane: number; dur: number; delay: number }[] = [];
    let lane = 0;
    for (let i = SHIPS.length - 1; i >= 0 && list.length < 9; i--) {
      const n = Math.min(s.ships[i], i >= SHIPS.length - 3 ? 3 : 2);
      for (let k = 0; k < n && list.length < 9; k++) {
        const seed = (i * 31 + k * 17) % 13;
        list.push({ type: i, key: `${i}-${k}`, lane: lane++ % 4, dur: 16 + seed * 1.7, delay: -seed * 2.3 });
      }
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.ships.join(',')]);

  const boostLeft = s.boostUntil - s.time;
  const eventLeft = s.eventBoostUntil - s.time;

  return (
    <div className="app">
      <header className="top">
        <div className="cash">
          <span className="cash-num">{yen(s.cash)}</span>
          <span className="cash-unit">円</span>
        </div>
        <div className="ips">毎秒 {yen(ips)}円</div>
        <div className="chips">
          <span className={`chip phase-${phase}`}>運賃 {PHASE_LABEL[phase]} ×{fi.toFixed(2)}</span>
          {s.contract === 'charter' && (
            <span className="chip charter">定期用船中 ×{s.charterRate.toFixed(2)}</span>
          )}
          <span className="chip fuel">燃料費 −{Math.round(G.fuelShare(s) * 100)}%</span>
          {boostLeft > 0 && <span className="chip boost">収入2倍 {duration(boostLeft)}</span>}
          {eventLeft > 0 && <span className="chip event">×{s.eventBoostMult} {duration(eventLeft)}</span>}
        </div>
      </header>

      <div className="sea" onPointerDown={onTap}>
        <div className="sky" />
        {fleet.map((f) => (
          <div key={f.key} className={`sailing lane-${f.lane}`}
            style={{ animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }}>
            <ShipArt ship={SHIPS[f.type]} width={SHIPS[f.type].length} />
          </div>
        ))}
        <div className="waves" />
        <Berth loaded={s.loadCount} taps={s.taps} departures={s.departures} />
        {s.taps < 30 && <div className="hint">タップでクレーンが荷物を積む。満載で出港！</div>}
        {floaters.map((f) => (
          <div key={f.id} className={`floater${f.big ? ' big' : ''}`} style={{ left: f.x, top: f.y }}>{f.text}</div>
        ))}
        {bubble && (
          <button className={`bubble ${bubble.kind}`} style={{ left: `${bubble.x}%`, top: `${bubble.y}%` }}
            onPointerDown={onBubble}>
            {bubble.kind === 'rush' ? '📦 緊急輸送の依頼' : '⚠️ 運河で事故'}
          </button>
        )}
      </div>

      <div className="news">📰 {news}</div>

      <main className="panel">
        {tab === 'ships' && (
          <ShipsTab s={s} buyAmount={buyAmount} setBuyAmount={setBuyAmount} update={update} />
        )}
        {tab === 'upgrades' && <UpgradesTab s={s} update={update} />}
        {tab === 'market' && <MarketTab s={s} update={update} showToast={showToast} />}
        {tab === 'company' && (
          <CompanyTab s={s} update={update} watchAd={watchAd} showToast={showToast} />
        )}
      </main>

      <nav className="tabs">
        {([
          ['ships', '🚢', '船'],
          ['upgrades', '🔧', '強化'],
          ['market', '📈', '市況'],
          ['company', '🏢', '会社'],
        ] as const).map(([id, icon, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            <span>{icon}</span>{label}
            {id === 'upgrades' && countAffordableUpgrades(s) > 0 && (
              <i className="badge">{countAffordableUpgrades(s)}</i>
            )}
          </button>
        ))}
      </nav>

      {toast && <div className="toast">{toast}</div>}

      {offline > 0 && (
        <div className="modal">
          <div className="card">
            <h2>おかえりなさい</h2>
            <p>留守の間も船は走り続けていました。</p>
            <p className="big">+{yen(offline)}円</p>
            <div className="row">
              <button onClick={() => { update((st) => G.addCash(st, offline)); setOffline(0); }}>受け取る</button>
              <button className="ad" onClick={() => watchAd('留守中の稼ぎ2倍', () => {
                update((st) => G.addCash(st, offline * 2));
                setOffline(0);
              })}>📺 広告で2倍</button>
            </div>
          </div>
        </div>
      )}

      {ad && <AdModal req={ad} onClose={() => setAd(null)} />}
    </div>
  );
}

function countAffordableUpgrades(s: G.GameState): number {
  let n = 0;
  SHIPS.forEach((_, i) => {
    const u = G.nextShipUpgrade(s, i);
    if (u?.unlocked && s.cash >= u.cost) n++;
  });
  for (const u of G.availableGlobalUpgrades(s)) if (s.cash >= u.cost) n++;
  return n;
}

type Update = (fn: (s: G.GameState) => G.GameState) => void;

function ShipsTab({ s, buyAmount, setBuyAmount, update }: {
  s: G.GameState; buyAmount: BuyAmount; setBuyAmount: (b: BuyAmount) => void; update: Update;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const pi = G.shipPriceIndex(s);
  const mult = G.globalMult(s) * G.netIncomeMult(s);
  const highestOwned = s.ships.reduce((m, n, i) => (n > 0 ? i : m), -1);
  return (
    <div>
      <div className="toolbar">
        <span className={pi < 0.9 ? 'cheap' : pi > 1.3 ? 'pricey' : ''}>
          中古船価 ×{pi.toFixed(2)}{pi < 0.9 ? ' 買い時！' : pi > 1.3 ? ' 高値' : ''}
        </span>
        <div className="seg">
          {([1, 10, 'max'] as const).map((b) => (
            <button key={b} className={buyAmount === b ? 'on' : ''} onClick={() => setBuyAmount(b)}>
              {b === 'max' ? '最大' : `×${b}`}
            </button>
          ))}
        </div>
      </div>
      {SHIPS.map((ship, i) => {
        if (i > highestOwned + 2) return null;
        const hidden = i > highestOwned + 1 || (s.ships[i] === 0 && s.cash < G.shipCost(s, i) * 0.3 && i > 0);
        const count = buyAmount === 'max' ? Math.max(1, G.maxAffordable(s, i)) : buyAmount;
        const cost = G.shipCost(s, i, count);
        const can = s.cash >= cost;
        const each = G.shipIncomeEach(s, i) * mult;
        const toNext = G.FLEET_MILESTONE - (s.ships[i] % G.FLEET_MILESTONE);
        if (hidden) {
          return (
            <div key={ship.id} className="item locked">
              <div className="art">?</div>
              <div className="info"><b>？？？</b><small>もっと稼ぐと見えてくる</small></div>
            </div>
          );
        }
        return (
          <div key={ship.id} className="item">
            <div className="art" onClick={() => setOpen(open === i ? null : i)}>
              <ShipArt ship={ship} width={56} />
            </div>
            <div className="info" onClick={() => setOpen(open === i ? null : i)}>
              <b>{ship.name} <span className="owned">{s.ships[i]}隻</span></b>
              <small>{ship.size}・1隻 毎秒{yen(each)}円</small>
              <small className="milestone">あと{toNext}隻で収入2倍</small>
              {open === i && (
                <div className="fact">
                  {ship.fact}
                  {s.ships[i] > 0 && (
                    <button className="sell" onClick={(e) => {
                      e.stopPropagation();
                      update((st) => G.sellShip(st, i));
                    }}>1隻売る（{yen(G.sellPrice(s, i))}円）</button>
                  )}
                </div>
              )}
            </div>
            <button className="buy" disabled={!can} onClick={() => update((st) => G.buyShip(st, i, count))}>
              <span>{count > 1 ? `${count}隻 買う` : '買う'}</span>
              <b>{yen(cost)}円</b>
            </button>
          </div>
        );
      })}
    </div>
  );
}

function UpgradesTab({ s, update }: { s: G.GameState; update: Update }) {
  const offers: { key: string; name: string; desc: string; fact?: string; cost: number; buy: () => void }[] = [];
  SHIPS.forEach((ship, i) => {
    const u = G.nextShipUpgrade(s, i);
    if (u?.unlocked) {
      offers.push({
        key: `s${i}`, name: `${ship.name}：${u.name}`, desc: `${ship.name}の収入2倍`, cost: u.cost,
        buy: () => update((st) => G.buyShipUpgrade(st, i)),
      });
    }
  });
  for (const u of G.availableGlobalUpgrades(s)) {
    const desc = u.effect.type === 'income' ? `全船の収入×${u.effect.mult}`
      : u.effect.type === 'fuel' ? `燃料費 −${Math.round(u.effect.cut * 100)}%`
        : `荷役（タップ）×${u.effect.mult}`;
    offers.push({ key: u.id, name: u.name, desc, fact: u.fact, cost: u.cost, buy: () => update((st) => G.buyGlobalUpgrade(st, u.id)) });
  }
  offers.sort((a, b) => a.cost - b.cost);
  const done = s.globalUpgrades.length + s.shipUpgrades.reduce((a, b) => a + b, 0);
  const total = GLOBAL_UPGRADES.length + SHIPS.length * SHIP_UPGRADE_TIERS.length;
  return (
    <div>
      <div className="toolbar"><span>強化 {done} / {total}</span></div>
      {offers.length === 0 && <p className="empty">船を増やすと強化が出てきます</p>}
      {offers.map((o) => (
        <div key={o.key} className="item">
          <div className="info">
            <b>{o.name}</b>
            <small>{o.desc}</small>
            {o.fact && <div className="fact">{o.fact}</div>}
          </div>
          <button className="buy" disabled={s.cash < o.cost} onClick={o.buy}>
            <span>強化</span><b>{yen(o.cost)}円</b>
          </button>
        </div>
      ))}
    </div>
  );
}

function Spark({ data }: { data: number[] }) {
  const w = 320, h = 110, max = 2.8, min = 0.4;
  if (data.length < 2) return <div className="spark-empty">データを集めています…</div>;
  const pts = data.map((v, i) => {
    const x = (i / (G.HISTORY_LEN - 1)) * w;
    const y = h - ((v - min) / (max - min)) * h;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const avgY = h - ((G.LONG_RUN_RATE - min) / (max - min)) * h;
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none">
      <line x1="0" x2={w} y1={avgY} y2={avgY} stroke="#ffffff55" strokeDasharray="4 4" />
      <polyline points={pts.join(' ')} fill="none" stroke="#f5c542" strokeWidth="2.5" />
    </svg>
  );
}

function MarketTab({ s, update, showToast }: { s: G.GameState; update: Update; showToast: (t: string) => void }) {
  const fi = G.freightIndex(s);
  const phase = G.marketPhase(s);
  const offer = G.charterOffer(s);
  const left = s.contractLockedUntil - s.time;
  return (
    <div className="market">
      <h3>運賃指数 <span className={`chip phase-${phase}`}>{PHASE_LABEL[phase]} ×{fi.toFixed(2)}</span></h3>
      <Spark data={s.history} />
      <p className="note">点線は長い目で見た平均（×{G.LONG_RUN_RATE}）。海運の運賃は、運ぶ荷物の量と船の数のバランスで決まり、好況と不況を繰り返します。</p>

      <h3>契約のしかた</h3>
      <div className="contract">
        <div className={`opt ${s.contract === 'spot' ? 'on' : ''}`}>
          <b>スポット</b>
          <small>1航海ごとの契約。運賃が相場どおりに上下する。</small>
          <span>今 ×{fi.toFixed(2)}</span>
        </div>
        <div className={`opt ${s.contract === 'charter' ? 'on' : ''}`}>
          <b>定期用船</b>
          <small>船を{duration(G.CHARTER_LOCK)}貸し出す。料金は契約した時に決まり、途中で解約できない。</small>
          {s.contract === 'charter'
            ? <span>×{s.charterRate.toFixed(2)} で固定中（残り{duration(left)}）</span>
            : (
              <button onClick={() => {
                update((st) => G.setContract(st, 'charter'));
                showToast(`×${offer.toFixed(2)} で${duration(G.CHARTER_LOCK)}の定期用船を結びました`);
              }}>×{offer.toFixed(2)} で契約する</button>
            )}
        </div>
      </div>
      <p className="note">定期用船の料金は「今の相場」と「平均」の中間。高いときに結べば、その後の下落から守れます。安いときに結ぶと損をします。</p>

      <h3>そのほかの相場</h3>
      <ul className="stats">
        <li>燃料（バンカー）価格 ×{G.fuelIndex(s).toFixed(2)} → 売上の {Math.round(G.fuelShare(s) * 100)}% が燃料代</li>
        <li>中古船価 ×{G.shipPriceIndex(s).toFixed(2)}：運賃が高いと船も高い。不況で買えばお得</li>
      </ul>
    </div>
  );
}

function CompanyTab({ s, update, watchAd, showToast }: {
  s: G.GameState; update: Update; watchAd: (label: string, onDone: () => void) => void; showToast: (t: string) => void;
}) {
  const gain = G.prestigeGain(s);
  const shipsTotal = s.ships.reduce((a, b) => a + b, 0);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="company">
      <div className="item">
        <div className="info">
          <b>📺 広告を見て 収入2倍</b>
          <small>{duration(G.AD_BOOST_SECONDS)}間。重ねると時間が延びます</small>
        </div>
        <button className="buy ad" onClick={() => watchAd('収入2倍', () => {
          update(G.startAdBoost);
          showToast(`${duration(G.AD_BOOST_SECONDS)}間 収入2倍！`);
        })}><span>見る</span><b>無料</b></button>
      </div>

      <h3>会社の成績</h3>
      <ul className="stats">
        <li>船の数：{shipsTotal}隻</li>
        <li>この会社で稼いだ額：{yen(s.totalEarned)}円</li>
        <li>これまでの合計：{yen(s.allTimeEarned)}円</li>
        <li>手で積んだコンテナ：{s.taps.toLocaleString('ja-JP')}個（出港 {s.departures.toLocaleString('ja-JP')}回）</li>
        <li>海運ノウハウ：{s.knowhow}（収入 +{Math.round(s.knowhow * G.KNOWHOW_BONUS * 100)}%）</li>
      </ul>

      <h3>会社を売って起業し直す</h3>
      <p className="note">船も現金もすべて手放す代わりに「海運ノウハウ」を得ます。ノウハウ1つにつき収入とタップが +{Math.round(G.KNOWHOW_BONUS * 100)}%。稼ぐほど多くもらえます。</p>
      {!confirm ? (
        <button className="prestige" disabled={gain < 1} onClick={() => setConfirm(true)}>
          {gain < 1 ? `あと${yen(G.PRESTIGE_UNIT - s.totalEarned)}円稼ぐと売却できます` : `売却して ノウハウ +${gain}`}
        </button>
      ) : (
        <div className="row">
          <button className="prestige" onClick={() => {
            update(G.prestige);
            setConfirm(false);
            showToast(`新しい会社を立ち上げました。ノウハウ +${gain}`);
          }}>本当に売却する</button>
          <button onClick={() => setConfirm(false)}>やめる</button>
        </div>
      )}

      <p className="credit">ちいさな海運王（試作版）・データはこの端末に保存されます</p>
      <button className="reset" onClick={() => {
        if (window.confirm('セーブデータを消して最初からやり直しますか？')) {
          G.clearSave();
          window.location.reload();
        }
      }}>データを消す</button>
    </div>
  );
}

function AdModal({ req, onClose }: { req: AdRequest; onClose: () => void }) {
  const [left, setLeft] = useState(3);
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return (
    <div className="modal">
      <div className="card adcard">
        <small>広告（試作版のためダミーです）</small>
        <div className="adbox">ここに動画広告が入ります</div>
        <button disabled={left > 0} onClick={() => { req.onDone(); onClose(); }}>
          {left > 0 ? `あと${left}秒` : `報酬を受け取る：${req.label}`}
        </button>
      </div>
    </div>
  );
}
