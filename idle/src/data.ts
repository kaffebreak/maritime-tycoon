// Static game data: ships, upgrades, news. All numbers are game balance, not real prices.

export interface ShipType {
  id: string;
  name: string;
  size: string;
  baseCost: number;
  baseIncome: number; // 円/秒 per ship, before multipliers
  color: string;
  length: number; // drawing width in px
  kind: 'barge' | 'coaster' | 'bulk' | 'tanker' | 'lng' | 'pctc' | 'container' | 'auto';
  fact: string;
}

export const SHIPS: ShipType[] = [
  {
    id: 'barge', name: 'はしけ', size: '100トン', baseCost: 15, baseIncome: 0.2,
    color: '#8a6d4b', length: 34, kind: 'barge',
    fact: 'エンジンのない平たい船。押し船に押されて港の中の荷物を運ぶ。海運はここから始まる。',
  },
  {
    id: 'coaster', name: '内航貨物船', size: '499総トン', baseCost: 100, baseIncome: 1,
    color: '#3f7f5f', length: 40, kind: 'coaster',
    fact: '日本の港どうしを結ぶ船。国内の貨物の約4割（トンキロ）は船が運んでいる。',
  },
  {
    id: 'handy', name: 'ハンディサイズ', size: '3万DWT・ばら積み', baseCost: 1_100, baseIncome: 8,
    color: '#b5562e', length: 48, kind: 'bulk',
    fact: '穀物や鋼材を袋に入れずそのまま積む「ばら積み船」。自前のクレーン付きで小さな港にも入れる。DWTは積める重さ（載貨重量トン）。',
  },
  {
    id: 'panamax', name: 'パナマックス', size: '7万DWT・ばら積み', baseCost: 12_000, baseIncome: 47,
    color: '#a0442a', length: 56, kind: 'bulk',
    fact: '旧パナマ運河の閘門をぎりぎり通れる大きさ。船の大きさの呼び名は運河の幅で決まったものが多い。',
  },
  {
    id: 'cape', name: 'ケープサイズ', size: '18万DWT・ばら積み', baseCost: 130_000, baseIncome: 260,
    color: '#7d3320', length: 66, kind: 'bulk',
    fact: '大きすぎてパナマ運河を通れず、喜望峰（ケープ）回りが多いのが名前の由来。鉄鉱石と石炭の主役で、運賃の上下が一番激しい。',
  },
  {
    id: 'vlcc', name: 'VLCC', size: '30万DWT・原油タンカー', baseCost: 1_400_000, baseIncome: 1_400,
    color: '#2f3f5f', length: 74, kind: 'tanker',
    fact: '1隻で日本の原油消費の約半日分を運ぶ超大型タンカー。中東から日本まで片道およそ20日。',
  },
  {
    id: 'lng', name: 'LNG船', size: '17万m³', baseCost: 20_000_000, baseIncome: 7_800,
    color: '#4a6fa5', length: 74, kind: 'lng',
    fact: '天然ガスをマイナス162℃で液体にして運ぶ。体積が600分の1になる。丸いタンクのモス型は日本が得意。',
  },
  {
    id: 'pctc', name: '自動車運搬船', size: '7,000台積み', baseCost: 330_000_000, baseIncome: 44_000,
    color: '#d9d9d9', length: 70, kind: 'pctc',
    fact: '巨大な立体駐車場のような船。車は自走で乗り込む（RoRo）。日本の海運会社が世界のトップクラス。',
  },
  {
    id: 'ulcv', name: '超大型コンテナ船', size: '24,000TEU', baseCost: 5_100_000_000, baseIncome: 260_000,
    color: '#1f6fb2', length: 86, kind: 'container',
    fact: 'TEUは20フィートコンテナ1個分。決まった港を決まった曜日に回る「定期船（ライナー）」の主役。',
  },
  {
    id: 'auto', name: '自律運航船', size: '次世代', baseCost: 75_000_000_000, baseIncome: 1_600_000,
    color: '#20b2a6', length: 80, kind: 'auto',
    fact: 'AIが見張りと操船を助ける未来の船。日本でも無人運航の実証実験が進んでいる。',
  },
];

export const COST_GROWTH = 1.15;

// Per-ship upgrades: unlock when you own `at` ships, cost = baseCost * mult, doubles that ship's income.
export const SHIP_UPGRADE_TIERS = [
  { at: 1, mult: 10, name: '荷役手順の見直し' },
  { at: 5, mult: 50, name: '船員の訓練' },
  { at: 25, mult: 500, name: '定期ドック入り' },
  { at: 50, mult: 50_000, name: '運航管理システム' },
  { at: 100, mult: 5_000_000, name: '船型の最適化' },
  { at: 150, mult: 500_000_000, name: '船隊の共同運航' },
  { at: 200, mult: 50_000_000_000, name: 'デジタルツイン' },
];

export type GlobalEffect =
  | { type: 'income'; mult: number }
  | { type: 'fuel'; cut: number }
  | { type: 'tap'; mult: number };

export interface GlobalUpgrade {
  id: string;
  name: string;
  cost: number;
  effect: GlobalEffect;
  fact: string;
  requires?: string;
}

