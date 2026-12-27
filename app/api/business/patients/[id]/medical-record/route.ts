import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { clinicAccess } from '@/lib/cnas-access'
import { z } from 'zod'

const schema = z.object({
  cnp: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  occupation: z.string().optional(),
  emergencyContactName: z.string().optional(),
  emergencyContactPhone: z.string().optional(),
  familyDoctor: z.string().optional(),
  familyDoctorLastVisit: z.string().optional(),
  previousDentist: z.string().optional(),
  previousDentistLastVisit: z.string().optional(),
  hospitalized: z.boolean().nullable().optional(),
  hospitalizedDetails: z.string().optional(),
  surgeries: z.boolean().nullable().optional(),
  surgeriesDetails: z.string().optional(),
  onMedication: z.boolean().nullable().optional(),
  medicationDetails: z.string().optional(),
  smoker: z.boolean().nullable().optional(),
  allergyAnesthesia: z.boolean().nullable().optional(),
  allergyAntibiotics: z.boolean().nullable().optional(),
  allergyAspirin: z.boolean().nullable().optional(),
  allergyIodine: z.boolean().nullable().optional(),
  allergyLatex: z.boolean().nullable().optional(),
  allergyNickel: z.boolean().nullable().optional(),
  allergyOther: z.string().optional(),
  pregnant: z.boolean().nullable().optional(),
  pregnantMonth: z.string().optional(),
  breastfeeding: z.boolean().nullable().optional(),
  menstruationStarted: z.boolean().nullable().optional(),
  contraceptives: z.boolean().nullable().optional(),
  menopause: z.boolean().nullable().optional(),
  medicalConditions: z.record(z.boolean()).optional(),
  clinicalHistory: z.record(z.any()).optional(),
  pediatricInfo: z.record(z.any()).optional(),
  generalNotes: z.string().optional(),
})

function patientScope(id: string, businessId: string) {
  return { id, businessId, archivedAt: null, business: { category: 'CLINICA', accountActive: true } } as const
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await clinicAccess()
  if (!access) return NextResponse.json({ error: 'Acces indisponibil.' }, { status: 403 })

  const { id } = await params
  const patient = await prisma.customer.findFirst({
    where: patientScope(id, access.businessId),
    select: { medicalRecord: true },
  })
  if (!patient) return NextResponse.json({ error: 'Pacient indisponibil.' }, { status: 404 })
  return NextResponse.json({ record: patient.medicalRecord })
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await clinicAccess()
  if (!access) return NextResponse.json({ error: 'Acces indisponibil.' }, { status: 403 })
  const { businessId } = access

  const { id } = await params
  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: `Verifică ${parsed.error.issues[0]?.path.join('.') || 'fișa medicală'}: ${parsed.error.issues[0]?.message || 'valoare invalidă'}.` }, { status: 400 })

  try {
    const record = await prisma.$transaction(async tx => {
      const patient = await tx.customer.findFirst({
        where: patientScope(id, businessId),
        select: { medicalRecord: { select: { cnp: true } } },
      })
      if (!patient) return null
      const saved = await tx.patientMedicalRecord.upsert({
        where: { customerId: id },
        create: { customerId: id, ...parsed.data },
        update: parsed.data,
      })
      // Share the isolation level of the manual check so concurrent edits cannot restore a stale result.
      if (parsed.data.cnp !== undefined && parsed.data.cnp.trim() !== (patient.medicalRecord?.cnp?.trim() ?? '')) {
        await tx.cnasCheck.deleteMany({ where: { customerId: id, businessId } })
      }
      return saved
    }, { isolationLevel: 'Serializable' })
    if (!record) return NextResponse.json({ error: 'Pacient indisponibil.' }, { status: 404 })
    return NextResponse.json({ record })
  } catch (error) {
    if (['P2002', 'P2034'].includes((error as { code?: string })?.code ?? '')) {
      return NextResponse.json({ error: 'Fișa a fost modificată între timp. Reîncarcă pagina înainte de a salva.' }, { status: 409 })
    }
    throw error
  }
}
