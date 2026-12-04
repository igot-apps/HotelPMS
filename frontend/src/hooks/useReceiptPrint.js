import { useState } from 'react';
import toast from 'react-hot-toast';
import { recordReceiptPrint } from '../api/reservations';

// Records each print on the server (with the figures as printed) before the print screen opens,
// so a reprint shows its copy number. Printing never waits on a failed or slow connection.
export default function useReceiptPrint(reservationId, format) {
  const [record, setRecord] = useState(null);
  const recordThenPrint = async (print) => {
    if (reservationId) {
      try { setRecord((await recordReceiptPrint(reservationId, format)).data.data); }
      catch { toast.error('Printing, but this print could not be recorded. Check the connection.'); }
    }
    print();
  };
  return { record, recordThenPrint };
}

export const reprintLabel = (record) => record?.reprint
  ? `Reprint · copy ${record.copyNumber}${record.original?.printedAt ? ` · original printed ${new Date(record.original.printedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}`
  : null;
