import {interpolate, useCurrentFrame} from 'remotion';
import {C, FONT} from '../theme';
import {clamp, usePop} from '../components/anim';
import {Hotel, Car, Cross, Check} from '../components/Icons';
import {Stat} from '../components/Stat';
import {Pill} from '../components/Pill';
import {Logo} from '../components/Logo';
import {CaptionTrack} from '../components/CaptionTrack';
import {PhoneFrame, BrowserFrame, Btn} from '../components/Frames';
import {at} from '../timeline';

const ROOMS = [['Deluxe Room', '₵450'], ['Executive Suite', '₵780'], ['Standard Room', '₵320'], ['Family Room', '₵600']];
const RoomCard: React.FC<{name: string; price: string; delay: number; hi?: boolean}> = ({name, price, delay, hi}) => {
  const p = usePop(delay);
  return (
    <div style={{display: 'flex', alignItems: 'center', gap: 14, padding: 14, marginBottom: 16, borderRadius: 18, border: `3px solid ${hi ? C.accent : '#fff5'}`,
      background: hi ? `${C.glow}44` : 'transparent', opacity: p, transform: `translateX(${(1 - p) * 120}px)`}}>
      <div style={{width: 64, height: 64, borderRadius: 12, flexShrink: 0, background: `linear-gradient(135deg, ${C.glow}, #064e3b)`, fontSize: 38, textAlign: 'center', lineHeight: '64px'}}>🛏️</div>
      <div style={{flex: 1, minWidth: 0}}><div style={{fontSize: 28, fontWeight: 800, whiteSpace: 'nowrap'}}>{name}</div><div style={{fontSize: 26, color: C.good}}>● Available</div></div>
      <div style={{fontSize: 30, fontWeight: 900}}>{price}</div>
    </div>
  );
};

// Mini calendar: free days, taken days, selected range.
const Cal: React.FC<{sel: number}> = ({sel}) => (
  <div style={{display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, marginTop: 10}}>
    {Array.from({length: 28}).map((_, i) => {
      const booked = [2, 3, 9, 16, 17, 24].includes(i);
      const inRange = i >= 11 && i < 11 + sel;
      return <div key={i} style={{height: 44, borderRadius: 10, fontSize: 22, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: inRange ? C.accent : 'transparent', color: inRange ? C.bg : booked ? '#fff4' : '#fff',
        border: `2px solid ${booked ? '#fff2' : inRange ? C.accent : C.good + '99'}`, textDecoration: booked ? 'line-through' : 'none'}}>{i + 1}</div>;
    })}
  </div>
);

// 4. Guests explore rooms, check availability, choose dates, book — on the phone.
export const Imagine: React.FC = () => {
  const fr = useCurrentFrame();
  const chk = at(16.27, 'imagine'), dts = at(17.84, 'imagine'), bk = at(18.8, 'imagine');
  const phase = fr < chk ? 0 : fr < dts ? 1 : fr < bk ? 2 : 3;
  const enter = usePop(0, 12);
  const scroll = interpolate(fr, [40, chk], [0, -60], clamp);
  const sel = Math.round(interpolate(fr, [dts, dts + 20], [0, 4], clamp));
  const press = interpolate(fr, [bk + 25, bk + 30, bk + 35], [0, 1, 0], clamp);
  const booked = fr > bk + 32;
  const tick = usePop(bk + 32, 9);
  const titles = ['Explore rooms', 'Check availability', 'Pick your dates', 'Book instantly'];
  return (
    <>
      <PhoneFrame x={490} y={900} w={460} h={860} style={{transform: `translateY(${(1 - enter) * 900}px)`}}>
        <div style={{fontSize: 26, letterSpacing: 4, opacity: 0.7}}>YOUR HOTEL</div>
        <div style={{fontSize: 44, fontWeight: 900, marginBottom: 18}}>{titles[phase]}</div>
        {phase === 0 && <div style={{transform: `translateY(${scroll}px)`}}>{ROOMS.map((r, i) => <RoomCard key={i} name={r[0]} price={r[1]} delay={8 + i * 12} />)}</div>}
        {phase >= 1 && <>
          <RoomCard name="Deluxe Room" price="₵450" delay={chk} hi />
          <div style={{display: 'flex', gap: 16, fontSize: 22, opacity: 0.8}}><span style={{color: C.good}}>■ Free</span><span style={{color: '#fff6'}}>■ Taken</span></div>
          <Cal sel={phase >= 2 ? sel : 0} />
          {phase >= 2 && <div style={{marginTop: 18, fontSize: 28, textAlign: 'center'}}>{sel > 0 ? `12 – ${11 + sel} Dec · ${sel} nights` : ''}</div>}
          {phase === 3 && <div style={{marginTop: 18}}><Btn text={booked ? 'BOOKED ✓' : 'BOOK NOW'} pressed={press} color={booked ? C.good : C.accent} /></div>}
        </>}
      </PhoneFrame>
      {booked && <Check x={740} y={500} s={1.3 * tick} />}
      <CaptionTrack items={[{at: 0, text: 'Imagine guests *exploring your rooms*…'}, {at: chk, text: 'Checking *availability*…'}, {at: dts, text: 'Choosing their *dates*…'}, {at: bk, text: 'Booking *from their phone.*'}]} />
    </>
  );
};

