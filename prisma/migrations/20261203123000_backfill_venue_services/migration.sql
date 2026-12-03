-- Existing event venues may have resources without the deterministic service
-- that the booking API requires. Restore those associations once, outside GET.
INSERT INTO "Service" (
  "id", "businessId", "name", "type", "durationMin", "price", "active", "requiresDeposit"
)
SELECT
  'venue-service-' || r."id",
  r."businessId",
  'Închiriere ' || r."name",
  'VENUE_RENTAL'::"ServiceType",
  60,
  r."basePrice",
  true,
  false
FROM "Resource" AS r
JOIN "Business" AS b ON b."id" = r."businessId"
WHERE b."category" = 'EVENT_VENUE'::"BusinessType"
ON CONFLICT ("id") DO NOTHING;
