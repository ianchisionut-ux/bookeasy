-- Additive only: keep all existing business categories and records.
ALTER TYPE "BusinessType" ADD VALUE IF NOT EXISTS 'CONSTRUCTII';
