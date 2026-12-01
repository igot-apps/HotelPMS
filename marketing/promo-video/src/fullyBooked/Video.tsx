// Variation B: "Fully booked — who do you call?" Caption-led story aimed at hotel owners.
import {AbsoluteFill, Sequence, interpolate, useCurrentFrame} from 'remotion';
import {C} from '../theme';
import {clamp, usePop} from '../components/anim';
import {Background} from '../components/Background';
import {Hotel, Person, Question, Clock, Desk, Cross, Check} from '../components/Icons';
import {Stat} from '../components/Stat';
import {Pill} from '../components/Pill';
import {CaptionTrack} from '../components/CaptionTrack';
import {PhoneFrame, Btn} from '../components/Frames';
import {Bubble, NoteList, LogoBurst, BrandEnd} from '../components/Story';
import {Fade} from '../Video';

const s = (sec: number) => Math.round(sec * 30);
const Road: React.FC<{y: number}> = ({y}) => (
  <div style={{position: 'absolute', top: y, left: 0, right: 0, borderTop: '4px dashed #fff8', filter: `drop-shadow(0 0 8px ${C.glow})`}} />
);

// 1. Hook: a room just became free — who do you call?
const Hook: React.FC = () => {
  const fr = useCurrentFrame();
  const zoom = interpolate(fr, [0, 25], [1.3, 1], {...clamp, easing: (t) => 1 - (1 - t) ** 3});
  const q = usePop(s(1.6), 9);
  const blink = fr > 18 && Math.floor(fr / 8) % 2 === 0;
  return (
    <div style={{position: 'absolute', inset: 0, transform: `scale(${zoom})`}}>
      <Hotel x={490} y={880} s={1.45} lit={9} litColor="#334155" free={fr > 18 ? 4 : -1} />
      <Pill text="Room 204 is free" delay={20} color={blink ? C.good : '#fff'} style={{left: 490, top: 560}} />
      <Question x={810} y={470} s={1.5 * q} />
      <Question x={180} y={520} s={1.1 * q} />
      <CaptionTrack items={[{at: 0, text: 'Hotel owners…'}, {at: s(1.2), text: 'A room just became free. *Who do you call?*'}]} />
    </div>
  );
};

// 2. Rewind.
const Rewind: React.FC = () => {
  const fr = useCurrentFrame();
  return (
    <>
      <div style={{position: 'absolute', inset: 0, background: `repeating-linear-gradient(0deg, #ffffff08 0 4px, transparent 4px ${10 + (fr % 6)}px)`}} />
      <Clock x={490} y={860} s={2.2} speed={-45} />
      <Pill text="⏪  Rewind" delay={0} style={{left: 490, top: 1140, fontSize: 46}} />
      <CaptionTrack items={[{at: 0, text: "Let's rewind."}]} />
    </>
  );
};

// 3. Guest arrives: fully booked.
const Full: React.FC = () => {
  const fr = useCurrentFrame();
  const walk = interpolate(fr, [0, 45], [-60, 450], clamp);
  const bob = fr < 45 ? Math.abs(Math.sin(fr / 3)) * -14 : 0;
  const stamp = usePop(50, 8);
  return (
    <>
      <Road y={1065} />
      <Hotel x={730} y={890} s={1} lit={9} litColor="#334155" />
      <Person x={walk} y={1000 + bob} />
      <div style={{position: 'absolute', left: 730, top: 600, transform: `translate(-50%,-50%) rotate(-8deg) scale(${2 - stamp})`, opacity: stamp,
        border: `6px solid ${C.bad}`, color: C.bad, fontWeight: 900, fontSize: 58, padding: '8px 22px', borderRadius: 14, letterSpacing: 3,
        fontFamily: 'inherit', textShadow: `0 0 20px ${C.bad}`, boxShadow: `0 0 30px ${C.bad}`, whiteSpace: 'nowrap'}}>FULLY BOOKED</div>
      <CaptionTrack items={[{at: 0, text: 'A guest walks in…'}, {at: 50, text: '*Fully booked.*'}]} />
    </>
  );
};

// Reception interior shared by the next two scenes.
const Reception: React.FC<{guests: number; listFrom: number}> = ({guests, listFrom}) => {
  const fr = useCurrentFrame();
  return (
    <>
      <Person x={760} y={890} fill={C.accent} />
      <Desk x={760} y={1010} s={0.95} />
      {Array.from({length: Math.floor(guests)}).map((_, i) => {
        const born = i === 0 ? 0 : 14 * i;
        const x = interpolate(fr - born, [0, 14], [-80, 540 - i * 78], clamp);
        return <Person key={i} x={x} y={1000} s={0.9} fill={i === 0 ? '#fff' : '#ffffffcc'} />;
      })}
      <div style={{position: 'absolute', top: 1065, left: 0, right: 0, borderTop: '4px solid #fff6'}} />
      <Sequence from={listFrom} layout="none"><NoteList x={720} y={250} count={Math.min(guests, 12)} /></Sequence>
    </>
  );
};

