'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import Link from 'next/link'
import { useState } from 'react'
import { Download } from 'lucide-react'
import type { SignupReport, SignupTotals } from '@/lib/signup-report'
import styles from './report.module.css'

type Props = Pick<SignupReport, 'daily' | 'pairs' | 'pairCount' | 'from' | 'to'>
const columns = [
  ['view', 'Afișări'], ['start', 'Începute'], ['submit', 'Trimise'], ['created', 'Conturi'],
  ['blocked', 'Blocări'], ['rejected', 'Respingeri'], ['connection_error', 'Erori conexiune'],
] as const
const values = (row: SignupTotals) => columns.map(([id]) => row[id])
const pageSize = 10

function saveCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map(row => row.map(cell => {
    const value = String(cell)
    const safe = /^[=+@-]/.test(value) ? "'" + value : value
    return '"' + safe.replaceAll('"', '""') + '"'
  }).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ReportTables({daily, pairs, pairCount, from, to}: Props) {
  const { t } = useInterfaceLanguage()
  const [byDay, setByDay] = useState(false)
  const [page, setPage] = useState(0)
  const data = byDay ? [...daily].reverse() : pairs
  const headers = byDay ? ['Data'] : ['Cod', 'Campanie UTM']
  const pages = Math.ceil(data.length / pageSize)
  const exportRows = () => saveCsv('inscrieri-' + (byDay ? 'zile' : 'campanii') + '-' + from + '-' + to + '.csv', [
    [...headers, ...columns.map(([,label]) => label)].map(t),
    ...data.map(row => [...('day' in row ? [row.day] : [row.promoCode,row.utmCampaign]), ...values(row)]),
  ])
  return (
    <section className="card min-w-0 p-4 sm:p-6" aria-labelledby="breakdown-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold tracking-tight" id="breakdown-title">Rezultate detaliate</h2>
        <div className={styles.periods}>
          {['Campanii', 'Pe zile'].map((label, index) => <button key={label} type="button" aria-pressed={byDay === (index === 1)} onClick={() => {setByDay(index === 1);setPage(0)}}>{label}</button>)}
          <button type="button" onClick={exportRows} disabled={!data.length}><Download size={15} aria-hidden /> Export CSV</button>
        </div>
      </div>
      {!byDay && <p className="ui-muted my-2 text-sm">Alege un rând pentru a analiza codul și campania împreună. {pairCount > pairs.length ? 'Tabelul și exportul includ primele 250 de combinații din ' + pairCount + '.' : ''}</p>}
      {data.length === 0 ? <p className="mt-4 text-sm">Nu există rezultate pentru filtrele alese.</p> :
      <div className={styles.tableWrap} role="region" aria-label="Datele înscrierilor" tabIndex={0}>
        <table>
          <thead><tr><th scope="col">{byDay ? 'Ziua' : 'Cod / campanie UTM'}</th>{columns.map(([id,label]) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
          <tbody>{data.slice(page * pageSize, (page + 1) * pageSize).map(row => (
            <tr key={'day' in row ? row.day : row.promoCode + ':' + row.utmCampaign}>
              <th scope="row">{'day' in row ? row.day.split('-').reverse().join('.') :
                <Link prefetch={false} href={'/superadmin/inscrieri?' + new URLSearchParams({from, to, promo: row.promoCode, campaign: row.utmCampaign})}>
                  <span translate={row.promoCode === 'DIRECT' ? 'yes' : 'no'}>{row.promoCode === 'DIRECT' ? 'Fără cod' : row.promoCode}</span>
                  <span translate={row.utmCampaign === 'NONE' ? 'yes' : 'no'} className="ui-muted block text-xs font-normal">{row.utmCampaign === 'NONE' ? 'Fără campanie' : row.utmCampaign}</span>
                </Link>}
              </th>
              {columns.map(([id]) => <td key={id} className={id === 'created' ? 'font-bold text-[var(--accent)]' : ''}>{row[id].toLocaleString('ro-RO')}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>}
      {pages > 1 && <div className={styles.periods + ' mt-3 justify-end'}>
        <button type="button" disabled={!page} onClick={() => setPage(page-1)}>Înapoi</button>
        <span aria-live="polite" className="text-sm">{page + 1} / {pages}</span>
        <button type="button" disabled={page >= pages-1} onClick={() => setPage(page+1)}>Înainte</button>
      </div>}
    </section>
  )
}
