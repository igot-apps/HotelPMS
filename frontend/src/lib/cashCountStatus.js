// One current cash count per person per day. Older counts stay in the history with a label.
// `status` comes from the API: current | corrected | cancelled | replaced.
const money = (value) => `GHS ${Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const isOldCount = (count) => count.status && count.status !== 'current';

export function countStatusLabel(count, formatTime) {
  if (count.status === 'corrected') return `Corrected to ${money(count.correctedTo)} at ${formatTime(count.cancelledAt)}${count.cancelledBy ? ` by ${count.cancelledBy}` : ''}`;
  if (count.status === 'cancelled') return `Cancelled ${formatTime(count.cancelledAt)}${count.cancelledBy ? ` by ${count.cancelledBy}` : ''} · not used`;
  if (count.status === 'replaced') return 'Replaced by a later count · not used';
  return '';
}
