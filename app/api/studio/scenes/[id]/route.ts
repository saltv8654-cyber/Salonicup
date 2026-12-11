import { NextResponse } from 'next/server'
import { requireAdmin, logJob, fail } from '@/lib/studio/server'
import { clipPrompt } from '@/lib/studio/style'

export const dynamic = 'force-dynamic'

/**
 * actions:
 *  approve → keyframe_ready ⇒ keyframe_approved (ξεκλειδώνει το clip) · clip_ready ⇒ approved
 *  reject  → keyframe ⇒ pending (νέο keyframe) · clip ⇒ keyframe_approved (νέο clip). Με reason.
 *  edit    → αλλαγή description/camera/subtitle/dialogue/duration (πριν την παραγωγή)
 */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, userId } = await requireAdmin()
    const b = await req.json()
    const { data: s } = await db.from('studio_scenes').select('*').eq('scene_id', params.id).single()
    if (!s) return NextResponse.json({ error: 'Δεν βρέθηκε' }, { status: 404 })
    let patch: any = {}
    if (b.action === 'approve') {
      if (s.status === 'keyframe_ready') patch = { status: 'keyframe_approved', reject_reason: null }
      else if (s.status === 'clip_ready') patch = { status: 'approved', reject_reason: null }
      else return NextResponse.json({ error: 'Δεν υπάρχει κάτι για έγκριση' }, { status: 409 })
    } else if (b.action === 'reject') {
      const reason = String(b.reason ?? '').slice(0, 500)
      if (['keyframe_ready', 'keyframe_approved'].includes(s.status)) patch = { status: 'pending', reject_reason: reason, keyframe_url: null, keyframe_openart_id: null }
      else if (['clip_ready', 'approved'].includes(s.status)) patch = { status: 'keyframe_approved', reject_reason: reason, clip_url: null, clip_openart_id: null }
      else return NextResponse.json({ error: 'Δεν υπάρχει κάτι για απόρριψη' }, { status: 409 })
    } else if (b.action === 'edit') {
      for (const k of ['description', 'camera', 'subtitle']) if (typeof b[k] === 'string') patch[k] = b[k]
      if (Array.isArray(b.dialogue)) patch.dialogue = b.dialogue
      if (Number.isFinite(b.duration_s)) patch.duration_s = Math.min(10, Math.max(3, Math.round(b.duration_s)))
      if (patch.description || patch.camera) patch.prompt_video = clipPrompt({ ...s, ...patch })
    } else return NextResponse.json({ error: 'Άγνωστη ενέργεια' }, { status: 400 })
    await db.from('studio_scenes').update(patch).eq('scene_id', params.id)
    if (b.action !== 'edit') await logJob(db, { episode_id: s.episode_id, scene_id: s.scene_id, kind: b.action, payload: { from: s.status, to: patch.status, reason: patch.reject_reason, by: userId } })

    // Όλα τα πλάνα εγκεκριμένα → έτοιμο για μοντάζ
    const { data: rest } = await db.from('studio_scenes').select('status').eq('episode_id', s.episode_id)
    if (rest?.length && rest.every(r => r.status === 'approved')) await db.from('studio_episodes').update({ status: 'assembling' }).eq('episode_id', s.episode_id)
    return NextResponse.json({ ok: true, status: patch.status ?? s.status })
  } catch (e) { return fail(e) }
}
