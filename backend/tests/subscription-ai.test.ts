import { expect, test } from '@jest/globals';
import { buildQuote, DEFAULT_CONFIG, publicCatalog, SubscriptionConfig, validateConfig } from '../src/modules/payment/subscription-plans';
import { getAiAccess } from '../src/modules/payment/subscription-state';

const now = new Date('2026-12-03T12:00:00Z');
const end = new Date('2027-01-03T12:00:00Z');
const C: SubscriptionConfig = { ...DEFAULT_CONFIG, custom: { ...DEFAULT_CONFIG.custom, ai: true, aiPrice: 60 } };
const terms = (over: any = {}) => ({ packageCode: 'pro', packageName: 'Pro', roomAllowance: 20, staffAllowance: 4, monthlyPrice: 350, discountPercent: 0, ai: true, ...over });
const ctx = (over: any = {}) => ({ now, status: 'Active', expired: false, currentEnd: end, current: terms(), scheduled: null, usage: { rooms: 5, staff: 2 }, hotelDiscount: 0, ...over });
const hotel = (over: any = {}) => ({ subscriptionStatus: 'Active', trialEndsAt: null, subscriptionEndsAt: end, subscriptionPackage: 'pro', subscriptionPlan: 'Pro', aiIncluded: true, ...over });
const customTerms = (over: any = {}) => terms({ packageCode: 'custom', packageName: 'Custom', monthlyPrice: 190, ai: false, ...over });

test('access follows purchased terms, hotel override and expiry', () => {
  expect(getAiAccess(hotel(), C, now)).toMatchObject({ allowed: true, source: 'plan' });
  expect(getAiAccess(hotel({ aiIncluded: null }), C, now).allowed).toBe(false);
  expect(getAiAccess(hotel({ aiIncluded: null, subscriptionOverride: { ai: 'on' } }), C, now)).toMatchObject({ allowed: true, source: 'override' });
  expect(getAiAccess(hotel({ subscriptionOverride: { ai: 'off' } }), C, now).allowed).toBe(false);
  expect(getAiAccess(hotel({ subscriptionEndsAt: now, subscriptionOverride: { ai: 'on' } }), C, now)).toMatchObject({ allowed: false, source: 'expired' });
});

test('removing AI from a package keeps it for hotels that already paid', () => {
  const noAi = { ...C, packages: C.packages.map(p => ({ ...p, ai: false })) };
  expect(getAiAccess(hotel(), noAi, now).allowed).toBe(true);
  // Renewing early must not cut off AI before the paid period ends.
  expect(buildQuote(noAi, { packageCode: 'pro', months: 1 }, ctx())).toMatchObject({ kind: 'Downgrade', appliesAt: end.toISOString(), prorationAmount: 0, ai: false });
});

test('a scheduled change to a plan without AI turns it off when it starts', () => {
  const scheduled = { ...terms({ packageCode: 'standard', ai: false }), effectiveAt: end.toISOString() };
  const property = hotel({ subscriptionEndsAt: new Date('2027-03-03'), scheduledSubscription: scheduled });
  expect(getAiAccess(property, C, now).allowed).toBe(true);
  expect(getAiAccess(property, C, new Date('2027-01-04')).allowed).toBe(false);
});

test('custom AI is a priced extra, prorated when added mid-period', () => {
  const plain = buildQuote(C, { packageCode: 'custom', rooms: 20, staff: 4, months: 1 }, ctx({ current: customTerms() }));
  expect(plain).toMatchObject({ kind: 'Renewal', monthlyPrice: 190, ai: false });
  const add = buildQuote(C, { packageCode: 'custom', rooms: 20, staff: 4, months: 0, ai: true }, ctx({ current: customTerms() }));
  expect(add).toMatchObject({ kind: 'Upgrade', monthlyPrice: 250, ai: true });
  expect(add.total).toBeGreaterThan(55);
  expect(() => buildQuote(DEFAULT_CONFIG, { packageCode: 'custom', rooms: 20, staff: 4, months: 1, ai: true }, ctx())).toThrow(/not available/);
});

test('a client cannot switch AI on for a package that does not include it', () => {
  expect(buildQuote(C, { packageCode: 'standard', months: 1, ai: true }, ctx({ expired: true, currentEnd: null })).ai).toBe(false);
});

test('older saved settings get the agreed defaults, and cost caps stay private', () => {
  const old: any = { ...DEFAULT_CONFIG, packages: DEFAULT_CONFIG.packages.map(({ ai, aiLimitUsd, ...p }) => p), trial: { days: 14, rooms: 20, staff: 5 } };
  const saved = validateConfig(old);
  expect(saved.packages.map(p => p.ai)).toEqual([false, true]);
  expect(saved.trial).toMatchObject({ ai: true, aiLimitUsd: 0.5 });
  expect(JSON.stringify(publicCatalog(saved))).not.toContain('aiLimitUsd');
  expect(() => validateConfig({ ...saved, trial: { ...saved.trial, aiLimitUsd: 0.01 } })).toThrow(/0.10/);
});
