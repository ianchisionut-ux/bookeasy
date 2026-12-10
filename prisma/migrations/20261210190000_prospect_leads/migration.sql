-- Administrator-only prospect records, separate from account and customer tables.
CREATE TABLE IF NOT EXISTS "ProspectLead" (
    "id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "name" TEXT NOT NULL,
    "facebookUrl" TEXT,
    "phones" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "emails" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "phonesEdited" BOOLEAN NOT NULL DEFAULT false,
    "emailsEdited" BOOLEAN NOT NULL DEFAULT false,
    "website" TEXT NOT NULL DEFAULT '',
    "cityQuery" TEXT NOT NULL DEFAULT '',
    "confirmedCity" TEXT NOT NULL DEFAULT '',
    "categoryQuery" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'de-verificat',
    "note" TEXT NOT NULL DEFAULT '',
    "sources" JSONB NOT NULL DEFAULT '[]',
    "evidenceText" TEXT NOT NULL DEFAULT '',
    "addedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProspectLead_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ProspectLead_status_check" CHECK ("status" IN ('de-verificat', 'potrivita', 'nerelevanta')),
    CONSTRAINT "ProspectLead_contacts_check" CHECK (cardinality("phones") <= 10 AND cardinality("emails") <= 10),
    CONSTRAINT "ProspectLead_version_check" CHECK ("version" >= 1)
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProspectLead_facebookUrl_key" ON "ProspectLead"("facebookUrl");
CREATE INDEX IF NOT EXISTS "ProspectLead_lastSeenAt_id_idx" ON "ProspectLead"("lastSeenAt" DESC, "id");
