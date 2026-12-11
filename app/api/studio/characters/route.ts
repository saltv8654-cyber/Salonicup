import { NextResponse } from 'next/server'
import { requireAdmin, logJob, fail } from '@/lib/studio/server'
import { sheetPrompt } from '@/lib/studio/style'

export const dynamic = 'force-dynamic'

/** Βιβλιοθήκη χαρακτήρων (?team=…). */
export async function GET(req: Request) {
  try {
    const { db } = await requireAdmin()
    const team = new URL(req.url).searchParams.get('team')
    let q = db.from('studio_characters').select('*, team:team_id(name, logo_url, kit_primary, kit_secondary, kit_pattern), player:player_id(number, photo_url)').order('display_name')
    if (team) q = q.eq('team_id', team)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    const ids = (data ?? []).map(c => c.character_id)
    const { data: hist } = await db.from('studio_character_history').select('character_id, version, note, created_at').in('character_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']).order('created_at', { ascending: false })
    return NextResponse.json({ characters: (data ?? []).map(c => ({ ...c, history: (hist ?? []).filter(h => h.character_id === c.character_id).slice(0, 10) })) })
  } catch (e) { return fail(e) }
}

/** Δημιουργία χαρακτήρα για παίκτη: { player_id }. */
export async function POST(req: Request) {
  try {
    const { db } = await requireAdmin()
    const { player_id } = await req.json()
    const { data: p } = await db.from('players').select('player_id, team_id, full_name, photo_url').eq('player_id', player_id).single()
    if (!p) return NextResponse.json({ error: 'Ο παίκτης δεν βρέθηκε' }, { status: 404 })
    const { data, error } = await db.from('studio_characters').upsert({
      player_id: p.player_id, team_id: p.team_id, display_name: p.full_name,
      reference_photos: p.photo_url ? [{ url: p.photo_url, source: 'player_photo' }] : [],
    }, { onConflict: 'player_id', ignoreDuplicates: true }).select('character_id').maybeSingle()
    if (error) throw new Error(error.message)
    return NextResponse.json({ character_id: data?.character_id ?? null })
  } catch (e) { return fail(e) }
}

/**
 * Ενημέρωση: { character_id, likeness_consent?, consent_note?, appearance?, reference_photos?, role?, personality?, action?: 'approve_sheet'|'reject_sheet' }
 * Κάθε αλλαγή εμφάνισης/φωτογραφιών/συναίνεσης γράφεται στο ιστορικό και ακυρώνει το εγκεκριμένο sheet.
 */
export async function PATCH(req: Request) {
  try {
    const { db, userId } = await requireAdmin()
    const b = await req.json()
    const { data: c } = await db.from('studio_characters').select('*, team:team_id(name, kit_primary, kit_secondary, kit_pattern)').eq('character_id', b.character_id).single()
    if (!c) return NextResponse.json({ error: 'Δεν βρέθηκε' }, { status: 404 })
    const patch: any = {}
    if (b.action === 'approve_sheet') {
      if (!c.sheet_url) return NextResponse.json({ error: 'Δεν υπάρχει sheet' }, { status: 409 })
      patch.status = 'approved'
    } else if (b.action === 'reject_sheet') {
      Object.assign(patch, { status: 'draft', sheet_url: null, sheet_openart_id: null })
    } else {
      // Μόνο ΠΡΑΓΜΑΤΙΚΕΣ αλλαγές (το «Αποθήκευση» στέλνει και αμετάβλητα πεδία)
      const same = (a: any, b: any) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
      if (typeof b.likeness_consent === 'boolean' && b.likeness_consent !== c.likeness_consent) patch.likeness_consent = b.likeness_consent
      if (typeof b.consent_note === 'string' && b.consent_note !== c.consent_note) patch.consent_note = b.consent_note
      if (b.appearance && typeof b.appearance === 'object') {
        const clean = Object.fromEntries(Object.entries(b.appearance).filter(([, v]) => typeof v === 'string' && v.trim()))
        if (!same(clean, Object.fromEntries(Object.entries(c.appearance ?? {}).filter(([, v]) => typeof v === 'string' && (v as string).trim())))) patch.appearance = clean
      }
      if (Array.isArray(b.reference_photos) && !same(b.reference_photos.slice(0, 6), c.reference_photos)) patch.reference_photos = b.reference_photos.slice(0, 6)
      if (typeof b.role === 'string' && b.role !== c.role) patch.role = b.role
      if (typeof b.personality === 'string' && b.personality !== (c.personality ?? '')) patch.personality = b.personality
      if (!Object.keys(patch).length) return NextResponse.json({ ok: true, unchanged: true })
      const visual = ['likeness_consent', 'appearance', 'reference_photos'].some(k => k in patch)
      if (visual) Object.assign(patch, { version: c.version + 1, status: 'draft', sheet_url: null, sheet_openart_id: null })
    }
    const next = { ...c, ...patch }
    if (!b.action && patch.version) patch.sheet_prompt = sheetPrompt(next, c.team)
    await db.from('studio_characters').update(patch).eq('character_id', c.character_id)
    await db.from('studio_character_history').insert({
      character_id: c.character_id, version: next.version, created_by: userId,
      note: b.action ?? Object.keys(patch).filter(k => !['sheet_prompt', 'version', 'status'].includes(k)).join(', '),
      snapshot: { likeness_consent: next.likeness_consent, appearance: next.appearance, reference_photos: next.reference_photos, sheet_url: c.sheet_url, role: next.role },
    })
    if (b.action) await logJob(db, { character_id: c.character_id, kind: b.action === 'approve_sheet' ? 'approve' : 'reject', payload: { what: 'character_sheet', by: userId } })
    return NextResponse.json({ ok: true })
  } catch (e) { return fail(e) }
}
