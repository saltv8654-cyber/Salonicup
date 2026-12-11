import { NextResponse } from 'next/server'
import { requireAdmin, suggest, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

/** Data Analyst: προτεινόμενες ιστορίες από πραγματικά δεδομένα. */
export async function GET(req: Request) {
  try {
    const { db } = await requireAdmin()
    const league = new URL(req.url).searchParams.get('league') || undefined
    return NextResponse.json({ storylines: await suggest(db, league) })
  } catch (e) { return fail(e) }
}
