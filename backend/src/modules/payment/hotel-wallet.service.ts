import { moolreMode, platformMoolreConfig } from './moolre.client';

// The hotel wallet is a ledger of what the platform owes each hotel. The Moolre balance is never used as a
// hotel's balance: it also holds subscription money and every other hotel's money.

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Records an online guest payment that landed in the PLATFORM wallet. Called inside the same transaction
 * that records the payment. Payments into a hotel's own Moolre wallet are never added.
 */
export async function creditGuestPayment(tx: any, p: { propertyId: number; account: string; amount: number; reference: string; providerData?: any; mode?: 'live' | 'sandbox' }) {
  const platform = platformMoolreConfig();
  if (!platform || String(p.account) !== String(platform.account)) return;
  const mode = p.mode ?? moolreMode(); // the Moolre that confirmed it
  await tx.hotelWalletEntry.create({ data: { propertyId: p.propertyId, mode, type: 'GuestPayment', amount: round2(p.amount), reference: p.reference } });
  // Moolre's reported collection fee is passed on to the hotel as its own visible line.
  const raw = p.providerData?.fee;
  const fee = raw === undefined || raw === null || raw === '' ? 0 : round2(Number(raw));
  if (Number.isFinite(fee) && fee > 0 && fee < p.amount) {
    await tx.hotelWalletEntry.create({ data: { propertyId: p.propertyId, mode, type: 'CollectionFee', amount: -fee, reference: p.reference } });
  }
}

export async function walletBalance(db: any, propertyId: number, mode: string): Promise<number> {
  const sum = await db.hotelWalletEntry.aggregate({ where: { propertyId, mode }, _sum: { amount: true } });
  return round2(Number(sum._sum.amount || 0));
}
