/**
 * MANAGER AGENT — συντονίζει Analyst → Storytelling → Scene Director → παραγωγή.
 * Μόνο server-side. Όλα τα κλειδιά (Supabase service role, Anthropic, runner token) μένουν εδώ.
 */
import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { Analyst, loadData, type Storyline } from './analyst'
import { buildPrompt, writeEpisode, type CastMember } from './story'
import { keyframePrompt, clipPrompt, sheetPrompt } from './style'

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg) } }

export function fail(e: unknown) {
  const status = e instanceof HttpError ? e.status : 500
  const msg = e instanceof Error ? e.message : 'Σφάλμα'
  if (status === 500) console.error('[studio]', e)
  return NextResponse.json({ error: msg }, { status })
}

/** Admin μέσω session cookie. Επιστρέφει service-role client για τις εγγραφές. */
export async function requireAdmin() {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new HttpError(401, 'Απαιτείται σύνδεση')
  const { data: p } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (p?.role !== 'admin') throw new HttpError(403, 'Μόνο για admin')
  return { db: createAdminClient(), userId: user.id }
}

/** Runner (η παραγωγή μέσω OpenArt): Bearer STUDIO_RUNNER_TOKEN. */
export function requireRunner(req: Request) {
  const token = process.env.STUDIO_RUNNER_TOKEN?.trim()
  const got = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token || token.length < 24) throw new HttpError(503, 'Δεν έχει οριστεί STUDIO_RUNNER_TOKEN')
  const a = Buffer.from(token), b = Buffer.from(got)
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new HttpError(401, 'Λάθος token')
  return { db: createAdminClient() }
}

export async function logJob(db: SupabaseClient, row: Record<string, any>) {
  await db.from('studio_jobs').insert(row)
}

/** Φτιάχνει (αν λείπουν) χαρακτήρες για τους παίκτες μιας ιστορίας. */
export async function ensureCharacters(db: SupabaseClient, an: Analyst, playerIds: string[]) {
  const { data: existing } = await db.from('studio_characters').select('player_id').in('player_id', playerIds.length ? playerIds : ['00000000-0000-0000-0000-000000000000'])
  const have = new Set((existing ?? []).map(r => r.player_id))
  const rows = playerIds.filter(id => !have.has(id)).map(id => {
    const p = an.playerById.get(id)
    return p && {
      player_id: id, team_id: p.team_id, display_name: p.full_name,
      reference_photos: p.photo_url ? [{ url: p.photo_url, source: 'player_photo' }] : [],
    }
  }).filter((r): r is NonNullable<typeof r> => !!r)
  if (rows.length) await db.from('studio_characters').insert(rows)
}

export async function suggest(db: SupabaseClient, leagueId?: string) {
  const an = new Analyst(await loadData(db))
  return an.storylines(leagueId).slice(0, 30)
}

/** GENERATE NEW EPISODE — βήματα 1–4 (ιστορία, ανάλυση, σενάριο, storyboard). */
export async function generateEpisode(db: SupabaseClient, userId: string, opts: { key: string; duration?: number; notes?: string }) {
  const t0 = Date.now()
  const an = new Analyst(await loadData(db))
  const story: Storyline | undefined = an.storylines().find(s => s.key === opts.key)
  if (!story) throw new HttpError(404, 'Η ιστορία δεν βρέθηκε (μπορεί να άλλαξαν τα δεδομένα)')
  const target = Math.min(180, Math.max(45, opts.duration ?? 120))

  // Χαρακτήρες: οι παίκτες της ιστορίας + οι 2 πρώτοι σκόρερ κάθε ομάδας
  const playerIds = Array.from(new Set([...story.player_ids, ...story.team_ids.flatMap(t => an.topScorers(t, 2).map(p => p.player_id))]))
  await ensureCharacters(db, an, playerIds)
  const { data: chars } = await db.from('studio_characters')
    .select('character_id, player_id, display_name, role, personality, likeness_consent, team_id')
    .or(`player_id.in.(${playerIds.join(',') || '00000000-0000-0000-0000-000000000000'}),team_id.in.(${story.team_ids.join(',')})`)
  const cast: CastMember[] = (chars ?? []).map(c => ({
    character_id: c.character_id, player_id: c.player_id, name: c.display_name,
    team: an.tname(c.team_id), number: c.player_id ? an.playerById.get(c.player_id)?.number ?? null : null,
    role: c.role, personality: c.personality, likeness_consent: c.likeness_consent,
  }))

  const facts = [...story.facts, ...an.matchDetails(story.match_ids)]
  const { data: prev } = await db.from('studio_episodes').select('number, title, logline, script').neq('status', 'archived').order('number')
  const previous = (prev ?? []).map(p => ({ number: p.number, title: p.title, logline: p.logline, cliffhanger: p.script?.cliffhanger ?? null }))
  const number = (previous.at(-1)?.number ?? 0) + 1

  const prompt = buildPrompt({ storyline: story, facts, cast, previous, episodeNumber: number, targetSeconds: target, notes: opts.notes })
  const { script, issues } = await writeEpisode(prompt, target, facts, cast)

  const { data: ep, error } = await db.from('studio_episodes').insert({
    number, title: script.title, logline: script.logline, theme: story.theme,
    league_id: story.league_id, team_ids: story.team_ids, match_ids: story.match_ids,
    facts, script: { ...script, shots: undefined, qc_issues: issues, storyline: { key: story.key, title: story.title } },
    duration_s: script.shots.reduce((a, s) => a + s.duration_s, 0),
    status: 'script_ready', created_by: userId,
  }).select('episode_id').single()
  if (error) throw new Error(error.message)

  await db.from('studio_scenes').insert(script.shots.map((s, i) => ({
    episode_id: ep.episode_id, idx: i + 1, beat: s.beat, description: s.description, camera: s.camera,
    character_ids: s.cast, dialogue: s.dialogue ?? [], subtitle: s.subtitle ?? null, duration_s: s.duration_s,
    is_fact: s.fact_index != null, fact_ref: s.fact_index != null ? facts[s.fact_index]?.source ?? null : null,
  })))
  await logJob(db, { episode_id: ep.episode_id, kind: 'script', model: 'claude-sonnet-5', duration_ms: Date.now() - t0, payload: { storyline: story.key, issues } })
  return ep.episode_id as string
}

