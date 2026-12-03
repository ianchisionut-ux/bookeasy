ALTER TABLE "Business" ADD COLUMN IF NOT EXISTS "billingIpayNextCheckAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Business_billingIpayPaymentState_billingIpayNextCheckAt_idx"
  ON "Business"("billingIpayPaymentState", "billingIpayNextCheckAt");

ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "googleCalendarSyncAttemptedAt" TIMESTAMP(3);
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "depositPaymentReviewReason" TEXT;
CREATE INDEX IF NOT EXISTS "Booking_googleCalendarSyncAttemptedAt_idx"
  ON "Booking"("googleCalendarSyncAttemptedAt");

ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "expiryAlertSentFor" TIMESTAMP(3);
ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "expiryAlertSentStatus" "ChannelStatus";
ALTER TABLE "Channel" ADD COLUMN IF NOT EXISTS "expiryAlertLeaseUntil" TIMESTAMP(3);
-- Historical expired connections must not generate a backlog of obsolete alerts
-- on the first cron run. Recently expired connections remain retryable.
UPDATE "Channel"
  SET "expiryAlertSentFor" = "expiresAt", "expiryAlertSentStatus" = 'EXPIRED'
  WHERE "status" = 'EXPIRED' AND "expiresAt" < CURRENT_TIMESTAMP - INTERVAL '30 days';
CREATE INDEX IF NOT EXISTS "Channel_status_expiresAt_idx"
  ON "Channel"("status", "expiresAt");
