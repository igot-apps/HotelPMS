import {C, FONT} from '../theme';
import {usePop} from './anim';
// Small white label like "HOTEL", "NOBODY KNEW".
export const Pill: React.FC<{text: string; delay?: number; color?: string; style?: React.CSSProperties}> = ({text, delay = 0, color = '#fff', style}) => {
  const p = usePop(delay);
  return (
    <div style={{position: 'absolute', transform: `translate(-50%,-50%) scale(${p})`, opacity: p, background: color, color: C.bg,
      fontFamily: FONT, fontWeight: 800, fontSize: 34, letterSpacing: 4, padding: '10px 28px', borderRadius: 40,
      whiteSpace: 'nowrap', boxShadow: `0 0 30px ${C.glow}`, ...style}}>{text.toUpperCase()}</div>
  );
};
