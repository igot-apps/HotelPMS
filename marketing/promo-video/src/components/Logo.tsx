import {C, FONT} from '../theme';
// Hideout24 wordmark: glowing house glyph + name.
export const Logo: React.FC<{size?: number}> = ({size = 1}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 24 * size, fontFamily: FONT}}>
    <svg width={130 * size} height={130 * size} viewBox="0 0 130 130" style={{filter: `drop-shadow(0 0 14px ${C.glow}) drop-shadow(0 0 40px ${C.glow})`}}>
      <path d="M10 62 L65 14 L120 62 V118 H10 Z" fill={C.glow} stroke="#fff" strokeWidth={6} strokeLinejoin="round" />
      <text x={65} y={102} textAnchor="middle" fontSize={50} fontWeight={900} fill="#fff" fontFamily={FONT}>24</text>
    </svg>
    <div style={{fontSize: 120 * size, fontWeight: 900, color: '#fff', letterSpacing: -2, textShadow: `0 0 30px ${C.glow}`}}>
      Hideout<span style={{color: C.accent}}>24</span>
    </div>
  </div>
);
