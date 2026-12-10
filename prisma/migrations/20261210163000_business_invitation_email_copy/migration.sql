ALTER TABLE "BusinessInvitation"
  ADD COLUMN IF NOT EXISTS "emailSubject" TEXT,
  ADD COLUMN IF NOT EXISTS "emailTitle" TEXT,
  ADD COLUMN IF NOT EXISTS "emailMessage" TEXT;
