-- UPLOADED ON (user request 2026-12-17): when a check was uploaded or
-- submitted as READY FOR RELEASE. Through an availability approval that is the
-- request's time; `readyAt` stays the time the approver applied it.
ALTER TABLE "Check" ADD COLUMN "readyRequestedAt" TIMESTAMP(3);

-- Backfill: an approved MAKE_AVAILABLE request applied the ready with the
-- decision's own instant, so `decidedAt = readyAt` names the request that made
-- the check ready now. Every other ready check was readied at once: same time.
UPDATE "Check" c SET "readyRequestedAt" = COALESCE(
  (SELECT a."requestedAt" FROM "AvailabilityRequest" a
    WHERE a."checkId" = c."id" AND a."status" = 'APPROVED' AND a."kind" = 'MAKE_AVAILABLE'
      AND a."decidedAt" = c."readyAt"
    ORDER BY a."requestedAt" DESC LIMIT 1),
  c."readyAt")
WHERE c."readyAt" IS NOT NULL;
