import {interpolate, useCurrentFrame} from 'remotion';
import {C} from '../theme';
import {clamp, usePop} from '../components/anim';
import {Hotel, Person, Question, Clock, Tangle} from '../components/Icons';
import {Stat} from '../components/Stat';
import {Pill} from '../components/Pill';
import {CaptionTrack} from '../components/CaptionTrack';
import {PhoneFrame} from '../components/Frames';
import {at} from '../timeline';

const Road: React.FC<{y: number}> = ({y}) => (
  <div style={{position: 'absolute', top: y, left: 0, right: 0, borderTop: '4px dashed #fff8', filter: `drop-shadow(0 0 8px ${C.glow})`}} />
);

// 1. Guest travels all the way to the hotel just to ask.
export const Hook: React.FC = () => {
  const fr = useCurrentFrame();
  const q = at(2.75, 'hook');
  const walk = interpolate(fr, [0, q], [-60, 470], clamp);
  const bob = fr < q ? Math.abs(Math.sin(fr / 3)) * -14 : 0;
  const qp = usePop(q, 10);
  const zoom = interpolate(fr, [0, 20], [1.25, 1], {...clamp, easing: (t) => 1 - (1 - t) ** 3});
  return (
    <div style={{position: 'absolute', inset: 0, transform: `scale(${zoom})`}}>
      <Stat label="Distance travelled" to={48} suffix=" km" dur={q} />
      <Road y={1065} />
      <Hotel x={720} y={890} s={1} />
      <Pill text="Hotel" delay={4} style={{left: 720, top: 660}} />
      <Person x={walk} y={1000 + bob} s={1} />
      {fr >= q && <>
        <Question x={720} y={540} s={1.6 * qp} />
        <Pill text="Room available?" delay={q + 4} style={{left: 520, top: 1180, fontSize: 40}} />
      </>}
      <CaptionTrack items={[{at: 0, text: 'Travel *all the way*…'}, {at: q, text: '…just to ask if a room is *free?*'}]} />
    </div>
  );
};

// 2. Call for prices, call again to confirm.
export const Calls: React.FC = () => {
  const fr = useCurrentFrame();
  const c2 = at(7.37, 'calls');
  const ringing = (fr < 45 || (fr > c2 && fr < c2 + 45));
  const shake = ringing ? Math.sin(fr * 2.2) * 6 : 0;
  const second = fr >= c2;
  return (
    <>
      <Stat label="Calls made" to={0} value={second ? 2 : 1} />
      <PhoneFrame x={490} y={900} w={400} h={760} style={{transform: `rotate(${shake}deg)`}}>
        <div style={{textAlign: 'center', marginTop: 70, fontSize: 34, opacity: 0.7, letterSpacing: 3}}>CALLING</div>
        <div style={{textAlign: 'center', fontSize: 52, fontWeight: 900, marginTop: 10}}>The Hotel</div>
        <div style={{margin: '80px auto 0', width: 160, height: 160, borderRadius: 80, border: '5px solid #fff',
          boxShadow: `0 0 ${20 + Math.sin(fr / 4) * 15}px ${C.glow}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 80}}>📞</div>
        <div style={{textAlign: 'center', marginTop: 60, fontSize: 36, opacity: 0.6}}>0:{String(Math.floor((second ? fr - c2 : fr) / 30)).padStart(2, '0')}</div>
      </PhoneFrame>
      <Pill text={second ? 'Booked? Call again' : 'How much?'} delay={second ? c2 : 2} key={second ? 'b' : 'a'} style={{left: 490, top: 470}} />
      <CaptionTrack items={[{at: 0, text: 'Call to check *prices*.'}, {at: c2, text: 'Call *again* to confirm.'}]} />
    </>
  );
};

// 3. Why make them go through all that?
export const Why: React.FC = () => {
  const fr = useCurrentFrame();
  return (
    <>
      <Stat label="Time wasted" to={3} suffix=" hrs" dur={40} />
      <Tangle x={490} y={850} s={1.9} progress={interpolate(fr, [0, 40], [0, 1], clamp)} />
      <Clock x={800} y={560} s={0.8} speed={40} />
      <Person x={490} y={860} s={1.1} fill={C.accent} />
      <CaptionTrack items={[{at: 0, text: 'Why put guests *through all that?*'}]} />
    </>
  );
};
