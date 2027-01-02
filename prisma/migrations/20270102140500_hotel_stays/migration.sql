-- A stay uses local calendar dates, never an hourly appointment or an online payment.
CREATE TABLE "HotelStay" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE,
  "roomId" TEXT NOT NULL REFERENCES "Resource"("id") ON DELETE CASCADE,
  "arrival" DATE NOT NULL,
  "departure" DATE NOT NULL,
  "guest" TEXT NOT NULL DEFAULT '',
  "phone" TEXT,
  "guests" INTEGER NOT NULL,
  "rate" DECIMAL(8,2) NOT NULL,
  "paid" DECIMAL(11,2) NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("departure" - "arrival" BETWEEN 1 AND 365),
  CHECK ("status" IN ('CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED','BLOCKED')),
  CHECK ("paid" >= 0 AND "paid" <= ("departure" - "arrival") * "rate"),
  CHECK (("status" IN ('BLOCKED','CANCELLED') AND "guest" = '' AND "guests" = 0 AND "phone" IS NULL AND "rate" = 0)
     OR ("status" <> 'BLOCKED' AND length(btrim("guest")) BETWEEN 2 AND 100 AND "guests" BETWEEN 1 AND 1000 AND "rate" > 0))
);
CREATE INDEX "HotelStay_businessId_arrival_idx" ON "HotelStay" ("businessId", "arrival");
CREATE INDEX "HotelStay_roomId_departure_idx" ON "HotelStay" ("roomId", "departure");
