import type { Session } from 'next-auth'
import { prisma } from './prisma'

// Document links are identifiers, never bearer credentials. Check the current
// database role even if the session was issued before an account change.
export async function allowedContract(session: Session | null, id: string) {
  const identity = session as (Session & { userId?:string; role?:string; isSuperAdmin?:boolean; businessId?:string }) | null
  if (!identity?.userId || !identity.user?.email || !['SUPER_ADMIN','OWNER'].includes(identity.role ?? '')) return null
  const user = await prisma.user.findUnique({where:{id:identity.userId},select:{id:true,role:true,businessId:true,email:true}})
  if (!user || user.role !== identity.role || user.email !== identity.user.email) return null
  if (user.role === 'SUPER_ADMIN' ? !identity.isSuperAdmin : user.role !== 'OWNER' || !user.businessId || user.businessId !== identity.businessId) return null
  const signed = await prisma.contractSignature.findFirst({where:{id,...(user.role === 'SUPER_ADMIN' ? {} : {businessId:user.businessId!})}})
  return signed ? {user,signed} : null
}
