# Hotel withdrawals (Moolre payouts)

Guest payments into the **platform** Moolre wallet are credited to a ledger per hotel. The hotel manager
withdraws the balance to mobile money under **Wallet**; Super Admin controls it under **Withdrawals**.

## Setup (secrets go in the environment only)
| Variable | Meaning |
|---|---|
| `MOOLRE_PRIVATE_KEY` | Private key of the platform wallet's API Service. Can send money. |
| `PAYOUT_PROXY_URL` | Fixed-IP proxy URL (Fixie). Use the `https://…:443` form. Only the transfer call uses it. |
| `MOOLRE_PAYOUT_FEE_PERCENT` | Held for the transfer fee until Moolre reports the real one. Default 1. |

1. Whitelist the proxy IPs: Moolre → API Service → Security → Whitelist IP for Disbursement.
2. Wallet webhook (not the collection callback): `/api/payments/webhooks/moolre`, same wallet secret. A timer
   also checks open withdrawals every minute, so a missed webhook is not fatal.
3. Super Admin → Withdrawals → Turn withdrawals on (paused by default). In live mode, also turn on **Live withdrawals** (password needed).

Super Admin → Withdrawals → **Payment mode** switches **all** Moolre payments. `MOOLRE_ENV` only applies until a mode
has been chosen there. Never go back to test mode once real hotels take payments. Live needs the online server. Sandbox and live
balances are kept apart.

## Rules
- The balance is the ledger (`hotel_wallet_entries`), never the Moolre balance. Rows are never edited.
- Money is taken from the balance and saved before Moolre is called. One open withdrawal per hotel.
- An unclear reply stays Pending. It is never refunded or sent under a new reference. "Send again" reuses the
  same reference and appears only when Moolre has no record of it (`SS07`).
- A changed number waits 24 hours. Saving a number and withdrawing need the manager's password.
- Payments made before this feature are not credited. Enter opening balances with an adjustment.
- Deleting or resetting a hotel does not remove its ledger. Settle the balance first.

## Check
`npx jest tests/moolre-payout.test.ts` and `npx ts-node --transpile-only scripts/verifyWithdrawals.ts`
(local database, fake Moolre, cleans up after itself).
