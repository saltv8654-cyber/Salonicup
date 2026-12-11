import { NextResponse } from 'next/server'
import { requireAdmin, buildScenePrompts, logJob, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

async function signed(db: any, path: string | null) {
  if (!path) return null
  if (/^https?:/.test(path)) return path
  const { data } = await db.storage.from('studio').createSignedUrl(path, 60 * 60 * 6)
  return data?.signedUrl ?? null
}

export async function GET(_: Request, { params }: { params: { id: string } }) {
  try {
    const { db } = await requireAdmin()
    const { data: ep } = await db.from('studio_episodes').select('*').eq('episode_id', params.id).single()
    if (!ep) return NextResponse.json({ error: 'Δεν βρέθηκε' }, { status: 404 })
    const [{ data: scenes }, { data: jobs }] = await Promise.all([
      db.from('studio_scenes').select('*').eq('episode_id', params.id).order('idx'),
      db.from('studio_jobs').select('*').eq('episode_id', params.id).order('created_at', { ascending: false }).limit(200),
    ])
    const ids = Array.from(new Set((scenes ?? []).flatMap(s => s.character_ids)))
    const { data: chars } = await db.from('studio_characters')
      .select('character_id, display_name, likeness_consent, status, sheet_url, team_id, role')
      .in('character_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    return NextResponse.json({
      episode: { ...ep, final_video_url: await signed(db, ep.final_video_url), poster_url: await signed(db, ep.poster_url), teaser_url: await signed(db, ep.teaser_url) },
      scenes, characters: chars ?? [], jobs,
    })
  } catch (e) { return fail(e) }
}

/**
 * actions: approve_storyboard | approve_final | archive | update
 * Η έγκριση του storyboard ξεκλειδώνει την παραγωγή (credits).
 */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, userId } = await requireAdmin()
    const b = await req.json()
    const { data: ep } = await db.from('studio_episodes').select('status').eq('episode_id', params.id).single()
    if (!ep) return NextResponse.json({ error: 'Δεν βρέθηκε' }, { status: 404 })
    if (b.action === 'approve_storyboard') {
      if (!['script_ready', 'draft'].includes(ep.status)) return NextResponse.json({ error: 'Το storyboard έχει ήδη εγκριθεί' }, { status: 409 })
      await buildScenePrompts(db, params.id)
      await db.from('studio_episodes').update({ status: 'storyboard_approved', approved_by: userId, approved_at: new Date().toISOString() }).eq('episode_id', params.id)
      await logJob(db, { episode_id: params.id, kind: 'approve', payload: { what: 'storyboard', by: userId } })
    } else if (b.action === 'approve_final') {
      if (ep.status !== 'review') return NextResponse.json({ error: 'Δεν υπάρχει τελικό βίντεο για έγκριση' }, { status: 409 })
      await db.from('studio_episodes').update({ status: 'final' }).eq('episode_id', params.id)
      await logJob(db, { episode_id: params.id, kind: 'approve', payload: { what: 'final', by: userId } })
    } else if (b.action === 'archive') {
      await db.from('studio_episodes').update({ status: 'archived' }).eq('episode_id', params.id)
    } else if (b.action === 'update') {
      const patch: any = {}
      for (const k of ['title', 'logline', 'model_video', 'model_image']) if (typeof b[k] === 'string') patch[k] = b[k]
      await db.from('studio_episodes').update(patch).eq('episode_id', params.id)
    } else return NextResponse.json({ error: 'Άγνωστη ενέργεια' }, { status: 400 })
    return NextResponse.json({ ok: true })
  } catch (e) { return fail(e) }
}
