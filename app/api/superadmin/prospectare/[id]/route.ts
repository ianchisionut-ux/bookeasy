import type { NextRequest } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import { prospectIdSchema, prospectVersionSchema, updateProspectSchema } from '@/lib/prospectare-data'
import { parseProspectPayload, prospectApiError, prospectJson, readProspectJson } from '@/lib/prospectare-http'
import { deleteProspect, updateProspect } from '@/lib/prospectare-store'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const denied = await adminAction(request, true)
  if (denied) return denied
  try {
    const id = parseProspectPayload(prospectIdSchema, (await params).id)
    const patch = parseProspectPayload(updateProspectSchema, await readProspectJson(request))
    return prospectJson({ lead: await updateProspect(id, patch) })
  } catch (error) {
    return prospectApiError(error)
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const denied = await adminAction(request, true)
  if (denied) return denied
  try {
    const id = parseProspectPayload(prospectIdSchema, (await params).id)
    const { version } = parseProspectPayload(prospectVersionSchema, await readProspectJson(request))
    await deleteProspect(id, version)
    return prospectJson({ success: true })
  } catch (error) {
    return prospectApiError(error)
  }
}
