# Implementation guide

## Data model

Use a payment-attempt or order-payment record containing an internal owner/order/subscription ID, tenant ID when applicable, unique Paystack reference, exact amount, currency, status, purpose, provider transaction ID, channel, and lifecycle timestamps. Add a unique reference constraint.

## Initialization

- Authenticate and authorize access to the order or tenant.
- Resolve the plan and price from the database; ignore client-supplied amounts.
- Generate a unique reference. A purpose prefix helps routing but is not authorization.
- Save the pending attempt before calling Paystack.
- Send an integer amount in the currency's minor denomination.
- Put stable internal IDs and purpose in metadata, then verify them against the database later.
- Build callbacks from a configured allowlisted base URL, not an arbitrary browser URL.
- Use a finite provider timeout and safe error messages.
- Preserve failed-attempt evidence for reconciliation.

## Verification and fulfillment

Call Paystack's verify endpoint from the backend. Compare provider status, reference, amount, currency, owner/order, and tenant with the stored attempt.

Fulfill in one database transaction. Claim a pending row conditionally or lock it. Return the previous result when already completed. If another request is processing it, return a retryable result rather than fulfilling twice.

For subscriptions, extend from the later of now or current paid expiry. Use calendar-month arithmetic for month plans and duration arithmetic for day plans. Keep payment status separate from access status.

For orders and reservations, explicitly define late-payment behavior. Never silently resurrect cancelled or expired work; safely restore inventory, reconcile, or flag for review/refund according to policy.

## Callback

Read `reference` or `trxref`, call authenticated backend verification, and show verifying, success, and retry states. Clean payment parameters from the URL. Closing the page must not prevent webhook settlement.

## Webhook verification

Mount the route so raw bytes remain available before normal JSON parsing.

For current `Paystack-Signature`, parse the timestamp and all versioned signatures, enforce the documented tolerance, compute HMAC-SHA512 over the documented timestamp/body payload with the webhook signing secret, and compare in constant time. Accept any valid signature during rotation.

For legacy `X-Paystack-Signature`, compute HMAC-SHA512 over the exact raw body using the secret key and compare the hex digest in constant time. Never reserialize JSON for verification.

After validating the signature, route by event and purpose. For `charge.success`, call the same provider-verification and settlement service used by the callback.

## Multi-tenant accounts

When tenants have separate Paystack accounts, use bounded metadata only to locate a possible tenant key. Verify the signature first, then confirm stored payment ownership. Metadata tenant IDs are routing hints, not authorization.

Keep platform-owned charges such as SaaS subscriptions on the platform key. Purpose prefixes and metadata can dispatch a shared webhook safely, but each handler must load and verify its own payment record.

Plan key rotation around pending payments. A payment initialized under an old key may not verify after replacement; reconcile pending attempts first or retain a secure credential-version strategy.

## Refunds

Require authorization and apply the application's refund policy. Save a pending refund before calling Paystack, make requests idempotent, reconcile asynchronously, and never treat request acceptance as completed refund. Preserve the original verified payment.

## Tests

Mock Paystack at the HTTP boundary and test trusted prices, minor-unit conversion, access control, cross-tenant rejection, reference/amount/currency mismatch, invalid or stale signatures, duplicate delivery, callback/webhook races, recoverable provider failures, subscription extension, and late payments.

## Official references

- https://paystack.com/docs/v2/payments/online/checkout
- https://paystack.com/docs/payments/accept-payments/
- https://paystack.com/docs/api/transaction/
- https://paystack.com/docs/payments/verify-payments/
- https://paystack.com/docs/payments/webhooks/
