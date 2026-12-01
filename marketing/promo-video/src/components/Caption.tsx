import {C, FONT, SAFE} from '../theme';
import {usePop} from './anim';
// Short punchy caption in the lower safe zone. Wrap words in *stars* to highlight.
export const Caption: React.FC<{text: string; delay?: number; y?: number}> = ({text, delay = 0, y = 1920 - SAFE.bottom - 60}) => {
  const p = usePop(delay, 16);
  const parts = text.split('*');
  return (
    <div style={{position: 'absolute', top: y, left: SAFE.left, right: SAFE.right, textAlign: 'center', fontFamily: FONT,
      fontWeight: 900, fontSize: 68, lineHeight: 1.15, color: '#fff', opacity: p, transform: `translateY(${(1 - p) * 40}px)`,
      textShadow: `0 0 24px ${C.glow}, 0 4px 0 #000`}}>
      {parts.map((s, i) => <span key={i} style={{color: i % 2 ? C.accent : '#fff'}}>{s}</span>)}
    </div>
  );
};
