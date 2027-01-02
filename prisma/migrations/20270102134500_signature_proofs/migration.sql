-- Proofs are separate from legacy contracts. A challenge is never a signature.
CREATE TABLE IF NOT EXISTS "ContractSigningChallenge" (
  "scope" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "challengeId" TEXT NOT NULL UNIQUE,
  "codeHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" BETWEEN 0 AND 5)
);
CREATE INDEX IF NOT EXISTS "ContractSigningChallenge_expiresAt_idx" ON "ContractSigningChallenge" ("expiresAt");
CREATE INDEX IF NOT EXISTS "ContractSigningChallenge_businessId_idx" ON "ContractSigningChallenge" ("businessId");

CREATE TABLE IF NOT EXISTS "ContractSignatureProof" (
  "contractId" TEXT NOT NULL REFERENCES "ContractSignature"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "party" TEXT NOT NULL CHECK ("party" IN ('CUSTOMER','PROVIDER')),
  "evidence" JSONB NOT NULL,
  "seal" TEXT NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("contractId", "party")
);

CREATE TABLE IF NOT EXISTS "ContractSignatureDelivery" (
  "id" TEXT PRIMARY KEY,
  "contractId" TEXT NOT NULL REFERENCES "ContractSignature"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "party" TEXT NOT NULL CHECK ("party" IN ('CUSTOMER','PROVIDER')),
  "providerMessageId" TEXT,
  "state" TEXT NOT NULL CHECK ("state" IN ('PENDING','ACCEPTED','FAILED')),
  "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ContractSignatureDelivery_contractId_attemptedAt_idx" ON "ContractSignatureDelivery" ("contractId", "attemptedAt");