/** Γεμίζει τα prompts των σκηνών (Art Director) — καλείται όταν εγκριθεί το storyboard. */
export async function buildScenePrompts(db: SupabaseClient, episodeId: string) {
  const { data: scenes } = await db.from('studio_scenes').select('*').eq('episode_id', episodeId).order('idx')
  const ids = Array.from(new Set((scenes ?? []).flatMap(s => s.character_ids)))
  const { data: chars } = await db.from('studio_characters').select('character_id, display_name, likeness_consent, appearance, player_id, team_id').in('character_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
  const teamIds = Array.from(new Set((chars ?? []).map(c => c.team_id).filter(Boolean)))
  const { data: teams } = await db.from('teams').select('team_id, name, kit_primary, kit_secondary, kit_pattern').in('team_id', teamIds.length ? teamIds : ['00000000-0000-0000-0000-000000000000'])
  const pIds = (chars ?? []).map(c => c.player_id).filter(Boolean)
  const { data: players } = await db.from('players').select('player_id, number').in('player_id', pIds.length ? pIds : ['00000000-0000-0000-0000-000000000000'])
  const num = new Map((players ?? []).map(p => [p.player_id, p.number]))
  for (const s of scenes ?? []) {
    const cs = s.character_ids.map((id: string) => (chars ?? []).find(c => c.character_id === id)).filter(Boolean)
      .map((c: any) => ({ c: { ...c, number: num.get(c.player_id) ?? null }, team: (teams ?? []).find(t => t.team_id === c.team_id) }))
    await db.from('studio_scenes').update({ prompt_image: keyframePrompt(s, cs), prompt_video: clipPrompt(s) }).eq('scene_id', s.scene_id)
  }
}

/** Ουρά εργασιών για τον runner (OpenArt). Σέβεται τις ανθρώπινες εγκρίσεις. */
export async function runnerQueue(db: SupabaseClient) {
  // 1) Character sheets που λείπουν, για χαρακτήρες επεισοδίων με εγκεκριμένο storyboard
  const { data: eps } = await db.from('studio_episodes').select('episode_id, number, title, logline, status, model_image, model_video, script')
    .in('status', ['storyboard_approved', 'producing', 'assembling']).order('number')
  const out: any = { episodes: [] }
  for (const ep of eps ?? []) {
    const { data: scenes } = await db.from('studio_scenes').select('*').eq('episode_id', ep.episode_id).order('idx')
    const ids = Array.from(new Set((scenes ?? []).flatMap(s => s.character_ids)))
    const { data: chars } = await db.from('studio_characters').select('*').in('character_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000'])
    const teamIds = Array.from(new Set((chars ?? []).map(c => c.team_id).filter(Boolean)))
    const { data: teams } = await db.from('teams').select('team_id, name, kit_primary, kit_secondary, kit_pattern').in('team_id', teamIds.length ? teamIds : ['00000000-0000-0000-0000-000000000000'])
    const sheetsNeeded = (chars ?? []).filter(c => c.status !== 'approved').map(c => ({
      character_id: c.character_id, name: c.display_name, likeness_consent: c.likeness_consent,
      reference_photos: c.likeness_consent ? c.reference_photos : [], status: c.status, sheet_url: c.sheet_url,
      prompt: sheetPrompt(c, (teams ?? []).find(t => t.team_id === c.team_id)),
    }))
    const sheetOf = new Map((chars ?? []).map(c => [c.character_id, c.sheet_openart_id]))
    out.episodes.push({
      ...ep,
      characters_pending: sheetsNeeded,
      // keyframes μόνο όταν όλοι οι χαρακτήρες του πλάνου έχουν εγκεκριμένο sheet
      scenes: (scenes ?? []).map(s => ({
        scene_id: s.scene_id, idx: s.idx, status: s.status, duration_s: s.duration_s, beat: s.beat,
        subtitle: s.subtitle, dialogue: s.dialogue, clip_url: s.clip_url, keyframe_url: s.keyframe_url,
        prompt_image: s.prompt_image, prompt_video: s.prompt_video, reject_reason: s.reject_reason,
        keyframe_openart_id: s.keyframe_openart_id,
        references: s.character_ids.map((id: string) => sheetOf.get(id)).filter(Boolean),
        blocked_on_characters: s.character_ids.some((id: string) => (chars ?? []).find(c => c.character_id === id)?.status !== 'approved'),
      })),
    })
  }
  return out
}