// 4. "Call me when a room is free."
const CallMe: React.FC = () => (
  <>
    <Reception guests={1} listFrom={s(2.2)} />
    <Bubble x={440} y={890} text="Call me when a room is free!" delay={8} w={400} />
    <CaptionTrack items={[{at: 0, text: '“Call me when a room is free.”'}, {at: s(2.2), text: 'The receptionist *writes it down.*'}]} />
  </>
);

// 5. More guests, same promise.
const Queue: React.FC = () => {
  const fr = useCurrentFrame();
  const n = interpolate(fr, [0, s(4.5)], [1, 12], clamp);
  const shown = Math.min(7, n);
  const last = Math.floor(shown) - 1;
  return (
    <>
      <Stat label="Waiting list" to={0} value={Math.floor(n)} />
      <Reception guests={shown} listFrom={0} />
      {last > 0 && <Bubble key={last} x={Math.max(240, 540 - last * 78)} y={890} text="Call me too!" delay={14 * last + 6} w={260} size={32} out={14 * last + 20} />}
      <CaptionTrack items={[{at: 0, text: 'Then another guest…'}, {at: s(2.4), text: 'And another. *Same promise.*'}]} />
    </>
  );
};

// 6. Guests keep calling to check.
const CallBack: React.FC = () => {
  const fr = useCurrentFrame();
  const spots = [[260, 790], [720, 770], [260, 1190], [720, 1170]];
  return (
    <>
      <Stat label="Calls today" to={37} dur={s(3)} />
      {spots.map(([x, y], i) => {
        const d = i * 12;
        const shake = fr > d && fr < d + 40 ? Math.sin(fr * 2.2) * 6 : 0;
        return (
          <div key={i}>
            <PhoneFrame x={x} y={y} w={170} h={300} style={{transform: `rotate(${shake}deg)`}}><div style={{fontSize: 70, textAlign: 'center', marginTop: 50}}>📞</div></PhoneFrame>
            <Bubble x={x} y={y - 160} text="Any room yet?" delay={d + 6} w={300} size={32} />
          </div>
        );
      })}
      <CaptionTrack items={[{at: 0, text: 'They keep calling *to check.*'}]} />
    </>
  );
};

// 7. Room is free — the messy list. Who came first?
const Free: React.FC = () => {
  const fr = useCurrentFrame();
  const q = s(1.6);
  const strike = (i: number) => interpolate(fr, [q + i * 8, q + i * 8 + 8], [0, 1], clamp);
  return (
    <>
      <Hotel x={250} y={900} s={0.75} lit={9} litColor="#334155" free={4} />
      <Pill text="Room free" delay={0} color={C.good} style={{left: 250, top: 720, fontSize: 30}} />
      <NoteList x={660} y={560} count={12} max={8} mark title="12 guests waiting" />
      {[0, 1, 2].map(i => (
        <div key={i} style={{position: 'absolute', left: 500, top: 660 + i * 86, width: 320 * strike(i), height: 6, background: C.bad, transform: `rotate(${i % 2 ? 4 : -5}deg)`, borderRadius: 3}} />
      ))}
      {['1st?', '2nd?', '3rd?'].map((t, i) => (
        <Pill key={t} text={t} delay={q + 6 + i * 8} color={C.warn} style={{left: 160 + i * 150, top: 1180, fontSize: 38}} />
      ))}
      <CaptionTrack items={[{at: 0, text: 'Finally… *a room is free.*'}, {at: q, text: 'But who came *first? Second? Third?*'}]} />
    </>
  );
};

// 7b. Everyone claims to be first — pressure on the receptionist.
const Pressure: React.FC = () => {
  const fr = useCurrentFrame();
  const shake = Math.sin(fr * 1.7) * interpolate(fr, [0, s(3)], [1, 6], clamp);
  const claims: [number, number, string][] = [[230, 760, 'I was here first!'], [740, 640, 'No, it was me!'], [250, 1180, 'It’s my turn!'], [760, 1160, 'You promised me!']];
  return (
    <>
      <Stat label="Receptionist stress" to={100} suffix="%" dur={s(3.5)} color={C.warn} />
      <div style={{position: 'absolute', inset: 0, transform: `translateX(${shake}px)`}}>
        <Person x={490} y={900} fill={C.accent} />
        <Desk x={490} y={1020} s={0.95} />
      </div>
      {[[150, 1000], [830, 990]].map(([x, y], i) => <Person key={i} x={x} y={y} s={0.8} fill="#ffffffcc" />)}
      {claims.map(([x, y, t], i) => <Bubble key={i} x={x} y={y} text={t} delay={6 + i * 12} w={330} size={32} />)}
      {[0, 1, 2].map(i => {
        const p = usePop(20 + i * 10);
        return <div key={i} style={{position: 'absolute', left: 380 + i * 90, top: 450 + Math.sin(fr / 2 + i) * 8, fontSize: 60, opacity: p, transform: `scale(${p}) rotate(${Math.sin(fr * 2 + i) * 15}deg)`}}>📞</div>;
      })}
      <CaptionTrack items={[{at: 0, text: 'Everyone says *“I was here first!”*'}, {at: s(2.6), text: 'All that pressure lands on *your receptionist.*'}]} />
    </>
  );
};

