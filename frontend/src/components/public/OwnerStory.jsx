import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, RotateCcw } from 'lucide-react';

// `at` is the second in the video where each part starts.
const lostAt = [
  { at: 7.4, title: 'All rooms are taken', copy: 'A guest walks in and leaves a phone number.' },
  { at: 15.2, title: '“We will call you”', copy: 'Another guest comes, then another. Same promise.' },
  { at: 24.7, title: 'A room opens up', copy: 'Reception is busy, or forgets to call.' },
  { at: 29.2, title: 'Booked somewhere else', copy: 'Your room stays empty and the money is gone.' },
];
const wonAt = [
  { at: 39, title: 'Guests check and book online', copy: 'From anywhere, the moment a room becomes available.' },
  { at: 47.2, title: 'No call-back list', copy: 'Less pressure on reception, nothing to forget.' },
  { at: 55.4, title: 'More from the rooms you have', copy: 'Easier for guests, lighter for staff.' },
];
const chapters = [...lostAt, ...wonAt];
const SOLVED_AT = 39;

const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// The intro video beside a front-desk call-back list. The list follows the video, and each line jumps to its scene.
export default function OwnerStory() {
  const videoRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [time, setTime] = useState(0);
  const solved = started && time >= SOLVED_AT;
  const active = started ? chapters.findLastIndex(chapter => time >= chapter.at) : -1;

  const playFrom = seconds => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    setEnded(false);
    setTime(seconds);
    const seek = () => { video.currentTime = seconds; };
    if (video.readyState >= 1) seek();
    else if (seconds > 0) video.addEventListener('loadedmetadata', seek, { once: true });
    // A list line can sit below the video on a phone, so bring the video back into view.
    const box = video.getBoundingClientRect();
    if (box.top < 72 || box.bottom > window.innerHeight) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      video.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    }
    video.play().catch(() => {});
  };

  const line = (chapter, index) => {
    const isActive = active === index;
    const isLost = index < lostAt.length;
    return (
      <li key={chapter.at}>
        <button type="button" onClick={() => playFrom(chapter.at)} aria-label={`Play from ${clock(chapter.at)}: ${chapter.title}`} aria-current={isActive ? 'step' : undefined}
          className={`flex w-full gap-4 border-l-[3px] py-2.5 pl-4 pr-2 text-left transition hover:bg-[#0c2a21]/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--leaf)] ${isActive ? (isLost ? 'border-[var(--clay)] bg-[#0c2a21]/5' : 'border-[var(--leaf)] bg-[#047857]/10') : 'border-transparent'}`}>
          <span className={`lp-mono pt-1 text-[11px] font-semibold ${isLost ? 'text-[var(--clay)]' : 'text-[var(--leaf)]'}`}>{clock(chapter.at)}</span>
          <span className="min-w-0">
            <span className="relative inline-block font-bold leading-6">{chapter.title}{isLost && <i className="lp-strike" aria-hidden="true" />}</span>
            <span className="block text-sm leading-6 text-[var(--ink-soft)]">{chapter.copy}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <section id="story" className="scroll-mt-16 border-b border-[#0c2a21]/10 bg-[var(--paper-2)]">
      <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 md:py-28">
        <div className="lp-reveal max-w-3xl">
          <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">For hotel &amp; guest house owners</p>
          <h2 className="lp-serif mt-3 text-4xl font-semibold leading-[1.08] sm:text-5xl">How many bookings are you losing without even knowing?</h2>
          <p className="mt-5 text-lg leading-8 text-[var(--ink-soft)]">Watch what happens to a call-back list, in 75 seconds. Tap any line to jump to that moment.</p>
        </div>

        <div className="mt-12 grid gap-8 lg:grid-cols-[1.45fr_1fr] lg:items-center lg:gap-10">
          <div className="lp-reveal min-w-0">
            <div className="lp-frame">
              <div className="lp-frame-bar"><i /><i /><i /><span>The room nobody called about</span><span className="lp-mono !ml-auto">{started ? clock(time) : '1:15'}</span></div>
              <div className="relative aspect-video bg-[var(--ink)]">
                <video ref={videoRef} className="h-full w-full" src="/videos/hotel-owner-story.mp4" poster="/images/hotel-owner-story.webp" preload="none" playsInline controls={started && !ended}
                  aria-label="Animated story: how hotels lose bookings to forgotten call-backs, and how HideOut24 helps"
                  onPlay={() => { setStarted(true); setEnded(false); }} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} onEnded={() => setEnded(true)} />
                {!started && (
                  <button type="button" onClick={() => playFrom(0)} aria-label="Play the 75-second story" className="group absolute inset-0 flex items-end bg-[#0c2a21]/20 p-4 transition hover:bg-[#0c2a21]/30 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-emerald-300 sm:p-6">
                    <span className="inline-flex min-h-12 items-center gap-3 rounded-full bg-[var(--ink)] px-6 py-3 font-bold text-white transition group-hover:bg-[var(--leaf)]"><Play size={18} fill="currentColor" /> Watch the story</span>
                  </button>
                )}
                {ended && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0c2a21]/90 p-4 text-center text-white sm:gap-5">
                    <p className="lp-serif max-w-md text-xl font-semibold leading-tight sm:text-4xl">Don’t let an available room become a lost opportunity.</p>
                    <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
                      <Link to="/register-your-hotel" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-bold text-[var(--ink)] transition hover:bg-[var(--paper)] sm:text-base">Start free trial <ArrowRight size={18} /></Link>
                      <button type="button" onClick={() => playFrom(0)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/40 px-5 py-2 text-sm font-semibold transition hover:bg-white/10 sm:text-base"><RotateCcw size={16} /> Replay</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lp-reveal min-w-0" style={{ transitionDelay: '120ms' }}>
            <div className="lp-receipt rounded-t-xl px-4 pb-6 pt-6 shadow-[0_30px_60px_-25px_rgba(12,42,33,.45)] sm:px-6">
              <div className="flex min-h-9 items-center justify-between gap-3 px-2">
                <p className="lp-mono text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Front desk · call-back list</p>
                {solved && <span className="lp-stamp lp-mono shrink-0 rounded-md border-2 border-emerald-700 px-2 py-0.5 text-xs font-bold uppercase text-emerald-700">Not needed</span>}
              </div>
              <ol className={`lp-swap mt-2 ${solved ? 'is-in' : ''}`}>{lostAt.map((chapter, index) => line(chapter, index))}</ol>
              <p className="lp-mono mb-1 mt-4 border-t border-dashed border-[#0c2a21]/25 px-2 pt-4 text-[11px] font-semibold uppercase text-[var(--leaf)]">With HideOut24</p>
              <ol>{wonAt.map((chapter, index) => line(chapter, lostAt.length + index))}</ol>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
