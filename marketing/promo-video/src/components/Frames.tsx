import {C, FONT} from '../theme';
// HTML device frames so screens can hold any React content.
const box = (w: number, h: number, x: number, y: number, r: number): React.CSSProperties => ({
  position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: r, border: '5px solid #fff',
  boxShadow: `0 0 20px ${C.glow}, 0 0 60px ${C.glow}, inset 0 0 30px ${C.glow}55`, background: '#0d0a18', overflow: 'hidden', fontFamily: FONT, color: '#fff',
});
export const PhoneFrame: React.FC<{x: number; y: number; w?: number; h?: number; style?: React.CSSProperties; children?: React.ReactNode}> = ({x, y, w = 420, h = 820, style, children}) => (
  <div style={{...box(w, h, x, y, 56), ...style}}>
    <div style={{width: 110, height: 14, borderRadius: 8, background: '#fff', margin: '22px auto 18px', opacity: 0.8}} />
    <div style={{padding: '0 26px'}}>{children}</div>
  </div>
);
export const BrowserFrame: React.FC<{x: number; y: number; w?: number; h?: number; url: string; style?: React.CSSProperties; children?: React.ReactNode}> = ({x, y, w = 820, h = 620, url, style, children}) => (
  <div style={{...box(w, h, x, y, 24), ...style}}>
    <div style={{display: 'flex', alignItems: 'center', gap: 12, padding: '18px 22px', borderBottom: '3px solid #fff3'}}>
      {[0, 1, 2].map(i => <div key={i} style={{width: 18, height: 18, borderRadius: 9, border: '3px solid #fff'}} />)}
      <div style={{flex: 1, marginLeft: 16, padding: '8px 20px', borderRadius: 20, background: '#ffffff18', fontSize: 30}}>{url}</div>
    </div>
    <div style={{padding: 30}}>{children}</div>
  </div>
);
// Glowing button that "presses" when pressed=1.
export const Btn: React.FC<{text: string; pressed?: number; color?: string; size?: number}> = ({text, pressed = 0, color = C.accent, size = 40}) => (
  <div style={{background: color, color: C.bg, fontWeight: 900, fontSize: size, textAlign: 'center', padding: '18px 0', borderRadius: 18,
    transform: `scale(${1 - pressed * 0.08})`, boxShadow: `0 0 ${30 - pressed * 20}px ${color}`}}>{text}</div>
);
