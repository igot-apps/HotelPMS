import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {C} from '../theme';
// Dark backdrop with a slowly breathing purple glow.
export const Background: React.FC<{tint?: string}> = ({tint = C.glow}) => {
  const f = useCurrentFrame();
  const r = 55 + Math.sin(f / 40) * 5;
  return (
    <AbsoluteFill style={{background: `radial-gradient(circle at 50% 45%, ${tint}55 0%, ${C.bg} ${r}%)`, backgroundColor: C.bg}} />
  );
};
