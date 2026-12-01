import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
export const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
// Spring 0→1 starting at `delay` frames.
export const usePop = (delay = 0, damping = 14) => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return spring({frame: f - delay, fps, config: {damping}});
};
export const useFade = (from: number, to: number) => interpolate(useCurrentFrame(), [from, to], [0, 1], clamp);
