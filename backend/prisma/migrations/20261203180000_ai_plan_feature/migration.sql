-- AI receptionist becomes a plan feature. Additive only.
ALTER TABLE "properties" ADD COLUMN "aiIncluded" BOOLEAN;
ALTER TABLE "subscription_payments" ADD COLUMN "aiIncluded" BOOLEAN;

-- Hotels already ticked keep AI as an "always on" override.
-- ai_settings."enabledPropertyIds" is left in place but no longer read.
UPDATE "properties" p
SET "subscriptionOverride" = COALESCE(NULLIF(p."subscriptionOverride", 'null'::jsonb), '{}'::jsonb) || '{"ai":"on"}'::jsonb
FROM "ai_settings" s
WHERE s."id" = 1 AND jsonb_typeof(s."enabledPropertyIds") = 'array'
  AND s."enabledPropertyIds" @> to_jsonb(p."propertyId");
