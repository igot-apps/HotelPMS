// Narration cue points (seconds, in public/narration.wav). Edit here to re-sync everything.
export const FPS = 30;
export const f = (sec: number) => Math.round(sec * FPS);
export const SCENES = {
  hook: [0, 4.85], calls: [4.85, 10.75], why: [10.75, 12.55], imagine: [12.55, 21.3], reveal: [21.3, 24.35],
  noCalls: [24.35, 28.15], simpler: [28.15, 30.45], website: [30.45, 33.65], end: [33.65, 45.15],
} as const;
export const CUE = {
  justToAsk: 2.75, call1: 4.92, call2: 7.37, explore: 12.64, check: 16.27, dates: 17.84, book: 18.8,
  withHideout: 21.48, possible: 23.38, noCalls: 24.42, noJourneys: 26.3, simpler: 28.22, website: 30.52,
  getStarted: 33.71, callUs: 34.79, brand: 39.58, tagline: 40.95,
};
export const TOTAL = f(45.15);
// Local frame of a cue inside a scene.
export const at = (cue: number, scene: keyof typeof SCENES) => f(cue - SCENES[scene][0]);
