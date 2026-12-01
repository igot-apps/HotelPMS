// Reusable white line-art SVGs with purple glow. All take x/y (center) + scale.
import {useCurrentFrame} from 'remotion';
import {C, glow} from '../theme';

type P = {x: number; y: number; s?: number; o?: number; children?: React.ReactNode; w: number; h: number};
const Wrap: React.FC<P> = ({x, y, s = 1, o = 1, w, h, children}) => (
  <svg width={w * s} height={h * s} viewBox={`0 0 ${w} ${h}`} style={{position: 'absolute', left: x - (w * s) / 2, top: y - (h * s) / 2, opacity: o, filter: glow(), overflow: 'visible'}}
    fill="none" stroke={C.line} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round">{children}</svg>
);
type I = {x: number; y: number; s?: number; o?: number};

export const Hotel: React.FC<I & {lit?: number; free?: number; litColor?: string}> = ({lit = 0, free = -1, litColor = C.accent, ...p}) => (
  <Wrap {...p} w={320} h={360}>
    <rect x={20} y={70} width={280} height={280} />
    <path d="M0 70 L160 10 L320 70" />
    {[0, 1, 2].map(r => [0, 1, 2].map(c => (
      <rect key={`${r}${c}`} x={50 + c * 85} y={100 + r * 70} width={50} height={40} fill={r * 3 + c === free ? C.accent : (r * 3 + c) < lit ? litColor : "none"} stroke={r * 3 + c === free ? C.accent : C.line} strokeWidth={r * 3 + c === free ? 7 : 4} />
    )))}
    <rect x={130} y={290} width={60} height={60} />
  </Wrap>
);

export const Person: React.FC<I & {fill?: string; arms?: 'down' | 'up' | 'wave'}> = ({fill = '#fff', arms = 'down', ...p}) => {
  const f = useCurrentFrame();
  const wave = arms === 'wave' ? Math.sin(f / 3) * 15 : 0;
  return (
    <Wrap {...p} w={80} h={130}>
      <circle cx={40} cy={22} r={18} fill={fill} stroke="none" />
      <path d="M10 125 Q10 52 40 50 Q70 52 70 125 Z" fill={fill} stroke="none" />
      {arms === 'up' && <path d="M15 70 L0 20 M65 70 L80 20" stroke={fill} strokeWidth={10} />}
      {arms === 'wave' && <path d={`M65 70 L${85 + wave / 3} ${25 + wave}`} stroke={fill} strokeWidth={10} />}
    </Wrap>
  );
};

export const Phone: React.FC<I & {children?: React.ReactNode}> = ({children, ...p}) => (
  <Wrap {...p} w={260} h={500}>
    <rect x={5} y={5} width={250} height={490} rx={36} />
    <line x1={100} y1={30} x2={160} y2={30} />
    {children}
  </Wrap>
);

export const Calendar: React.FC<I & {marked?: number[]; clash?: number[]}> = ({marked = [], clash = [], ...p}) => (
  <Wrap {...p} w={360} h={340}>
    <rect x={5} y={30} width={350} height={305} rx={20} />
    <line x1={5} y1={90} x2={355} y2={90} />
    <line x1={90} y1={5} x2={90} y2={50} /><line x1={270} y1={5} x2={270} y2={50} />
    {Array.from({length: 15}).map((_, i) => {
      const cx = 45 + (i % 5) * 68, cy = 125 + Math.floor(i / 5) * 70;
      const col = clash.includes(i) ? C.bad : marked.includes(i) ? C.accent : 'none';
      return <rect key={i} x={cx - 24} y={cy - 22} width={48} height={44} rx={8} fill={col} strokeWidth={3} />;
    })}
  </Wrap>
);

