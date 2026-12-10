import type { NextRequest } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import {
  privateHeaders, prospectApiError, prospectBackup, prospectCsv, prospectExportStream, prospectFilters, prospectJson,
} from '@/lib/prospectare-http'
import { exportProspects } from '@/lib/prospectare-store'

export async function GET(request: NextRequest) {
  const denied = await adminAction(request)
  if (denied) return denied
  const params = request.nextUrl.searchParams
  const format = params.get('format')
  try {
    if (format === 'csv') {
      const csv = prospectCsv(await exportProspects(prospectFilters(params)))
      return new Response(prospectExportStream(csv), { headers: {
        ...privateHeaders,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="bookeasy-prospectare.csv"',
      } })
    }
    if (format === 'json') {
      const leads = await exportProspects()
      return new Response(prospectExportStream(prospectBackup(leads)), { headers: {
        ...privateHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="bookeasy-prospectare.json"',
      } })
    }
    return prospectJson({ error: 'Alege exportul CSV sau JSON.' }, 400)
  } catch (error) {
    return prospectApiError(error)
  }
}
