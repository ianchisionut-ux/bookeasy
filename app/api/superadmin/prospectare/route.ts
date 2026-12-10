import type { NextRequest } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import { createProspectSchema } from '@/lib/prospectare-data'
import { parseProspectPayload, prospectApiError, prospectFilters, prospectJson, readProspectJson } from '@/lib/prospectare-http'
import { addProspect, listProspects } from '@/lib/prospectare-store'

export async function GET(request: NextRequest) {
  const denied = await adminAction(request)
  if (denied) return denied
  try {
    return prospectJson(await listProspects(prospectFilters(request.nextUrl.searchParams)))
  } catch (error) {
    return prospectApiError(error)
  }
}

export async function POST(request: NextRequest) {
  const denied = await adminAction(request, true)
  if (denied) return denied
  try {
    const data = parseProspectPayload(createProspectSchema, await readProspectJson(request))
    return prospectJson({ lead: await addProspect(data) }, 201)
  } catch (error) {
    return prospectApiError(error)
  }
}
