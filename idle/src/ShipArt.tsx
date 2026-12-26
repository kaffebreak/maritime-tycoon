import type { ShipType } from './data';

// Side view of a ship, facing right. Drawn in a 100x40 box.
export function ShipArt({ ship, width }: { ship: ShipType; width: number }) {
  const h = width * 0.4;
  const hull = (
    <path d="M2 24 H98 L90 36 H10 Z" fill={ship.color} stroke="#0003" strokeWidth="1" />
  );
  const waterline = <path d="M10 33 H92" stroke="#0004" strokeWidth="2" />;
  let top: JSX.Element;
  switch (ship.kind) {
    case 'barge':
      top = <rect x="14" y="17" width="70" height="7" fill="#c9a66b" />;
      break;
    case 'coaster':
      top = (
        <g>
          <rect x="14" y="18" width="54" height="6" fill="#d8c48a" />
          <rect x="72" y="10" width="14" height="14" fill="#f2f2f2" />
          <rect x="76" y="4" width="4" height="6" fill="#333" />
        </g>
      );
      break;
    case 'bulk':
      top = (
        <g>
          {[14, 30, 46].map((x) => (
            <rect key={x} x={x} y="19" width="13" height="5" fill="#333a" />
          ))}
          <path d="M22 19 L28 6 M38 19 L44 6 M54 19 L60 6" stroke="#f5c542" strokeWidth="2" />
          <rect x="78" y="10" width="14" height="14" fill="#f2f2f2" />
          <rect x="82" y="5" width="5" height="5" fill="#222" />
        </g>
      );
      break;
    case 'tanker':
      top = (
        <g>
          <rect x="10" y="20" width="66" height="4" fill="#8b1e1e" />
          <path d="M14 20 H74" stroke="#ccc" strokeWidth="1.5" strokeDasharray="3 3" />
          <rect x="80" y="9" width="13" height="15" fill="#f2f2f2" />
          <rect x="84" y="4" width="5" height="5" fill="#222" />
        </g>
      );
      break;
    case 'lng':
      top = (
        <g>
          {[18, 36, 54].map((x) => (
            <circle key={x} cx={x + 6} cy="19" r="8" fill="#e9e9e9" stroke="#bbb" />
          ))}
          <rect x="80" y="10" width="13" height="14" fill="#f2f2f2" />
        </g>
      );
      break;
    case 'pctc':
      top = (
        <g>
          <path d="M6 24 V8 Q8 6 12 6 H92 V24 Z" fill="#eee" stroke="#bbb" />
          <path d="M10 14 H90" stroke="#c33" strokeWidth="2" />
        </g>
      );
      break;
    case 'container': {
      const colors = ['#e8533f', '#4fb3d9', '#f5c542', '#7bd389', '#9b6bd3'];
      const boxes = [];
      for (let c = 0; c < 9; c++) {
        const stack = 2 + ((c * 7) % 3);
        for (let r = 0; r < stack; r++) {
          boxes.push(
            <rect key={`${c}-${r}`} x={8 + c * 7.5} y={20 - r * 4} width="7" height="3.6"
              fill={colors[(c + r * 2) % colors.length]} />,
          );
        }
      }
      top = (
        <g>
          {boxes}
          <rect x="80" y="6" width="12" height="18" fill="#f2f2f2" />
        </g>
      );
      break;
    }
    case 'auto':
      top = (
        <g>
          <rect x="12" y="18" width="60" height="6" fill="#e0f7f4" />
          <path d="M40 18 V4 M40 6 C 48 8, 48 14, 40 16" stroke="#fff" strokeWidth="2" fill="none" />
          <rect x="76" y="11" width="16" height="13" rx="3" fill="#bff1ea" />
          <circle cx="84" cy="8" r="2" fill="#20b2a6" />
        </g>
      );
      break;
  }
  return (
    <svg width={width} height={h} viewBox="0 0 100 40" aria-hidden>
      {top}
      {hull}
      {waterline}
    </svg>
  );
}