// 5. With Hideout24, that's possible!
export const Reveal: React.FC = () => {
  const fr = useCurrentFrame();
  const p = usePop(5, 10);
  const pos = at(23.38, 'reveal');
  return (
    <>
      <div style={{position: 'absolute', left: 490, top: 860, width: 0, height: 0, transform: `rotate(${fr * 0.6}deg)`}}>
        {Array.from({length: 14}).map((_, i) => (
          <div key={i} style={{position: 'absolute', width: 40, height: 1400, left: -20, top: -700, background: `linear-gradient(transparent, ${C.glow}66, transparent)`,
            transform: `rotate(${i * (180 / 14)}deg) scaleY(${p})`}} />
        ))}
      </div>
      {Array.from({length: 40}).map((_, i) => {
        const a = (i * 137.5) * Math.PI / 180, d = interpolate(fr, [5, 50], [0, 300 + (i % 7) * 60], clamp);
        return <div key={i} style={{position: 'absolute', left: 490 + Math.cos(a) * d, top: 860 + Math.sin(a) * d + fr * 1.5, width: 14, height: 6,
          background: i % 3 ? '#fff' : C.accent, transform: `rotate(${i * 40 + fr * 8}deg)`, opacity: interpolate(fr, [40, 90], [1, 0], clamp)}} />;
      })}
      <div style={{position: 'absolute', left: 490, top: 860, transform: `translate(-50%,-50%) scale(${p * 0.95})`}}><Logo /></div>
      <Pill text="That's possible!" delay={pos} style={{left: 490, top: 1080, fontSize: 46}} />
    </>
  );
};

// 6. No unnecessary calls. No unnecessary journeys.
const Row: React.FC<{y: number; delay: number; icon: React.ReactNode; label: string}> = ({y, delay, icon, label}) => {
  const p = usePop(delay);
  const x = usePop(delay + 10, 9);
  return (
    <div style={{position: 'absolute', inset: 0, opacity: p}}>
      {icon}
      <Cross x={580} y={y} s={1.2 * x} />
      <div style={{position: 'absolute', left: 680, top: y - 60, fontFamily: FONT, fontWeight: 900, fontSize: 56, color: '#fff', lineHeight: 1.05, opacity: x, width: 230}}>{label}</div>
    </div>
  );
};
export const NoCalls: React.FC = () => {
  const j = at(26.3, 'noCalls');
  return (
    <>
      <Stat label="Calls needed" to={0} value={0} color={C.good} />
      <Row y={760} delay={2} label="NO CALLS" icon={<PhoneFrame x={300} y={760} w={150} h={270}><div style={{fontSize: 70, textAlign: 'center', marginTop: 30}}>📞</div></PhoneFrame>} />
      <Row y={1110} delay={j} label="NO TRIPS" icon={<Car x={300} y={1110} s={1.1} />} />
      <CaptionTrack items={[{at: 0, text: 'No unnecessary *calls*.'}, {at: j, text: 'No unnecessary *journeys*.'}]} />
    </>
  );
};

