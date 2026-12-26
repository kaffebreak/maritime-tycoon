import { BERTH_CAPACITY } from './game';

const COLORS = ['#e8533f', '#4fb3d9', '#f5c542', '#7bd389', '#9b6bd3', '#f08a4b'];
const COLS = 6;
const BOX_W = 15;
const BOX_H = 9;
const SHIP_X = 64; // ship's left edge in the berth, px
const HOLD_X = 14; // first container slot inside the ship svg

function slotPos(i: number) {
  return { x: HOLD_X + (i % COLS) * BOX_W, row: Math.floor(i / COLS) };
}

function BerthShip({ loaded }: { loaded: number }) {
  return (
    <svg width="130" height="52" viewBox="0 0 130 52" aria-hidden>
      {Array.from({ length: loaded }, (_, i) => {
        const { x, row } = slotPos(i);
        return (
          <rect key={i} x={x} y={29 - row * BOX_H - BOX_H} width={BOX_W - 1} height={BOX_H - 1}
            fill={COLORS[i % COLORS.length]} />
        );
      })}
      <rect x="108" y="8" width="14" height="21" fill="#f2f2f2" />
      <rect x="111" y="11" width="8" height="3" fill="#0b3d5c" />
      <rect x="113" y="2" width="5" height="6" fill="#333" />
      <path d="M2 29 H128 L118 46 H10 Z" fill="#1f6fb2" stroke="#0003" />
      <path d="M10 42 H120" stroke="#0004" strokeWidth="2" />
    </svg>
  );
}

/** Quay with a gantry crane and the ship being loaded. Taps are handled by the parent. */
export function Berth({ loaded, taps, departures }: { loaded: number; taps: number; departures: number }) {
  // the container that is being lowered right now goes to slot loaded-1
  const last = loaded > 0 ? slotPos(loaded - 1) : null;
  const trolleyX = SHIP_X + (last ? last.x : HOLD_X) + BOX_W / 2;
  return (
    <div className="berth">
      {/* ship that just left, full */}
      {departures > 0 && (
        <div key={`leave-${departures}`} className="berth-ship leaving" style={{ left: SHIP_X }}>
          <BerthShip loaded={BERTH_CAPACITY} />
        </div>
      )}
      <div key={`ship-${departures}`} className="berth-ship arriving" style={{ left: SHIP_X }}>
        <BerthShip loaded={loaded} />
      </div>
      <div className="quay" />
      {/* gantry crane: legs on the quay, boom over the ship */}
      <div className="crane-leg l" />
      <div className="crane-leg r" />
      <div className="crane-boom" />
      <div className="crane-trolley" style={{ left: trolleyX - 6 }} />
      {last && (
        <div key={`drop-${taps}`} className="drop"
          style={{ left: SHIP_X + last.x, bottom: `calc(var(--deck) + ${last.row * BOX_H}px)`, background: COLORS[(loaded - 1) % COLORS.length] }} />
      )}
      <div className="load-meter">{loaded}/{BERTH_CAPACITY}</div>
    </div>
  );
}
