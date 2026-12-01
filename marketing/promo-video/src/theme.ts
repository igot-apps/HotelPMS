// Shared look for all Hideout24 ads — colours match the Hideout24 app (frontend/tailwind.config.js).
export const C = {
  bg: '#050b14',      // deep slate navy (slate-900, darkened)
  glow: '#10b981',    // primary-500
  line: '#ffffff',
  dim: 'rgba(255,255,255,0.45)',
  accent: '#34d399',  // primary-400
  good: '#a7f3d0',    // primary-200 (free / success states)
  bad: '#ef4444',     // danger-500
  warn: '#f59e0b',    // warning-500 (pressure)
  brand: '#059669',   // primary-600 (main buttons)
};
export const FONT = '"Montserrat","Segoe UI",Arial,sans-serif';
export const glow = (c = C.glow, s = 1) =>
  `drop-shadow(0 0 ${6 * s}px ${c}) drop-shadow(0 0 ${18 * s}px ${c})`;
// TikTok safe area for 1080x1920 (UI overlays: top ~150, bottom ~420, right ~160).
export const SAFE = {top: 180, bottom: 440, left: 70, right: 170};
