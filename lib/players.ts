// Ασφαλής «διαγραφή» παικτών: ΔΕΝ σβήνουμε παίκτη που έχει καταγεγραμμένες φάσεις
// (γκολ/ασίστ/κάρτες στο `events`), γιατί τότε θα χάνονταν τα γκολ και τα στατιστικά.
// Αντ' αυτού τον κάνουμε ανενεργό (soft-delete) ώστε να μείνει το ιστορικό.
// Μόνο παίκτες ΧΩΡΙΣ καμία φάση διαγράφονται οριστικά.
import type { SupabaseClient } from '@supabase/supabase-js'

export type RemoveResult = { deleted: number; deactivated: number }

export async function removePlayersSafe(
  supabase: SupabaseClient,
  ids: string[],
): Promise<{ ok: true; result: RemoveResult } | { ok: false; error: string }> {
  const uniq = [...new Set(ids)].filter(Boolean)
  if (!uniq.length) return { ok: true, result: { deleted: 0, deactivated: 0 } }

  // Ποιοι έχουν ιστορικό φάσεων;
  const { data: evs, error: evErr } = await supabase
    .from('events').select('player_id').in('player_id', uniq)
  if (evErr) return { ok: false, error: evErr.message }
  const withHistory = new Set((evs ?? []).map((e: any) => e.player_id).filter(Boolean))

  const toDeactivate = uniq.filter(id => withHistory.has(id))
  const toDelete     = uniq.filter(id => !withHistory.has(id))

  if (toDeactivate.length) {
    const { error } = await supabase.from('players')
      .update({ active: false }).in('player_id', toDeactivate)
    if (error) return { ok: false, error: error.message }
  }
  if (toDelete.length) {
    const { error } = await supabase.from('players')
      .delete().in('player_id', toDelete)
    if (error) return { ok: false, error: error.message }
  }
  return { ok: true, result: { deleted: toDelete.length, deactivated: toDeactivate.length } }
}
