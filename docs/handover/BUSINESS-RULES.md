# Business rules (how the app behaves today)

Change these only when the owner asks. Code locations are given so you can verify.

## Roles and permissions
- **Manager**: everything in their hotel, including hotel settings (only managers can change them).
- **Receptionist**: front desk. Applies every booking, payment and cash correction directly with a reason (no
  approvals); everything is audited and shown to the manager. "Hide rooms from online booking"
  (`canManageOnlineRooms`) is still set per user.
- **Housekeeper**: housekeeping screens only.
- **Platform Admin**: all hotels, subscriptions, free access, domains (`/superadmin`).
  Several Super Admins, each with their own email + password (min 12 chars). They sign in only at
  `/superadmin` (`/api/auth/platform/login`, own rate limits); the hotel login refuses them. Admins invite,
  deactivate and reactivate each other under Administrators; nobody can deactivate themself and the last
  active admin cannot be deactivated (pending invites don't count). Email change needs the current
  password and a link sent to the new address. Every action is audited (Administrators → activity).
  The original phone-only admin can sign in by phone until an email is verified on the account.
  The Super Admin browser session is stored separately from the hotel session.
  The default admin (`PLATFORM_DEFAULT_ADMIN_EMAIL`) is created automatically, can never be deactivated and
  its email cannot change; its password is set/reset via "Forgot your password?".

## Online booking (public site)
- Guest must sign in (email). Clicking pay creates a **Pending** reservation that holds one
  specific room for **10 minutes** (`ONLINE_HOLD_MINUTES`, `reservation/online-hold.service.ts`),
  then asks for the guest's mobile money number (SMS code the first time) and sends a prompt to approve on the phone. Status checks/webhook confirm the booking.
- Late payment after the hold expired → booking Expired, payment flagged for refund review.
- Only rooms with `operationalStatus = Available` **and** `isOnlineBookable = true` are offered
  (`availableRoomsForStay` in `public/public.routes.ts`, and online path of
  `reservation/booking-creation.service.ts`). Hiding a room never cancels a hold in progress.
- Hotel-wide switches: `isOnlineBookingEnabled`; online booking also pauses when the hotel's
  subscription has expired.

## Payments and SMS
- Desk payments are recorded by staff. Online payments go through Moolre mobile money into the hotel's wallet (or the platform wallet).
- After an online payment fully pays a Website booking, a "Payment of GHS X received… booking
  confirmed" SMS is sent (`notifications/simulated-sms.service.ts`), **only if** the hotel's
  **Guest SMS** switch is on (`Property.smsSimulationEnabled`, Notifications page). It sends live
  through Moolre when `MOOLRE_SMS_VAS_KEY` is set, otherwise it's only simulated/logged.
  Recipient = phone saved on the booking. Cancelling a confirmed booking also sends an SMS.
- SMS status "Accepted" = Moolre accepted it; delivery is checked separately (Check status).

## Refunds (`reservation/refund.service.ts`, `backend/REFUNDS.md`)
- Managers and receptionists **record a refund directly** in one step. No approval. Requests made by older versions can still be completed.
- A refund recorded by mistake is **reversed** (`POST /reservations/refunds/:id/reverse`): a linked negative entry on the
  original day, optionally with a replacement of the right amount/method. The original is never changed or deleted.
- An expired booking (stored `NoShow`) can still have its desk money returned.
- MoMo refunds can run in simulation mode (no real money).

## Corrections (`reservation/recovery.service.ts`, `booking-changes.ts`, `late-entry.service.ts`)
- Staff apply every correction directly: preview, then confirm with a version check (if the booking changed, preview
  again). A reason is required and the before/after is audited. There are no approval requests.
- Actions: undo check-in/checkout, restore, transfer (also a **booked room before arrival**), departure date, **arrival
  date** (keep nights or keep departure; not in the past), **room price**, **cancel one room**, **add a room**, payment,
  checkout with balance owing, **actual departure time** (no charge change).
- All repricing is in `stay-pricing.ts`: rooms keep the booking's original tax/adjustment ratio; extra charges are added
  on top and never scaled.
- **Agreed price**: staff may book at another price; a reason is required, the hotel price is kept
  (`listPricePerNight`) and the manager sees it under "Needs a look". Zero prices are refused. A price correction is for
  one room's whole stay, only before checkout.
- **Cancel one room** (`removedAt`): reserved rooms only; the last room means cancelling the booking. A non-refundable
  hotel keeps money already paid for it but never charges what was not paid. Restoring a booking leaves such rooms
  cancelled. Rooms cancelled this way are not counted as occupied in reports.
- **Payment correction**: amount, method, day (max two months) or moving it to another booking of the hotel. The entry is
  voided and a linked replacement (`replacesPaymentId`) is created. Verified online payments are never editable.
- Recording a payment asks once when it looks like a **double entry** (same amount and method within 10 minutes) or is
  **above the balance** (the extra becomes money to refund, audited).
- Reasons are required for cancelling and extending. **Extend** and **shorten** are direct; shortening follows the hotel's
  early-departure policy (so does a later arrival that keeps the departure date).
- **Checkout with balance owing** needs a reason and stays visible as owed. Credit owed to the guest does not block.

## Late entry (`reservation/late-entry.service.ts`)
- Bookings start today or later on the **hotel's** calendar. A guest who arrived yesterday or after midnight (until 06:00)
  is entered with **Late entry** on the Bookings page: one hotel day back at most, departure today or later.
- Booking, check-in, optional payment and (for a guest who already left) checkout are saved in one transaction. Money
  counts on the day it is entered. Rooms in use at that time are refused. Same-day use (arrive and leave today) is not supported.
- Audited as `LateArrivalEntered` / `LateStayEntered`; `enteredLate` marks backdated bookings.

## Cash desk and shift notes (`reports/cash-desk.service.ts`, `cash-reconciliation.service.ts`)
- Expected cash = cash taken − cash refunds − **cash paid out**, the same in the day view, the period view and saved counts.
- A receptionist records cash paid out from their own desk money; mistakes are reversed with a linked entry that counts
  on the original day. A receptionist sees the expected amount only **after** saving a count; managers always see it.
- **Shift notes** cannot be changed or removed; a colleague marks them as read.

## Extra charges (`reservation/charges.service.ts`)
- Included in the booking total (`extrasTotal`), no tax added. Allowed once a guest has checked in, also after checkout
  (shown as owed). Reversed with a linked negative entry. A booking with extra charges cannot be cancelled until they are reversed.

## What the manager sees
- Activity log: every action above, by staff, system and online guests. **Needs a look** lists exceptions (payments
  corrected, refunds, agreed prices, cash taken or counts changed, late entries, late undos, settings changed…).

## Stays, checkout and consumed nights
Code: `reservation/stay-timing.ts`, `reservation/checkout-alerts.service.ts`,
`recovery.service.ts` (`transitionStay`), tests in `tests/stay-management.test.ts`.
- **Nights are calendar nights** (stay dates are date-only). Monday 23:00 in → Tuesday 02:00 out
  = 1 night. Crossing midnight never adds a night. Actual check-in/out timestamps are kept
  separately and only used for display, lateness and evidence.
- **Expected checkout** = departure date at the hotel's `checkOutTime` in the hotel's `timezone`.
- **Early arrival** (`reservation/early-arrival.service.ts`, check with `scripts/verifyEarlyArrival.ts`): normal
  check-in is still refused before the arrival date. The room's **Early arrival** button moves that room's arrival
  to today and checks in, in one transaction. Staff choose: keep the departure (extra nights at the agreed rate,
  same tax ratio) or keep the number of nights (departure moves earlier, total unchanged). Payments are never
  written; no approval; needs `CanCheckInGuest`, a reason, and is audited with the full before/after figures.
  `originalCheckInDate` keeps the booked arrival. **Undo early arrival** works only the same hotel day and only if
  dates, total, room and refunds have not changed since; overpayment becomes a credit (online money is not refundable).
- **Late departure**: checking out after checkout time shows how late and accepts an optional
  note; `lateMinutes` and the note go into the checkout audit. **No fee and no extra night.**
- **Checkout reminders** (Dashboard panel + red sidebar badge): states `due` (within a day),
  `dueSoon` (within an hour), `overdue`. Escalated to managers after 3 h overdue or when a guest
  is marked "cannot be found". Alerts persist until checkout or extension. No SMS.
- **Verify** (from a reminder): still here / has left / cannot be found (note required).
  Recorded as audit action `DepartureVerified`; "has left" also sets guest presence to Out.
- **Forgotten checkout**: check the guest out, then use "Correct the time a guest left". Charges do not change; use Shorten
  before checkout if nights should be removed. (The old `record-departure` action no longer exists; its history is still shown.)
- **Overdue checked-in guests block the room** in staff search/booking for stays starting today
  or earlier (`overdueOccupancyClause`); future dates and online booking are unaffected.

## Rooms
- **Maintenance needs a reason** (preset list or custom, 3–200 chars), stored as
  `maintenanceReason`, cleared when the room returns to Available. Occupied rooms can't go to
  maintenance.
- **Check-in to a room that isn't Clean/Inspected** is allowed only with confirmation: the
  dialog shows "Room X needs cleaning" + checkbox "Check the guest in anyway"; the server
  requires `uncleanRoomConfirmed` (error code `ROOM_NOT_CLEAN`). Bulk booking-level check-in
  does not ask. Room **transfers** of a guest in the room ask the same; moving a booked room before arrival does not.
- Housekeeping status `Dirty` is shown to staff as **"Needs cleaning"**.

## Guests
- One `PlatformGuest` per person (name, phone, email shared across hotels).
- Passwords are per hotel (`HotelGuestAccount`) or central (`centralPasswordHash`).
- Guest **My profile** (`/public/profile`): edit name and phone; "Set password" reveals
  current/new/confirm fields. Changing the password signs out other devices for that account.

## Subscriptions (hotels pay HideOut24)
- Trial → paid via Moolre mobile money (platform wallet). Expiry notices on the dashboard; online booking pauses
  when expired. Expired **and Cancelled** hotels are read-only (writes blocked) but can still renew.
- Packages (all with the same features): Standard GHS 200 / 10 rooms / 2 staff, Pro GHS 350 / 20 / 4,
  Custom GHS 50 + 5/room + 10/staff. 1–24 months; discounts 3+ 8.33%, 6+ 10%, 12+ 16.67%, 24 20%.
  All of this is **runtime config** (`subscription_settings`, edited in Super admin → Plans & pricing);
  pricing logic lives only in `backend/src/modules/payment/subscription-plans.ts`.
- Usage = rooms in active room types (not deactivated) and staff that are active or have a pending
  invitation (managers included). Limits block creating/reactivating rooms or staff only; existing
  operations never stop when a hotel is over its allowance.
- Upgrades apply immediately after paying the prorated price difference for the remaining period.
  Downgrades are paid at renewal and take effect when the current period ends; they are refused
  until usage fits. Paid orders store their own price/allowances, so later price edits never change them.
- Platform admin can set per-hotel overrides (extra % discount, room/staff allowance) and see payment
  and plan-change history (audit log actions `SubscriptionPurchased`, `SubscriptionOverrideChanged`).
- Platform admin can grant **free access** (1–365 days, reason required, audited). If the hotel
  still has paid time, free days start after it. Billing page shows "Free access until …".

## Multi-property owners

- `User.propertyId` is the account's **home** property. `property_memberships` lists every property an account can work in; the registering owner has `isOwner = true`.
- The **active** property is the `propertyId` in the JWT. Owners switch with `POST /api/auth/switch-property` (fresh tokens; the frontend clears caches and reloads). Services keep scoping by `req.user.propertyId`; actor lookups use `atProperty()` from `shared/utils/property-access.ts`.
- Only an owner can add a property (`POST /api/auth/properties`). Added properties get **no free trial** (read-only until subscribed), and an owner cannot add another while one of their properties has expired without ever being paid. Max 20 per account.
- Subscriptions, plans, renewals, room/staff limits and expiry stay per property. The owner never uses a staff seat (`countsAsStaff()`); other managers do.
- Ordinary staff stay single-property. Deactivating a membership ends sessions for that property only; deactivating the account ends all.
- `audit_logs.propertyId` records where an action happened (older rows fall back to the user's home property, see `auditAt()`).
- Permanently deleting an owner's home property moves their home to another property they own instead of deleting the account.

## Push notifications (`notifications/push.service.ts`, `push-events.ts`)
- Each staff member turns notifications on per device under **My profile**. iPhone: only from the Home Screen app (iOS 16.4+).
- Signing out removes that device's subscription, so a shared phone never shows the previous person's alerts.
- Sent to active staff of the hotel with the listed role; the person who did the action is never notified about it.
  - Online booking confirmed by payment / other online payment / late payment → Manager + Receptionist (once per payment reference).
  - Guest past checkout → Receptionist (once per stay); still not out after 3 h → Manager (once).
  - Refund recorded → Managers. Cash count problem → Managers.
  - Plan expires in 3 days / has expired → Managers (once each, even when email is not configured).
- One-time sends are guarded by `push_notices` keys, so restarts or several API instances do not repeat them.
- Failures never break the booking, payment or refund that triggered them; dead devices (404/410) are removed.
