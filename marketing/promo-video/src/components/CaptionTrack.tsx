import {useCurrentFrame, Sequence} from 'remotion';
import {Caption} from './Caption';
// Shows one caption at a time; `at` is in local frames.
export const CaptionTrack: React.FC<{items: {at: number; text: string}[]}> = ({items}) => {
  useCurrentFrame();
  return <>{items.map((c, i) => {
    const end = items[i + 1]?.at;
    return <Sequence key={i} from={c.at} durationInFrames={end ? end - c.at : undefined} layout="none"><Caption text={c.text} /></Sequence>;
  })}</>;
};
