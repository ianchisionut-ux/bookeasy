import { NextResponse } from 'next/server'
import { z } from 'zod'
import { clinicAccess } from '@/lib/cnas-access'
import { matchesPatient } from '@/lib/cnas-types'
import { prisma } from '@/lib/prisma'

const id = z.string().trim().min(1).max(128)
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('configure'),
    enabled: z.boolean(),
    casName: z.string().trim().max(100),
    contractNumber: z.string().trim().max(60),
    serviceIds: z.array(id).max(500),
    referralServiceIds: z.array(id).max(500),
  }).strict(),
  z.object({
    action: z.literal('review'),
    bookingId: id,
    startAt: z.string().datetime(),
    previous: z.enum(['REQUESTED', 'ACCEPTED', 'DECLINED']),
    status: z.enum(['REQUESTED', 'ACCEPTED', 'DECLINED']),
  }).strict(),
  z.object({
    action: z.literal('check'),
    customerId: id,
    result: z.enum(['INSURED', 'UNINSURED', 'INCONCLUSIVE', 'CLEAR']),
    recordVersion: z.string().datetime().nullable(),
    lastCheck: z.string().datetime().nullable(),
  }).strict(),
])

function error(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status })
}

export async function PATCH(req: Request) {
  const access = await clinicAccess()
  if (!access) return error('Acces indisponibil.', 403)
  const { businessId, userId, canConfigure } = access
  const parsed = input.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return error('Verifică datele completate.')
  const data = parsed.data
  const clinic = { category: 'CLINICA', accountActive: true } as const
  if (data.action === 'configure') {
    if (!canConfigure) return error('Doar administratorul poate configura serviciile.', 403)
    const { enabled, casName, contractNumber } = data
    const serviceIds = [...new Set(data.serviceIds)]
    const referralServiceIds = [...new Set(data.referralServiceIds)]
    if (enabled && !serviceIds.length) return error('Alege cel puțin un serviciu pentru a activa programările prin CNAS.')
    if (referralServiceIds.some(s => !serviceIds.includes(s))) return error('Verifică serviciile cu bilet de trimitere.')
    const valid = await prisma.service.count({
      where: { businessId, id: { in: serviceIds }, active: true, type: 'APPOINTMENT', business: clinic },
    })
    if (valid !== serviceIds.length) return error('Unele servicii nu mai sunt disponibile. Reîncarcă pagina.', 409)
    const fields = { enabled, casName, contractNumber, serviceIds, referralServiceIds }
    await prisma.business.update({
      where: { id: businessId, ...clinic },
      data: { cnasConfig: { upsert: { create: fields, update: fields } } },
      select: { id: true },
    })
    return NextResponse.json({ ok: true })
  }
  if (data.action === 'review') {
    const identity = data.status === 'ACCEPTED' ? await prisma.booking.findFirst({
      where: {
        id: data.bookingId, businessId, business: clinic, customer: { businessId, archivedAt: null },
        cnasRequest: { is: { businessId, status: data.previous } },
      },
      select: { contactName: true, customerId: true, customer: { select: { name: true } } },
    }) : null
    if (data.status === 'ACCEPTED' && (!identity || !matchesPatient(identity.contactName, identity.customer.name))) {
      return error('Verifică dacă solicitarea este actuală și numele corespunde fișei pacientului.', 409)
    }
    const updated = await prisma.cnasRequest.updateMany({
      where: {
        bookingId: data.bookingId, businessId, status: data.previous,
        booking: {
          businessId, business: clinic, service: { businessId }, startAt: new Date(data.startAt),
          customerId: identity?.customerId, contactName: identity?.contactName,
          customer: { businessId, archivedAt: null, name: identity?.customer.name },
          status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
        },
      },
      data: { status: data.status, reviewedAt: new Date(), reviewedBy: userId },
    })
    if (!updated.count) return error('Solicitarea nu mai este disponibilă sau a fost modificată. Reîncarcă pagina.', 409)
    return NextResponse.json({ ok: true })
  }

  // The result is operator-entered, not a signed SIUI decision. Never accept a CNP here.
  const { customerId } = data
  const changed = () => error('Fișa sau verificarea s-a modificat. Reîncarcă pagina.', 409)
  try {
    return await prisma.$transaction(async tx => {
      const patient = await tx.customer.findFirst({
        where: { id: customerId, businessId, archivedAt: null, business: clinic },
        select: { medicalRecord: { select: { updatedAt: true } } },
      })
      if (!patient) return error('Pacient indisponibil.', 404)
      if ((patient.medicalRecord?.updatedAt.toISOString() ?? null) !== data.recordVersion) return changed()
      const fields = { result: data.result, checkedAt: new Date(), checkedBy: userId }
      const where = { customerId, businessId, checkedAt: data.lastCheck ? new Date(data.lastCheck) : undefined }
      if (data.result === 'CLEAR') {
        if (!data.lastCheck || !(await tx.cnasCheck.deleteMany({ where })).count) return changed()
        return NextResponse.json({ check: null })
      }
      if (data.lastCheck) {
        if (!(await tx.cnasCheck.updateMany({ where, data: fields })).count) return changed()
      } else {
        await tx.cnasCheck.create({ data: { customerId, businessId, ...fields } })
      }
      return NextResponse.json({ check: { result: data.result, checkedAt: fields.checkedAt } })
    }, { isolationLevel: 'Serializable' })
  } catch (e) {
    if (['P2002', 'P2034'].includes((e as { code?: string })?.code ?? '')) return changed()
    throw e
  }
}
