import { NextResponse } from 'next/server'
import { requireAdmin, generateEpisode, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

/** Λίστα επεισοδίων + analytics. */
export async function GET() {
  try {
    const { db } = await requireAdmin()
    const [{ data: eps }, { data: scenes }, { data: jobs }] = await Promise.all([
      db.from('studio_episodes').select('episode_id, number, title, logline, status, duration_s, cost_credits, created_at, updated_at, final_video_url, theme').order('number', { ascending: false }),
      db.from('studio_scenes').select('episode_id, status, credits'),
      db.from('studio_jobs').select('episode_id, kind, credits, duration_ms, created_at'),
    ])
    const list = (eps ?? []).map(e => {
      const sc = (scenes ?? []).filter(s => s.episode_id === e.episode_id)
      const jb = (jobs ?? []).filter(j => j.episode_id === e.episode_id)
      return {
        ...e,
        scenes: sc.length,
        scenes_approved: sc.filter(s => s.status === 'approved').length,
        credits: jb.reduce((a, j) => a + (j.credits || 0), 0),
        production_ms: jb.reduce((a, j) => a + (j.duration_ms || 0), 0),
      }
    })
    const totalCredits = (jobs ?? []).reduce((a, j) => a + (j.credits || 0), 0)
    const charCredits = (jobs ?? []).filter(j => !j.episode_id).reduce((a, j) => a + (j.credits || 0), 0)
    const done = list.filter(e => e.status === 'final')
    return NextResponse.json({
      episodes: list,
      analytics: {
        episodes_total: list.length,
        episodes_final: done.length,
        credits_total: totalCredits,
        credits_characters: charCredits,
        credits_per_episode: done.length ? Math.round(done.reduce((a, e) => a + e.credits, 0) / done.length) : null,
        credits_per_scene: (scenes ?? []).length ? Math.round((scenes ?? []).reduce((a, s) => a + (s.credits || 0), 0) / (scenes ?? []).length) : null,
        production_ms: list.reduce((a, e) => a + e.production_ms, 0),
      },
    })
  } catch (e) { return fail(e) }
}

/** GENERATE NEW EPISODE (σενάριο + storyboard). Δεν ξοδεύει credits OpenArt. */
export async function POST(req: Request) {
  try {
    const { db, userId } = await requireAdmin()
    const body = await req.json()
    if (!body?.key) return NextResponse.json({ error: 'Διάλεξε ιστορία' }, { status: 400 })
    const id = await generateEpisode(db, userId, { key: body.key, duration: Number(body.duration) || 120, notes: body.notes })
    return NextResponse.json({ episode_id: id })
  } catch (e) { return fail(e) }
}