export const GLOBAL_UPGRADES: GlobalUpgrade[] = [
  // Tap (荷役)
  { id: 'tap1', name: '手押し台車', cost: 100, effect: { type: 'tap', mult: 2 },
    fact: '荷役（にやく）は船に荷物を積み降ろしする作業。昔は人の手で一つずつ運んでいた。' },
  { id: 'tap2', name: 'フォークリフト', cost: 5_000, effect: { type: 'tap', mult: 2 }, requires: 'tap1',
    fact: 'パレットに載せてまとめて運ぶと、荷役の時間が大きく減る。' },
  { id: 'tap3', name: 'ガントリークレーン', cost: 500_000, effect: { type: 'tap', mult: 3 }, requires: 'tap2',
    fact: 'コンテナを1時間に30個以上つかんで動かす岸壁の巨大クレーン。' },
  { id: 'tap4', name: '自動化ターミナル', cost: 500_000_000, effect: { type: 'tap', mult: 5 }, requires: 'tap3',
    fact: '無人の搬送車とクレーンがコンテナを運ぶ。ロッテルダムや上海で動いている。' },

  // Fuel (燃料費)
  { id: 'fuel1', name: '船底塗装の改善', cost: 2_000, effect: { type: 'fuel', cut: 0.1 },
    fact: '船底にフジツボが付くと抵抗が増えて燃料を食う。特殊な塗料で防ぐ。' },
  { id: 'fuel2', name: '減速航行', cost: 150_000, effect: { type: 'fuel', cut: 0.15 }, requires: 'fuel1',
    fact: '燃料消費は速度のおよそ3乗に比例する。少しゆっくり走るだけで燃料代がぐっと減る（スロースティーミング）。' },
  { id: 'fuel3', name: 'バルバスバウ', cost: 15_000_000, effect: { type: 'fuel', cut: 0.15 }, requires: 'fuel2',
    fact: '船首の水面下にある丸いこぶ。自分で波を作って船の波を打ち消し、抵抗を減らす。' },
  { id: 'fuel4', name: 'LNG燃料エンジン', cost: 2_000_000_000, effect: { type: 'fuel', cut: 0.2 }, requires: 'fuel3',
    fact: '重油の代わりに天然ガスで走る。CO2も硫黄酸化物も減る。' },
  { id: 'fuel5', name: '風力アシスト帆', cost: 300_000_000_000, effect: { type: 'fuel', cut: 0.2 }, requires: 'fuel4',
    fact: '硬い翼のような帆で風の力を借りる。帆船の技術が最新技術として戻ってきた。' },

  // Routes (航路) multiply everything
  { id: 'route1', name: 'アジア域内航路', cost: 8_000, effect: { type: 'income', mult: 1.5 },
    fact: '日本・中国・韓国・東南アジアを結ぶ近い航路。小さな船でも回れる。' },
  { id: 'route2', name: '太平洋航路', cost: 1_000_000, effect: { type: 'income', mult: 1.5 }, requires: 'route1',
    fact: 'アジアと北米を結ぶ世界最大級のコンテナ航路。荷物はアジア→米国が多く、帰りは空きが出やすい。' },
  { id: 'route3', name: 'スエズ運河経由 欧州航路', cost: 100_000_000, effect: { type: 'income', mult: 1.5 }, requires: 'route2',
    fact: 'スエズ運河を通るとアジア〜欧州が喜望峰回りより約7,000km短い。通航料はかかる。' },
  { id: 'route4', name: 'パナマ運河の通航', cost: 10_000_000_000, effect: { type: 'income', mult: 1.5 }, requires: 'route3',
    fact: '閘門で船を約26m持ち上げて山を越える運河。雨が少ない年は水不足で通れる船が減る。' },
  { id: 'route5', name: '北極海航路', cost: 1_000_000_000_000, effect: { type: 'income', mult: 2 }, requires: 'route4',
    fact: '夏だけ氷が減って通れる近道。アジア〜欧州がスエズ経由より約3割短い。' },
  { id: 'route6', name: '世界一周定期航路', cost: 200_000_000_000_000, effect: { type: 'income', mult: 2 }, requires: 'route5',
    fact: '世界の主要港を決まった順番で回り続ける。大手のアライアンス（共同運航）でないと難しい。' },
];

export type Phase = 'bust' | 'recovery' | 'boom' | 'peak' | 'crash';

export const PHASE_LABEL: Record<Phase, string> = {
  bust: '不況',
  recovery: '回復',
  boom: '好況',
  peak: '過熱',
  crash: '下落',
};

export const NEWS: Record<Phase, string[]> = {
  bust: [
    '船が余って運賃が低迷。中古船が安値で売りに出ている',
    '解撤（スクラップ）に回される老朽船が増加',
    '「不況で船を買い、好況で売れ」は海運の古い格言',
  ],
  recovery: [
    '鉄鉱石の輸入が回復。ばら積み船の運賃がじわり上昇',
    '古い船の解撤が進み、船腹の余りが減ってきた',
  ],
  boom: [
    '穀物の大量輸送で船が足りない！運賃が上昇中',
    '造船所の受注が数年先まで埋まり始めた',
    '好況でスポット運賃が定期用船料を上回る',
  ],
  peak: [
    '運賃が過去最高水準。新造船の発注が殺到',
    '数年後に新造船が一斉に竣工すると船余りになるかも…',
  ],
  crash: [
    '新造船の竣工ラッシュで船が余り、運賃が急落',
    '景気減速で荷動きが鈍化。スポット運賃が下落',
  ],
};

export const FLAVOR = [
  'バルチック海運指数（BDI）は、ばら積み船の運賃の目安になる指数',
  '世界の貿易量の約8割（重さベース）は海上輸送',
  '定期用船は船を日額で貸す契約。相場に左右されにくい',
  'スポット契約は1航海ごとの契約。相場がそのまま効く',
  '船の燃料はバンカーと呼ばれる。航海の費用で一番大きい',
];
