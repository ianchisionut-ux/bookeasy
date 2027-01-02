import { prisma } from '@/lib/prisma'
import { Building2, CalendarDays, CreditCard, Users } from 'lucide-react'
import styles from './business-list.module.css'

export default async function BusinessOverview() {
  const [row] = await prisma.$queryRaw<Array<{
    totalBusinesses: bigint
    totalBookingsLast30d: bigint
    activeSubscriptions: bigint
    totalCustomers: bigint
  }>>`
    SELECT
    (SELECT COUNT(*) FROM "Business") AS "totalBusinesses",
    (SELECT COUNT(*) FROM "Booking" WHERE "createdAt">=NOW()-INTERVAL '30 days') AS "totalBookingsLast30d",
    (SELECT COUNT(*) FROM "Subscription" WHERE status IN ('ACTIVE','TRIALING')) AS "activeSubscriptions",
    (SELECT COUNT(*) FROM "Customer") AS "totalCustomers"
  `
  const items = [
    ['Afaceri totale', row?.totalBusinesses, Building2],
    ['Abonamente active', row?.activeSubscriptions, CreditCard],
    ['Rezervări (30 zile)', row?.totalBookingsLast30d, CalendarDays],
    ['Clienți finali', row?.totalCustomers, Users],
  ] as const

  return (
    <dl aria-label="Indicatori pentru întreaga platformă" className={styles.overview}>
      {items.map(([label, value, Icon]) => (
        <div key={label}>
          <dt><Icon size={17} aria-hidden="true" />{label}</dt>
          <dd>{Number(value ?? 0).toLocaleString('ro-RO')}</dd>
        </div>
      ))}
    </dl>
  )
}