// 7c. Call the wrong guest — others feel cheated.
const Wrong: React.FC = () => {
  const fr = useCurrentFrame();
  const angry = fr > 25;
  return (
    <>
      <Road y={1065} />
      {[0, 1, 2, 3].map(i => {
        const chosen = i === 2;
        return <Person key={i} x={180 + i * 200} y={1000} fill={chosen ? C.accent : angry ? C.bad : '#fff'} />;
      })}
      <Pill text="📞 You got the room!" delay={8} color={C.good} style={{left: 580, top: 780, fontSize: 32}} />
      <Bubble x={200} y={900} text="Not fair!" delay={28} w={220} size={34} />
      <Bubble x={420} y={680} text="I came first!" delay={36} w={260} size={34} />
      <Bubble x={780} y={900} text="Unbelievable!" delay={44} w={280} size={34} />
      <CaptionTrack items={[{at: 0, text: 'Call the wrong guest…'}, {at: 25, text: 'And the others *feel cheated.*'}]} />
    </>
  );
};

// 8. Guests booked elsewhere.
const Lost: React.FC = () => {
  const fr = useCurrentFrame();
  return (
    <>
      <Stat label="Guests lost" to={9} dur={s(3)} color={C.bad} />
      <Road y={1065} />
      <Hotel x={170} y={930} s={0.6} lit={9} litColor="#334155" />
      <Pill text="Other hotel" delay={4} style={{left: 170, top: 790, fontSize: 26}} />
      {Array.from({length: 5}).map((_, i) => {
        const d = i * 10;
        const x = interpolate(fr - d, [0, 60], [480 + i * 90, 170], clamp);
        const o = interpolate(fr - d, [45, 60], [1, 0], clamp);
        const bob = Math.abs(Math.sin((fr + i * 5) / 3)) * -12;
        return <Person key={i} x={x} y={1000 + bob} s={0.9} o={o} />;
      })}
      <CaptionTrack items={[{at: 0, text: 'Call too late…'}, {at: s(1.6), text: "They've *booked elsewhere.*"}]} />
    </>
  );
};

// 9. Reveal.
const Reveal: React.FC = () => <LogoBurst pill="There's a better way" pillAt={30} />;

// 10. Guests see free rooms live and book instantly.
const Live: React.FC = () => {
  const fr = useCurrentFrame();
  const enter = usePop(0, 12);
  const notif = usePop(s(1.2), 12);
  const bk = s(3.6);
  const press = interpolate(fr, [bk, bk + 5, bk + 10], [0, 1, 0], clamp);
  const booked = fr > bk + 8;
  const owner = usePop(bk + 25, 12);
  const glow = 20 + Math.sin(fr / 5) * 12;
  return (
    <>
      <PhoneFrame x={490} y={860} w={460} h={760} style={{transform: `translateY(${(1 - enter) * 900}px)`}}>
        <div style={{fontSize: 26, letterSpacing: 4, opacity: 0.7}}>YOUR HOTEL</div>
        <div style={{fontSize: 44, fontWeight: 900, marginBottom: 24}}>Rooms</div>
        {[['Room 101', false], ['Room 204', true], ['Room 305', false]].map(([r, free]) => (
          <div key={r as string} style={{padding: 18, marginBottom: 16, borderRadius: 18, border: `3px solid ${free && fr > s(1.2) ? C.good : '#fff4'}`,
            boxShadow: free && fr > s(1.2) ? `0 0 ${glow}px ${C.good}` : 'none', display: 'flex', justifyContent: 'space-between', fontSize: 30, fontWeight: 800}}>
            <span>{r}</span><span style={{color: free && fr > s(1.2) ? C.good : '#fff6'}}>{free && fr > s(1.2) ? (booked ? 'Booked ✓' : 'Available') : 'Taken'}</span>
          </div>
        ))}
        <div style={{marginTop: 30}}><Btn text={booked ? 'BOOKED ✓' : 'BOOK ROOM 204'} pressed={press} color={booked ? C.good : C.accent} size={38} /></div>
      </PhoneFrame>
      <div style={{position: 'absolute', left: 290, width: 400, top: 330, transform: `translateY(${(1 - notif) * -80}px)`, opacity: notif, background: '#fff', color: C.bg,
        borderRadius: 22, padding: '16px 22px', fontWeight: 800, fontSize: 30, boxShadow: `0 0 30px ${C.good}`}}>🔔 Room 204 just opened up</div>
      <div style={{position: 'absolute', left: 230, width: 520, top: 1275, opacity: owner, transform: `scale(${owner})`, background: C.good, color: C.bg, textAlign: 'center',
        borderRadius: 22, padding: '14px 22px', fontWeight: 900, fontSize: 32}}>💰 New booking · Room 204</div>
      <CaptionTrack items={[{at: 0, text: 'With *Hideout24*…'}, {at: s(1.2), text: 'Guests see free rooms *the moment they open.*'}, {at: bk, text: 'And book it *themselves.*'}]} />
    </>
  );
};

