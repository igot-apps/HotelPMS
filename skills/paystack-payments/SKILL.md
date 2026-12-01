---
name: paystack-payments
description: Implement, repair, or review secure Paystack payment flows, including one-time checkout, subscriptions, callbacks, verification, webhooks, refunds, and multi-tenant merchant accounts. Use when an application needs to accept or reconcile Paystack payments; exclude transfers and payouts unless explicitly requested.
---

# Paystack Payments

Implement Paystack as a server-owned payment workflow. Adapt to the project's framework, database, authentication, currency, and business rules instead of replacing its architecture.

## Inspect first

Identify the backend entrypoint, database layer, authentication and tenant model, existing order/subscription records, frontend routing, environment-variable conventions, and test setup. Preserve established patterns and business rules.

Ask only for choices that cannot be inferred, such as payment type, currency, and whether each tenant has its own Paystack account. Never request secret keys in chat or commit them.

Read [references/implementation.md](references/implementation.md) before implementing. Check current official Paystack documentation before relying on request fields, event formats, channels, or webhook-signature behavior.

## Required lifecycle

1. The authenticated client asks the backend to initialize payment for a server-owned order or plan.
2. The backend loads the trusted amount, currency, customer, tenant, and access rights.
3. The backend creates a unique pending payment attempt before calling Paystack.
4. The backend initializes the transaction with the secret key and returns only the checkout URL or access code.
5. The browser uses Paystack checkout and returns to a callback page.
6. The callback asks the backend to verify; it never marks payment successful itself.
7. A signed webhook independently drives recovery and asynchronous confirmation.
8. Callback and webhook call the same idempotent settlement function.

Keep secret and webhook-signing keys server-side. Treat callback parameters, metadata, and webhook JSON as untrusted until authenticated or re-verified.

## Settlement invariants

Before granting value, match Paystack's successful status, exact reference, integer minor-unit amount, currency, owner/order, and tenant against the pending database record.

Settle atomically. Enforce a unique gateway-reference constraint and use a database transaction with a compare-and-set claim or row lock so callbacks, webhooks, and retries cannot grant value twice. Record provider ID, channel, verification time, status, and a safe audit trail.

Never trust a successful redirect, client price, client tenant ID, or metadata alone. Store money as integer minor units or an exact decimal, not floating point.

## Webhooks

Verify signatures against the exact raw request bytes before parsing. Prefer the current timestamped `Paystack-Signature` signing-secret scheme, including timestamp tolerance, constant-time comparison, and rotation support. Support legacy `X-Paystack-Signature` only when the account still uses it.

Return success quickly after durable receipt when queued processing exists. Otherwise return non-2xx when settlement genuinely failed so Paystack can retry. Return success for authentic event types the application intentionally ignores.

## Deliverables

Implement the smallest complete slice: database record and constraints, backend initialization and verification, webhook route, callback UI, configuration notes, and targeted tests. Cover mismatches, invalid signatures, duplicate delivery, callback-webhook concurrency, unauthorized tenant access, and provider failure.

Use test mode first. Never perform a live charge, refund, deployment, dashboard change, or secret rotation without explicit authorization.
