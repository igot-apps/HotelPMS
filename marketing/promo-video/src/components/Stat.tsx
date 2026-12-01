import {interpolate, useCurrentFrame} from 'remotion';
import {C, FONT, SAFE} from '../theme';
import {clamp, usePop} from './anim';
// Top-left counter: small label + big number that counts up.
export const Stat: React.FC<{label: string; to: number; suffix?: string; from?: number; dur?: number; color?: string; value?: number}> = ({label, to, suffix = "", from = 0, dur = 30, color = "#fff", value}) => {
  const f = useCurrentFrame();
  const p = usePop(0);
  const v = value ?? Math.round(interpolate(f, [0, dur], [from, to], clamp));
  return (
    <div style={{position: 'absolute', top: SAFE.top + 40, left: SAFE.left + 30, opacity: p, transform: `translateY(${(1 - p) * 30}px)`, fontFamily: FONT, color}}>
      <div style={{fontSize: 34, letterSpacing: 6, fontWeight: 700, opacity: 0.8}}>{label.toUpperCase()}</div>
      <div style={{fontSize: 150, fontWeight: 900, lineHeight: 1, textShadow: `0 0 30px ${C.glow}`}}>{v}{suffix}</div>
    </div>
  );
};
