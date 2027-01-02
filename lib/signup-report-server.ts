import { prisma } from './prisma'
import {
  buildSignupReport, normalizeSignupFilters, shiftReportDate,
  type SignupReport, type SignupReportFilters, type SignupReportRow,
} from './signup-report'

// Called only after superadmin authorization. The retained window includes today.
// Compute day totals independently of the capped breakdown to avoid undercounting.
export async function getSignupReport(filters: SignupReportFilters = {}): Promise<SignupReport> {
  const range = normalizeSignupFilters(filters)
  const { from, to, days, minDate, maxDate, promo, campaign } = range
  const priorStart = shiftReportDate(from, -days)
  const queryStart = priorStart < minDate ? from : priorStart

  const rows = await prisma.$queryRaw<SignupReportRow[]>`
    WITH tracked AS (
      SELECT "day", "promoCode", "utmCampaign", "step", "count"
      FROM "SignupFunnelDaily"
      WHERE "day" BETWEEN ${minDate}::date AND ${maxDate}::date
        AND "count" > 0
        AND "step" IN ('view', 'start', 'blocked', 'submit', 'rejected', 'connection_error', 'created')
    ), filtered AS (
      SELECT * FROM tracked
      WHERE "day" BETWEEN ${queryStart}::date AND ${to}::date
        AND (${promo}::text = '' OR "promoCode" = ${promo})
        AND (${campaign}::text = '' OR "utmCampaign" = ${campaign})
    ), top_pairs AS (
      SELECT "promoCode", "utmCampaign", COUNT(*) OVER () AS pair_count
      FROM filtered
      WHERE "day" >= ${from}::date
      GROUP BY "promoCode", "utmCampaign"
      ORDER BY SUM("count") FILTER (WHERE "step" = 'created') DESC NULLS LAST,
               SUM("count") FILTER (WHERE "step" = 'view') DESC NULLS LAST,
               "promoCode", "utmCampaign"
      LIMIT 250
    )
    SELECT 'first' AS kind, to_char(MIN("day"), 'YYYY-MM-DD') AS label,
           NULL::text AS campaign, NULL::text AS step, 0::bigint AS count
    FROM tracked
    UNION ALL
    SELECT 'day', to_char("day", 'YYYY-MM-DD'), NULL, "step", SUM("count")
    FROM filtered
    GROUP BY "day", "step"
    UNION ALL
    SELECT 'pairCount', NULL, NULL, NULL, COALESCE(MAX(pair_count), 0)
    FROM top_pairs
    UNION ALL
    SELECT 'pair', "promoCode", "utmCampaign", "step", SUM("count")
    FROM filtered JOIN top_pairs USING ("promoCode", "utmCampaign")
    WHERE "day" >= ${from}::date
    GROUP BY "promoCode", "utmCampaign", "step"
    UNION ALL
    (SELECT 'promo', "promoCode", NULL, NULL, SUM("count")
     FROM tracked GROUP BY "promoCode" ORDER BY SUM("count") DESC, "promoCode" LIMIT 250)
    UNION ALL
    (SELECT 'campaign', "utmCampaign", NULL, NULL, SUM("count")
     FROM tracked GROUP BY "utmCampaign" ORDER BY SUM("count") DESC, "utmCampaign" LIMIT 250)
  `
  return buildSignupReport(range, rows)
}
