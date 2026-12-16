import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import Step2Form from './step2-form'

export default async function OnboardingStep2() {
  const session = await auth()
  const businessId = (session as any)?.businessId
  if (!businessId) redirect('/login')

  const saved = await prisma.workingHours.findMany({
    where: { businessId },
    select: { weekday: true, startTime: true, endTime: true },
    orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
  })
  return <Step2Form saved={saved} />
}
