import { Banknote, CreditCard, Smartphone } from 'lucide-react';

// How the guest paid. Nothing is chosen at the start, so the desk must tap one every time:
// a pre-selected "Cash" was the usual cause of MoMo and card payments being recorded as cash.
export const PAYMENT_METHODS = [
  { value: 'Cash', label: 'Cash', icon: Banknote },
  { value: 'MobileMoney', label: 'Mobile Money', icon: Smartphone },
  { value: 'Card', label: 'Card', icon: CreditCard },
];
export const methodLabel = (value) => PAYMENT_METHODS.find((m) => m.value === value)?.label || value || '';
// Only Mobile Money and card payments have a transaction reference; it stays optional.
export const takesReference = (value) => value === 'MobileMoney' || value === 'Card';
export const referenceHint = (value) => (value === 'MobileMoney' ? 'Transaction ID from the MoMo message' : 'Reference on the card slip');

export default function PaymentMethodPicker({ value, onChange, label = 'How did the guest pay?', compact = false, disabled = false }) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className={compact ? 'mb-1 text-xs font-semibold text-text-muted' : 'mb-1.5 text-sm font-semibold text-text'}>{label} <span className="text-danger-600">*</span></legend>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
        {PAYMENT_METHODS.map(({ value: method, label: name, icon: Icon }) => {
          const chosen = value === method;
          return (
            <button key={method} type="button" role="radio" aria-checked={chosen} onClick={() => onChange(method)}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-xs font-semibold transition sm:text-sm ${chosen ? 'border-primary-600 bg-primary-50 text-primary-700 ring-2 ring-primary-500/20' : 'border-border bg-background text-text hover:bg-secondary-50'}`}>
              <Icon size={18} aria-hidden="true" />
              <span className="text-center leading-tight">{name}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