// 7. Simpler, smarter — rooms filling up.
export const Simpler: React.FC = () => {
  const fr = useCurrentFrame();
  return (
    <>
      <Stat label="Direct bookings" to={27} dur={60} color={C.good} />
      <Hotel x={490} y={880} s={1.5} lit={Math.floor(interpolate(fr, [5, 55], [0, 9], clamp))} />
      <CaptionTrack items={[{at: 0, text: 'Simpler. *Smarter.*'}]} />
    </>
  );
};

// 8. As easy as visiting your website.
export const Website: React.FC = () => {
  const fr = useCurrentFrame();
  const p = usePop(0, 12);
  const cx = interpolate(fr, [10, 45], [800, 560], clamp), cy = interpolate(fr, [10, 45], [1250, 1075], clamp);
  const press = interpolate(fr, [48, 52, 56], [0, 1, 0], clamp);
  const done = fr > 55;
  return (
    <>
      <BrowserFrame x={490} y={880} w={820} h={640} url="www.yourhotel.com" style={{transform: `scale(${0.7 + p * 0.3})`, opacity: p}}>
        <div style={{height: 220, borderRadius: 16, background: `linear-gradient(135deg, ${C.glow}, #0f172a)`, display: 'flex', alignItems: 'flex-end', padding: 24, fontSize: 48, fontWeight: 900}}>Welcome</div>
        <div style={{display: 'flex', gap: 14, margin: '24px 0', fontSize: 28, opacity: 0.85}}>
          {['Rooms', 'Dates', 'Guests'].map(t => <div key={t} style={{flex: 1, border: '3px solid #fff5', borderRadius: 12, padding: '12px 16px'}}>{t}</div>)}
        </div>
        <Btn text={done ? 'BOOKED ✓' : 'BOOK NOW'} pressed={press} color={done ? C.good : C.accent} size={44} />
      </BrowserFrame>
      <svg width={70} height={90} viewBox="0 0 70 90" style={{position: 'absolute', left: cx, top: cy, filter: `drop-shadow(0 0 10px ${C.glow})`}}>
        <path d="M5 5 L5 75 L22 58 L35 85 L47 79 L34 53 L58 53 Z" fill="#fff" stroke={C.bg} strokeWidth={4} />
      </svg>
      <CaptionTrack items={[{at: 0, text: 'As easy as visiting *your website.*'}]} />
    </>
  );
};

// 9. End card: brand, tagline, phone number.
export const EndCard: React.FC = () => {
  const fr = useCurrentFrame();
  const call = at(34.79, 'end'), brand = at(39.58, 'end'), tag = at(40.95, 'end');
  const lp = usePop(0, 12), np = usePop(call, 12), tp = usePop(tag, 14);
  const pulse = fr > brand && fr < brand + 32 ? 1 + Math.sin(((fr - brand) / 32) * Math.PI) * 0.08 : 1;
  return (
    <>
      <div style={{position: 'absolute', left: 490, top: 560, transform: `translate(-50%,-50%) scale(${lp * 0.85 * pulse})`}}><Logo /></div>
      <div style={{position: 'absolute', left: 70, right: 170, top: 680, textAlign: 'center', fontFamily: FONT, fontSize: 52, fontWeight: 700, color: C.accent,
        opacity: tp, transform: `translateY(${(1 - tp) * 30}px)`, textShadow: `0 0 20px ${C.glow}`}}>A better booking experience.</div>
      <Pill text="Get started today" delay={2} style={{left: 490, top: 900, fontSize: 40}} />
      <div style={{position: 'absolute', left: 70, right: 170, top: 990, textAlign: 'center', fontFamily: FONT, color: '#fff', opacity: np, transform: `scale(${0.6 + np * 0.4})`}}>
        <div style={{fontSize: 40, letterSpacing: 6, opacity: 0.8}}>CALL US</div>
        <div style={{fontSize: 118, fontWeight: 900, letterSpacing: 2, textShadow: `0 0 30px ${C.glow}, 0 0 60px ${C.glow}`}}>054 088 3880</div>
      </div>
    </>
  );
};
