import type { NextRequest } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import { importProspectsSchema } from '@/lib/prospectare-data'
import { parseProspectPayload, prospectApiError, prospectJson, readProspectJson } from '@/lib/prospectare-http'
import { importProspects } from '@/lib/prospectare-store'

export async function POST(request: NextRequest) {
  const denied = await adminAction(request, true)
  if (denied) return denied
  try {
    const { leads } = parseProspectPayload(importProspectsSchema, await readProspectJson(request))
    return prospectJson(await importProspects(leads))
  } catch (error) {
    return prospectApiError(error)
  }
}
