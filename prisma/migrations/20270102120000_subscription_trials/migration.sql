-- Historical businesses and their accepted billing terms deliberately remain unchanged.
ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "professionalLimit" INTEGER,
  ADD COLUMN IF NOT EXISTS "subscriptionTrialEndsAt" TIMESTAMP(3);
