// Reusable storytelling pieces: speech bubble, handwritten waiting list, logo burst, brand end card.
import {interpolate, useCurrentFrame} from 'remotion';
import {C, FONT} from '../theme';
import {clamp, usePop} from './anim';
import {Logo} from './Logo';
import {Pill} from './Pill';

// White speech bubble pointing down at (x, y).
export const Bubble: React.FC<{x: number; y: number; text: string; delay?: number; w?: number; size?: number; out?: number}> = ({x, y, text, delay = 0, w = 380, size = 36, out}) => {
  const fr = useCurrentFrame();
  const p = usePop(delay, 12);
  const o = out === undefined ? 1 : interpolate(fr, [out, out + 8], [1, 0], clamp);
  return (
    <div style={{position: 'absolute', left: x - w / 2, top: y, width: w, transform: `translateY(-100%) scale(${p})`, transformOrigin: '50% 100%', opacity: p * o}}>
      <div style={{background: '#fff', color: C.bg, fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.15, padding: '18px 24px', borderRadius: 28,
        textAlign: 'center', boxShadow: `0 0 30px ${C.glow}`}}>{text}</div>
      <div style={{width: 0, height: 0, margin: '0 auto', borderLeft: '18px solid transparent', borderRight: '18px solid transparent', borderTop: '22px solid #fff'}} />
    </div>
  );
};

export const NAMES = ['Kwame', 'Ama', 'Kofi', 'Akosua', 'Yaw', 'Efua', 'Kojo', 'Abena', 'Esi', 'Kwesi', 'Adwoa', 'Nana'];

// Paper waiting list. Shows the last `max` of `count` entries; newest types in. `mark` adds a "?" to every line.
export const NoteList: React.FC<{x: number; y: number; count: number; w?: number; max?: number; mark?: boolean; title?: string}> = ({x, y, count, w = 340, max = 6, mark, title = 'Call back list'}) => {
  const fr = useCurrentFrame();
  const p = usePop(0, 14);
  const n = Math.max(0, Math.floor(count));
  const first = Math.max(0, n - max);
  return (
    <div style={{position: 'absolute', left: x - w / 2, top: y, width: w, padding: '18px 22px', background: '#f8fafc', borderRadius: 10, fontFamily: FONT, color: C.bg,
      transform: `rotate(-3deg) scale(${p})`, boxShadow: `0 0 40px ${C.glow}`, opacity: p}}>
      <div style={{fontSize: 26, fontWeight: 900, letterSpacing: 3, borderBottom: `3px solid ${C.glow}`, paddingBottom: 8, marginBottom: 8}}>{title.toUpperCase()}</div>
      {Array.from({length: n - first}).map((_, k) => {
        const i = first + k;
        const name = `${i + 1}. ${NAMES[i % NAMES.length]} – 02${i % 5} ••• ••••`;
        const typed = i === n - 1 ? name.slice(0, Math.min(name.length, (fr % 1000) * 2)) : name;
        return (
          <div key={i} style={{fontSize: 27, fontStyle: 'italic', padding: '5px 0', borderBottom: '1px solid #0002', display: 'flex', justifyContent: 'space-between'}}>
            <span>{typed}</span>{mark && <span style={{color: C.bad, fontWeight: 900, fontStyle: 'normal'}}>?</span>}
          </div>
        );
      })}
    </div>
  );
};

// Logo bursting in with rays and confetti, plus an optional pill under it.
export const LogoBurst: React.FC<{x?: number; y?: number; pill?: string; pillAt?: number}> = ({x = 490, y = 860, pill, pillAt = 40}) => {
  const fr = useCurrentFrame();
  const p = usePop(5, 10);
  return (
    <>
      <div style={{position: 'absolute', left: x, top: y, transform: `rotate(${fr * 0.6}deg)`}}>
        {Array.from({length: 14}).map((_, i) => (
          <div key={i} style={{position: 'absolute', width: 40, height: 1400, left: -20, top: -700, background: `linear-gradient(transparent, ${C.glow}66, transparent)`,
            transform: `rotate(${i * (180 / 14)}deg) scaleY(${p})`}} />
        ))}
      </div>
      {Array.from({length: 40}).map((_, i) => {
        const a = (i * 137.5 * Math.PI) / 180, d = interpolate(fr, [5, 50], [0, 300 + (i % 7) * 60], clamp);
        return <div key={i} style={{position: 'absolute', left: x + Math.cos(a) * d, top: y + Math.sin(a) * d + fr * 1.5, width: 14, height: 6,
          background: i % 3 ? '#fff' : C.accent, transform: `rotate(${i * 40 + fr * 8}deg)`, opacity: interpolate(fr, [40, 90], [1, 0], clamp)}} />;
      })}
      <div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) scale(${p * 0.95})`}}><Logo /></div>
      {pill && <Pill text={pill} delay={pillAt} style={{left: x, top: y + 220, fontSize: 44}} />}
    </>
  );
};

// Brand end card. Times in local frames.
export const BrandEnd: React.FC<{phone: string; tagline: string; callAt?: number; tagAt?: number; cta?: string}> = ({phone, tagline, callAt = 20, tagAt = 10, cta = 'Get started today'}) => {
  const lp = usePop(0, 12), np = usePop(callAt, 12), tp = usePop(tagAt, 14);
  return (
    <>
      <div style={{position: 'absolute', left: 490, top: 580, transform: `translate(-50%,-50%) scale(${lp * 0.85})`}}><Logo /></div>
      <div style={{position: 'absolute', left: 70, right: 170, top: 700, textAlign: 'center', fontFamily: FONT, fontSize: 52, fontWeight: 700, color: C.accent,
        opacity: tp, transform: `translateY(${(1 - tp) * 30}px)`, textShadow: `0 0 20px ${C.glow}`}}>{tagline}</div>
      <Pill text={cta} delay={callAt - 10} style={{left: 490, top: 920, fontSize: 40}} />
      <div style={{position: 'absolute', left: 70, right: 170, top: 1010, textAlign: 'center', fontFamily: FONT, color: '#fff', opacity: np, transform: `scale(${0.6 + np * 0.4})`}}>
        <div style={{fontSize: 40, letterSpacing: 6, opacity: 0.8}}>CALL US</div>
        <div style={{fontSize: 118, fontWeight: 900, letterSpacing: 2, textShadow: `0 0 30px ${C.glow}, 0 0 60px ${C.glow}`}}>{phone}</div>
      </div>
    </>
  );
};
