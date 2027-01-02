CREATE TABLE "SignupAcceptance" (
  "businessId" TEXT PRIMARY KEY,
  "ownerId" TEXT NOT NULL,
  "ownerEmail" TEXT NOT NULL,
  "businessName" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ip" TEXT NOT NULL,
  "userAgent" TEXT NOT NULL,
  "termsVersion" TEXT NOT NULL,
  "termsText" TEXT NOT NULL,
  "offer" JSONB NOT NULL,
  "statement" TEXT NOT NULL,
  "checksum" TEXT NOT NULL,
  CONSTRAINT "SignupAcceptance_businessId_fkey" FOREIGN KEY ("businessId")
    REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
