import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { sendPhoneCode, verifyPhoneCode } from '../../api/phoneVerification';

// Optional: text the guest a 6-digit code to confirm the number is theirs. Never blocks the booking.
export default function PhoneSmsVerify({ phone }) {
  const [state, setState] = useState(null); // { phone, challengeId, simulatedCode, verified }
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const current = state?.phone === phone ? state : null;

  if (!/^0\d{9}$/.test(phone)) return null;

  const send = async () => {
    setBusy(true);
    try {
      const { data } = await sendPhoneCode(phone);
      setState({ phone, ...data.data, verified: false });
      setCode('');
      toast.success(data.data.mode === 'live' ? 'Code sent by SMS.' : 'SMS is in test mode: code shown below.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not send the code.');
    } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true);
    try {
      await verifyPhoneCode(current.challengeId, code);
      setState({ ...current, verified: true });
      toast.success('Phone number verified.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not check the code.');
    } finally { setBusy(false); }
  };

  if (current?.verified) {
    return <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-success-700"><ShieldCheck size={14} /> Number verified by SMS</p>;
  }

  if (!current) {
    return (
      <button type="button" onClick={send} disabled={busy} className="mt-2 inline-flex min-h-10 items-center gap-1.5 text-xs font-semibold text-primary-700 hover:underline disabled:opacity-50">
        {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Verify number by SMS (optional)
      </button>
    );
  }

  return (
    <div className="mt-2 rounded-lg border border-border bg-surface p-3">
      <p className="text-xs text-text-muted">Enter the 6-digit code sent to {phone}. If a text arrives late, any code from the last 10 minutes works.{current.simulatedCode && <> Test code: <span className="font-mono font-semibold text-text">{current.simulatedCode}</span></>}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input type="text" inputMode="numeric" maxLength={6} value={code} aria-label="Verification code"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (code.length === 6) verify(); } }}
          placeholder="123456"
          className="w-28 rounded-lg border border-border bg-background px-3 py-2 font-mono text-sm text-text outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20" />
        <button type="button" onClick={verify} disabled={busy || code.length !== 6} className="btn-primary min-h-10 px-3 text-xs">
          {busy && <Loader2 size={14} className="animate-spin" />} Confirm
        </button>
        <button type="button" onClick={send} disabled={busy} className="min-h-10 px-1 text-xs font-semibold text-primary-700 hover:underline disabled:opacity-50">Resend</button>
        <button type="button" onClick={() => setState(null)} className="min-h-10 px-1 text-xs font-semibold text-text-muted hover:underline">Skip</button>
      </div>
    </div>
  );
}
