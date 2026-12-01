import {AbsoluteFill, Audio, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Background} from './components/Background';
import {clamp} from './components/anim';
import {SCENES, f} from './timeline';
import {Hook, Calls, Why} from './scenes/Problem';
import {Imagine, Reveal, NoCalls, Simpler, Website, EndCard} from './scenes/Solution';

// Quick fade in/out around every scene.
export const Fade: React.FC<{children: React.ReactNode}> = ({children}) => {
  const fr = useCurrentFrame();
  const {durationInFrames: d} = useVideoConfig();
  const o = interpolate(fr, [0, 6, d - 6, d], [0, 1, 1, 0], clamp);
  return <AbsoluteFill style={{opacity: o}}>{children}</AbsoluteFill>;
};

const MAP: Record<keyof typeof SCENES, React.FC> = {hook: Hook, calls: Calls, why: Why, imagine: Imagine, reveal: Reveal, noCalls: NoCalls, simpler: Simpler, website: Website, end: EndCard};

export const Promo: React.FC = () => (
  <AbsoluteFill>
    <Background />
    {(Object.keys(SCENES) as (keyof typeof SCENES)[]).map((k) => {
      const [a, b] = SCENES[k];
      const S = MAP[k];
      return <Sequence key={k} name={k} from={f(a)} durationInFrames={f(b) - f(a)}><Fade><S /></Fade></Sequence>;
    })}
    <Audio src={staticFile('narration.wav')} />
  </AbsoluteFill>
);
