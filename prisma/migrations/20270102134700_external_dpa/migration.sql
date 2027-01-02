CREATE TABLE IF NOT EXISTS "DpaReview" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "actorId" TEXT NOT NULL,
  "decision" TEXT NOT NULL CHECK ("decision" IN ('APPROVED','REVOKED')),
  "party" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "signedOn" DATE,
  "recordedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("decision" <> 'APPROVED' OR ("signedOn" IS NOT NULL AND length("reference") >= 4))
);
CREATE INDEX IF NOT EXISTS "DpaReview_recent_idx" ON "DpaReview" ("businessId", "recordedAt" DESC);
CREATE INDEX IF NOT EXISTS "ContractSignature_completed_idx" ON "ContractSignature" ("businessId","type","providerSignedAt" DESC);
