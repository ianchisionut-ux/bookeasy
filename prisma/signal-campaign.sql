-- Apply once to BookEasy before promoting the new Worker. No backfill.
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "signalCampaign" TEXT;