// 10b. First to book gets the room — fair for everyone.
const Fair: React.FC = () => {
  const fr = useCurrentFrame();
  const win = fr > 22;
  return (
    <>
      <Pill text="First to book gets it" delay={0} style={{left: 490, top: 480, fontSize: 40}} />
      {[0, 1, 2].map(i => {
        const first = i === 0;
        const done = win && (first || fr > 34);
        return (
          <PhoneFrame key={i} x={210 + i * 280} y={850} w={230} h={420} style={{opacity: usePop(i * 5)}}>
            <div style={{fontSize: 24, opacity: 0.7, marginTop: 20}}>Room 204</div>
            <div style={{marginTop: 70}}>
              <Btn text={done ? (first ? 'YOURS ✓' : 'TAKEN') : 'BOOK'} color={done ? (first ? C.good : '#475569') : C.accent} size={30}
                pressed={first ? interpolate(fr, [16, 20, 24], [0, 1, 0], clamp) : 0} />
            </div>
          </PhoneFrame>
        );
      })}
      <CaptionTrack items={[{at: 0, text: 'First to book *gets the room.*'}, {at: s(2), text: 'Fair. Simple. *No arguments.*'}]} />
    </>
  );
};

// 11. No paper lists, no pressure, no missed guests.
const NoList: React.FC = () => {
  const rows: [string, boolean][] = [['NO PAPER LISTS', false], ['NO STAFF PRESSURE', false], ['NO MISSED GUESTS', true]];
  return (
    <>
      {rows.map(([t, ok], i) => {
        const p = usePop(6 + i * s(1.1), 10);
        const y = 640 + i * 230;
        return (
          <div key={t}>
            {ok ? <Check x={230} y={y} s={1.1 * p} /> : <Cross x={230} y={y} s={1.1 * p} />}
            <div style={{position: 'absolute', left: 340, top: y - 34, fontWeight: 900, fontSize: 56, color: ok ? C.good : '#fff', opacity: p, whiteSpace: 'nowrap'}}>{t}</div>
          </div>
        );
      })}
      <CaptionTrack items={[{at: 0, text: 'Less stress. *More bookings.*'}]} />
    </>
  );
};

const End: React.FC = () => (
  <>
    <BrandEnd phone="054 088 3880" tagline="Never miss a booking again." tagAt={12} callAt={30} cta="Got questions? Let's talk" />
    <CaptionTrack items={[{at: 45, text: 'We’re happy to *answer any question.*'}]} />
  </>
);

// Scene order and lengths (seconds). Edit here to re-time.
export const B_SCENES: [React.FC, number][] = [
  [Hook, 4], [Rewind, 1.6], [Full, 3.6], [CallMe, 4.5], [Queue, 5.5], [CallBack, 3.8], [Free, 4.4],
  [Pressure, 5.5], [Wrong, 3.6], [Lost, 3.8], [Reveal, 2.6], [Live, 7], [Fair, 4], [NoList, 4.2], [End, 7],
];
export const B_TOTAL = B_SCENES.reduce((a, [, d]) => a + s(d), 0);

export const FullyBooked: React.FC = () => {
  let from = 0;
  return (
    <AbsoluteFill style={{fontFamily: '"Montserrat","Segoe UI",Arial,sans-serif'}}>
      <Background />
      {B_SCENES.map(([S, d], i) => {
        const el = <Sequence key={i} name={S.name || `scene${i}`} from={from} durationInFrames={s(d)}><Fade><S /></Fade></Sequence>;
        from += s(d);
        return el;
      })}
    </AbsoluteFill>
  );
};
