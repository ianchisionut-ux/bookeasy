CREATE TABLE IF NOT EXISTS "CnasConfig" (
  "businessId" TEXT PRIMARY KEY REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "casName" TEXT NOT NULL DEFAULT '',
  "contractNumber" TEXT NOT NULL DEFAULT '',
  "serviceIds" TEXT[] NOT NULL DEFAULT '{}',
  "referralServiceIds" TEXT[] NOT NULL DEFAULT '{}',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK ("referralServiceIds" <@ "serviceIds"),
  CHECK (NOT "enabled" OR cardinality("serviceIds") > 0)
);

CREATE TABLE IF NOT EXISTS "CnasRequest" (
  "bookingId" TEXT PRIMARY KEY REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "businessId" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED' CHECK ("status" IN ('REQUESTED', 'ACCEPTED', 'DECLINED')),
  "reviewedAt" TIMESTAMP(3),
  "reviewedBy" TEXT
);
CREATE INDEX IF NOT EXISTS "CnasRequest_businessId_status_idx" ON "CnasRequest" ("businessId", "status");

CREATE TABLE IF NOT EXISTS "CnasCheck" (
  "customerId" TEXT PRIMARY KEY REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "businessId" TEXT NOT NULL,
  "result" TEXT NOT NULL CHECK ("result" IN ('INSURED', 'UNINSURED', 'INCONCLUSIVE')),
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "checkedBy" TEXT NOT NULL
);
