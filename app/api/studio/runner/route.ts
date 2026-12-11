import { NextResponse } from 'next/server'
import { requireRunner, runnerQueue, logJob, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

/**
 * RUNNER API (Video Production Agent μέσω OpenArt).
 * Ο runner (Claude με το OpenArt) διαβάζει την ουρά, παράγει, και γράφει πίσω εδώ.
 * Auth: Authorization: Bearer STUDIO_RUNNER_TOKEN
 */
export async function GET(req: Request) {
  try {
    const { db } = requireRunner(req)
    return NextResponse.json(await runnerQueue(db))
  } catch (e) { return fail(e) }
}

/**
 * body: { kind, id, url, openart_id?, credits?, model?, prompt?, duration_ms?, crops? }
 * kind: character_sheet (id=character_id) | keyframe | clip (id=scene_id) | final | poster | teaser (id=episode_id; url=storage path)
 */
export async function POST(req: Request) {
  try {
    const { db } = requireRunner(req)
    const b = await req.json()
    const credits = Math.max(0, Math.round(Number(b.credits) || 0))
    const base = { kind: b.kind, model: b.model ?? null, credits, duration_ms: b.duration_ms ?? null, payload: { prompt: b.prompt ?? null, openart_id: b.openart_id ?? null, url: b.url } }

    if (b.kind === 'character_sheet') {
      const { data: c } = await db.from('studio_characters').select('character_id').eq('character_id', b.id).single()
      if (!c) return NextResponse.json({ error: 'Άγνωστος χαρακτήρας' }, { status: 404 })
      await db.from('studio_characters').update({ sheet_url: b.url, sheet_openart_id: b.openart_id ?? null, status: 'sheet_pending', ...(b.prompt ? { sheet_prompt: b.prompt } : {}) }).eq('character_id', b.id)
      await logJob(db, { ...base, character_id: b.id })
    } else if (b.kind === 'keyframe' || b.kind === 'clip') {
      const { data: s } = await db.from('studio_scenes').select('scene_id, episode_id, credits, attempts, status').eq('scene_id', b.id).single()
      if (!s) return NextResponse.json({ error: 'Άγνωστη σκηνή' }, { status: 404 })
      const want = b.kind === 'keyframe' ? ['pending'] : ['keyframe_approved']
      if (!want.includes(s.status)) return NextResponse.json({ error: `Η σκηνή είναι σε κατάσταση ${s.status} — χρειάζεται ανθρώπινη έγκριση πρώτα` }, { status: 409 })
      const patch = b.kind === 'keyframe'
        ? { keyframe_url: b.url, keyframe_openart_id: b.openart_id ?? null, status: 'keyframe_ready' }
        : { clip_url: b.url, clip_openart_id: b.openart_id ?? null, status: 'clip_ready' }
      await db.from('studio_scenes').update({ ...patch, credits: s.credits + credits, attempts: s.attempts + 1 }).eq('scene_id', b.id)
      await db.from('studio_episodes').update({ status: 'producing' }).eq('episode_id', s.episode_id).eq('status', 'storyboard_approved')
      await logJob(db, { ...base, episode_id: s.episode_id, scene_id: s.scene_id })
    } else if (['final', 'poster', 'teaser'].includes(b.kind)) {
      const col = b.kind === 'final' ? 'final_video_url' : b.kind === 'poster' ? 'poster_url' : 'teaser_url'
      const patch: any = { [col]: b.url }
      if (b.kind === 'final') patch.status = 'review'
      await db.from('studio_episodes').update(patch).eq('episode_id', b.id)
      await logJob(db, { ...base, episode_id: b.id })
    } else return NextResponse.json({ error: 'Άγνωστο kind' }, { status: 400 })

    // Σύνολο credits επεισοδίου
    if (b.kind !== 'character_sheet') {
      const epId = b.kind === 'keyframe' || b.kind === 'clip'
        ? (await db.from('studio_scenes').select('episode_id').eq('scene_id', b.id).single()).data?.episode_id : b.id
      const { data: js } = await db.from('studio_jobs').select('credits').eq('episode_id', epId)
      await db.from('studio_episodes').update({ cost_credits: (js ?? []).reduce((a, j) => a + (j.credits || 0), 0) }).eq('episode_id', epId)
    }
    return NextResponse.json({ ok: true })
  } catch (e) { return fail(e) }
}
