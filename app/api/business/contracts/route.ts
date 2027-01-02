import type { NextRequest } from 'next/server'
import { handleSigning } from '@/lib/contract-signing'

export async function POST(req: NextRequest) {
  return handleSigning(req)
}
