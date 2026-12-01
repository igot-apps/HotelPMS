import {Composition} from 'remotion';
import {Promo} from './Video';
import {FullyBooked, B_TOTAL} from './fullyBooked/Video';
import {FPS, TOTAL} from './timeline';

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Hideout24Promo" component={Promo} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
    <Composition id="Hideout24FullyBooked" component={FullyBooked} durationInFrames={B_TOTAL} fps={FPS} width={1080} height={1920} />
  </>
);
