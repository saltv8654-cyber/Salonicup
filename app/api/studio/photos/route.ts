import { NextResponse } from 'next/server'
import { requireAdmin, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

/** Φωτογραφίες αγώνων μιας ομάδας (για επιλογή προσώπων αναφοράς). */
export async function GET(req: Request) {
  try {
    const { db } = await requireAdmin()
    const team = new URL(req.url).searchParams.get('team')
    if (!team) return NextResponse.json({ error: 'Λείπει η ομάδα' }, { status: 400 })
    const { data: ms } = await db.from('matches').select('match_id, match_date, team_a, team_b, a:team_a(name), b:team_b(name)')
      .or(`team_a.eq.${team},team_b.eq.${team}`).in('match_status', ['Played', 'Forfeit']).order('match_date', { ascending: false }).limit(20)
    const ids = (ms ?? []).map(m => m.match_id)
    const { data: photos } = await db.from('match_photos').select('photo_id, match_id, url').in('match_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('sort').limit(400)
    return NextResponse.json({
      matches: (ms ?? []).map((m: any) => ({ match_id: m.match_id, date: m.match_date, label: `${m.a?.name ?? ''} – ${m.b?.name ?? ''}`, photos: (photos ?? []).filter(p => p.match_id === m.match_id) })).filter(m => m.photos.length),
    })
  } catch (e) { return fail(e) }
}
