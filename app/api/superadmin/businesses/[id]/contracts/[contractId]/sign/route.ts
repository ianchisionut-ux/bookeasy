import type { NextRequest } from 'next/server'
import { handleSigning } from '@/lib/contract-signing'

export async function POST(req: NextRequest, { params }: { params: Promise<{id:string;contractId:string}> }) {
  return handleSigning(req, await params)
}