export const Clock: React.FC<I & {speed?: number}> = ({speed = 6, ...p}) => {
  const f = useCurrentFrame();
  const a = f * speed, b = a / 12;
  return (
    <Wrap {...p} w={200} h={200}>
      <circle cx={100} cy={100} r={92} />
      {Array.from({length: 12}).map((_, i) => <line key={i} x1={100} y1={14} x2={100} y2={24} transform={`rotate(${i * 30} 100 100)`} strokeWidth={3} />)}
      <line x1={100} y1={100} x2={100} y2={30} transform={`rotate(${a} 100 100)`} />
      <line x1={100} y1={100} x2={100} y2={55} strokeWidth={7} transform={`rotate(${b} 100 100)`} />
    </Wrap>
  );
};

export const Notebook: React.FC<I> = (p) => (
  <Wrap {...p} w={280} h={340}>
    <rect x={20} y={10} width={250} height={320} rx={10} />
    {[0, 1, 2, 3, 4, 5].map(i => <circle key={i} cx={20} cy={40 + i * 50} r={8} fill={C.bg} />)}
    {[0, 1, 2, 3, 4].map(i => <path key={i} d={`M60 ${60 + i * 55} q30 -12 60 0 t60 0 t50 -6`} strokeWidth={3} />)}
  </Wrap>
);

export const Cash: React.FC<I> = (p) => (
  <Wrap {...p} w={220} h={120}>
    <rect x={5} y={5} width={210} height={110} rx={10} />
    <circle cx={110} cy={60} r={28} />
    <text x={110} y={73} fontSize={38} textAnchor="middle" fill="#fff" stroke="none" fontWeight={900}>₵</text>
  </Wrap>
);

export const Check: React.FC<I & {color?: string}> = ({color = C.good, ...p}) => (
  <Wrap {...p} w={120} h={120}>
    <circle cx={60} cy={60} r={54} stroke={color} />
    <path d="M32 62 L52 82 L90 40" stroke={color} strokeWidth={8} />
  </Wrap>
);

export const Cross: React.FC<I> = (p) => (
  <Wrap {...p} w={120} h={120}>
    <circle cx={60} cy={60} r={54} stroke={C.bad} />
    <path d="M38 38 L82 82 M82 38 L38 82" stroke={C.bad} strokeWidth={8} />
  </Wrap>
);

export const Question: React.FC<I> = (p) => (
  <Wrap {...p} w={60} h={90}>
    <path d="M10 25 Q10 5 30 5 Q50 5 50 25 Q50 40 30 48 L30 62" strokeWidth={8} />
    <circle cx={30} cy={80} r={5} fill="#fff" />
  </Wrap>
);

export const Car: React.FC<I> = (p) => (
  <Wrap {...p} w={240} h={120}>
    <path d="M10 85 L10 60 L50 55 L80 20 L170 20 L200 55 L230 62 L230 85 Z" />
    <line x1={88} y1={55} x2={192} y2={55} /><line x1={125} y1={22} x2={125} y2={55} />
    <circle cx={60} cy={90} r={20} fill="#07050d" /><circle cx={180} cy={90} r={20} fill="#07050d" />
  </Wrap>
);

// Tangled scribble that draws itself (progress 0..1) — "complicated process".
export const Tangle: React.FC<I & {progress: number}> = ({progress, ...p}) => (
  <Wrap {...p} w={400} h={300}>
    <path pathLength={1} strokeDasharray={1} strokeDashoffset={1 - progress} strokeWidth={3}
      d="M20 150 L120 40 L260 90 L380 30 L330 200 L180 270 L60 230 L150 120 L300 160 L240 40 L90 180 L370 260 L390 120 L200 20 L40 90 L230 230 L350 80 L110 270 L20 150" />
  </Wrap>
);

export const Desk: React.FC<I> = (p) => (
  <Wrap {...p} w={320} h={170}>
    <rect x={5} y={20} width={310} height={145} rx={6} />
    <line x1={5} y1={50} x2={315} y2={50} />
    <path d="M240 18 Q260 -10 280 18 Z" fill="#fff" /><line x1={260} y1={-6} x2={260} y2={-12} />
    <text x={160} y={115} fontSize={34} textAnchor="middle" fill="#fff" stroke="none" fontWeight={800} letterSpacing={4}>RECEPTION</text>
  </Wrap>
);
