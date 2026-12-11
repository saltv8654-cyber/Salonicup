'use client'
import { useCallback, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Modal } from '../../ui'
import { api, Btn, Card, StudioTabs } from '../shared'

const APPEARANCE: [string, string][] = [
  ['age', 'Ηλικία (περίπου)'], ['build', 'Σωματότυπος'], ['skin', 'Επιδερμίδα'], ['hair', 'Κούρεμα'],
  ['hair_color', 'Χρώμα μαλλιών'], ['facial_hair', 'Γένια/μούσι'], ['tattoos', 'Ορατά τατουάζ'], ['distinct', 'Ιδιαίτερα στοιχεία'],
]
const ROLES = [['protagonist', 'Πρωταγωνιστής'], ['rival', 'Αντίπαλος'], ['supporting', 'Δευτερεύων'], ['extra', 'Κομπάρσος']]
const CHAR_STATUS: Record<string, [string, string]> = { draft: ['Χωρίς sheet', '#63636E'], sheet_pending: ['Sheet για έγκριση', '#F2C230'], approved: ['Εγκεκριμένος', '#2FA84F'] }

export default function Characters() {
  const [teams, setTeams] = useState<any[]>([])
  const [team, setTeam] = useState('')
  const [chars, setChars] = useState<any[] | null>(null)
  const [roster, setRoster] = useState<any[]>([])
  const [err, setErr] = useState('')

  useEffect(() => {
    createClient().from('teams').select('team_id, name, league:league_id(name, sort_order)').eq('active', true).order('name')
      .then(({ data }) => setTeams((data ?? []).sort((a: any, b: any) => (a.league?.sort_order ?? 0) - (b.league?.sort_order ?? 0))))
  }, [])

  const load = useCallback(async () => {
    setErr('')
    try {
      const d = await api(`/api/studio/characters${team ? `?team=${team}` : ''}`)
      setChars(d.characters)
      if (team) {
        const { data } = await createClient().from('players').select('player_id, full_name, number').eq('team_id', team).eq('active', true).order('full_name')
        setRoster(data ?? [])
      } else setRoster([])
    } catch (e: any) { setErr(e.message) }
  }, [team])
  useEffect(() => { load() }, [load])

  const missing = roster.filter(p => !(chars ?? []).some(c => c.player_id === p.player_id))

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <StudioTabs />
      <select value={team} onChange={e => { setTeam(e.target.value); setChars(null) }}
        className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm outline-none border border-chalk/[0.07] mb-3">
        <option value="">Όλοι οι χαρακτήρες</option>
        {teams.map(t => <option key={t.team_id} value={t.team_id}>{t.name} · {t.league?.name}</option>)}
      </select>
      {err && <Card className="text-danger text-sm mb-3">{err}</Card>}
      {chars && !chars.length && <Card className="text-dim text-sm mb-3">Δεν υπάρχουν χαρακτήρες{team ? ' για αυτή την ομάδα' : ''}. Δημιουργούνται αυτόματα όταν ένας παίκτης μπει σε επεισόδιο{team ? ', ή πρόσθεσέ τους από κάτω' : ''}.</Card>}

      <div className="flex flex-col gap-2">
        {(chars ?? []).map(c => <CharacterCard key={c.character_id} c={c} onSaved={load} />)}
      </div>

      {team && missing.length > 0 && (
        <Card className="mt-4">
          <p className="text-[10px] font-extrabold text-dim tracking-[0.12em] mb-2">ΠΑΙΚΤΕΣ ΧΩΡΙΣ ΧΑΡΑΚΤΗΡΑ</p>
          <div className="flex flex-wrap gap-1.5">
            {missing.map(p => (
              <button key={p.player_id} onClick={() => api('/api/studio/characters', { method: 'POST', json: { player_id: p.player_id } }).then(load).catch(e => setErr(e.message))}
                className="px-2.5 py-1.5 rounded-lg bg-chalk/[0.05] text-silver text-[12px] font-bold">＋ {p.full_name}{p.number ? ` #${p.number}` : ''}</button>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}

function CharacterCard({ c, onSaved }: { c: any; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [app, setApp] = useState<Record<string, string>>(c.appearance ?? {})
  const [role, setRole] = useState(c.role)
  const [pers, setPers] = useState(c.personality ?? '')
  const [photos, setPhotos] = useState<any[]>(c.reference_photos ?? [])
  const [picker, setPicker] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const st = CHAR_STATUS[c.status] ?? CHAR_STATUS.draft

  async function save(json: any) {
    setBusy(true); setErr('')
    try { await api('/api/studio/characters', { method: 'PATCH', json: { character_id: c.character_id, ...json } }); onSaved() }
    catch (e: any) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <Card>
      <button onClick={() => setOpen(!open)} className="w-full flex items-center gap-3 text-left">
        <div className="w-12 h-12 rounded-xl overflow-hidden bg-chalk/[0.05] shrink-0 grid place-items-center">
          {c.sheet_url ? <img src={c.sheet_url} alt="" className="w-full h-full object-cover" />
            : photos[0]?.url ? <img src={photos[0].url} alt="" className="w-full h-full object-cover opacity-70" /> : <span className="text-xl">👤</span>}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-chalk font-extrabold truncate">{c.display_name}{c.player?.number ? <span className="text-dim"> #{c.player.number}</span> : null}</p>
          <p className="text-[11px] text-dim truncate">{c.team?.name ?? '—'} · {photos.length} φωτ. · v{c.version}</p>
        </div>
        <span className="text-[10px] font-extrabold px-2 py-1 rounded-md" style={{ color: st[1], background: st[1] + '1A' }}>{st[0]}</span>
      </button>

      {open && (
        <div className="mt-3 border-t border-chalk/[0.06] pt-3 flex flex-col gap-3">
          <label className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-silver">Συναίνεση για χρήση προσώπου<br />
              <span className="text-[10px] text-dim">{c.likeness_consent ? 'Βασίζεται στις φωτογραφίες του παίκτη' : 'Πρωτότυπος χαρακτήρας (όχι το πρόσωπό του)'}</span></span>
            <button onClick={() => save({ likeness_consent: !c.likeness_consent, consent_note: c.likeness_consent ? 'Ανάκληση από admin' : 'Συναίνεση από admin' })} disabled={busy}
              className={`w-12 h-7 rounded-full relative transition ${c.likeness_consent ? 'bg-[#2FA84F]' : 'bg-off'}`}>
              <span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition-all ${c.likeness_consent ? 'left-6' : 'left-1'}`} />
            </button>
          </label>

          {c.sheet_url && (
            <div>
              <img src={c.sheet_url} alt="" className="w-full rounded-xl bg-black" />
              {c.status === 'sheet_pending' && (
                <div className="flex gap-2 mt-2">
                  <Btn kind="ok" className="flex-1" disabled={busy} onClick={() => save({ action: 'approve_sheet' })}>✓ Έγκριση sheet</Btn>
                  <Btn kind="danger" className="flex-1" disabled={busy} onClick={() => save({ action: 'reject_sheet' })}>↻ Ξανά</Btn>
                </div>
              )}
            </div>
          )}

          {c.likeness_consent && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[9px] font-extrabold text-dim tracking-[0.12em]">ΦΩΤΟΓΡΑΦΙΕΣ ΑΝΑΦΟΡΑΣ (2–4 ιδανικά)</span>
                <button onClick={() => setPicker(true)} className="text-[11px] text-lit font-extrabold">＋ Από αγώνες</button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {photos.map((p, i) => (
                  <div key={i} className="relative">
                    <img src={p.url} alt="" className="w-full aspect-square object-cover rounded-lg" />
                    {p.hint && <span className="absolute bottom-1 left-1 right-1 text-[9px] bg-black/70 text-chalk rounded px-1 truncate">{p.hint}</span>}
                    <button onClick={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white text-[10px]">✕</button>
                  </div>
                ))}
                {!photos.length && <p className="col-span-3 text-[11px] text-dim">Καμία φωτογραφία. Διάλεξε από τις φωτογραφίες αγώνων και γράψε ποιος είναι (π.χ. «#10, αριστερά»).</p>}
              </div>
            </div>
          )}

          {c.likeness_consent && (
            <div className="grid grid-cols-2 gap-2">
              {APPEARANCE.map(([k, l]) => (
                <div key={k}>
                  <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1">{l.toUpperCase()}</label>
                  <input value={app[k] ?? ''} onChange={e => setApp({ ...app, [k]: e.target.value })} placeholder="μόνο ό,τι φαίνεται"
                    className="w-full bg-chalk/[0.04] rounded-lg px-2.5 py-2 text-chalk text-[12px] outline-none border border-chalk/[0.07] placeholder:text-off" />
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1">ΡΟΛΟΣ ΣΤΗ ΣΕΙΡΑ</label>
              <select value={role} onChange={e => setRole(e.target.value)} className="w-full bg-chalk/[0.04] rounded-lg px-2.5 py-2 text-chalk text-[12px] outline-none border border-chalk/[0.07]">
                {ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1">ΠΡΟΣΩΠΙΚΟΤΗΤΑ (ΜΥΘΟΠΛΑΣΙΑ)</label>
              <input value={pers} onChange={e => setPers(e.target.value)} placeholder="π.χ. ήρεμος ηγέτης"
                className="w-full bg-chalk/[0.04] rounded-lg px-2.5 py-2 text-chalk text-[12px] outline-none border border-chalk/[0.07] placeholder:text-off" />
            </div>
          </div>

          {err && <p className="text-danger text-[12px]">{err}</p>}
          <Btn disabled={busy} onClick={() => save({ appearance: app, reference_photos: photos, role, personality: pers })}>{busy ? '…' : 'Αποθήκευση'}</Btn>
          <p className="text-[10px] text-dim -mt-1">Αλλαγές σε εμφάνιση/φωτογραφίες δημιουργούν νέα έκδοση και χρειάζονται νέο sheet.</p>

          {c.history?.length > 0 && (
            <details>
              <summary className="text-[11px] text-dim">Ιστορικό αλλαγών ({c.history.length})</summary>
              {c.history.map((h: any, i: number) => <p key={i} className="text-[11px] text-silver mt-1">v{h.version} · {new Date(h.created_at).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })} · {h.note}</p>)}
            </details>
          )}
        </div>
      )}

      {picker && c.team_id && <PhotoPicker teamId={c.team_id} onClose={() => setPicker(false)}
        onPick={(p) => { setPhotos([...photos, p].slice(0, 6)); setPicker(false) }} />}
    </Card>
  )
}

function PhotoPicker({ teamId, onClose, onPick }: { teamId: string; onClose: () => void; onPick: (p: any) => void }) {
  const [data, setData] = useState<any[] | null>(null)
  const [sel, setSel] = useState<any>(null)
  const [hint, setHint] = useState('')
  useEffect(() => { api(`/api/studio/photos?team=${teamId}`).then(d => setData(d.matches)).catch(() => setData([])) }, [teamId])
  return (
    <Modal title="Φωτογραφίες αγώνων" onClose={onClose}>
      {!data && <p className="text-dim text-sm">Φόρτωση…</p>}
      {data && !data.length && <p className="text-dim text-sm">Δεν υπάρχουν φωτογραφίες για αγώνες αυτής της ομάδας.</p>}
      {sel ? (
        <div className="flex flex-col gap-2">
          <img src={sel.url} alt="" className="w-full rounded-xl" />
          <input value={hint} onChange={e => setHint(e.target.value)} autoFocus placeholder="Ποιος είναι; π.χ. «#10, δεξιά με την πορτοκαλί»"
            className="w-full bg-chalk/[0.04] rounded-xl px-3 py-2.5 text-chalk text-sm outline-none border border-chalk/[0.07] placeholder:text-off" />
          <div className="flex gap-2">
            <Btn kind="ghost" className="flex-1" onClick={() => setSel(null)}>Πίσω</Btn>
            <Btn className="flex-1" disabled={!hint.trim()} onClick={() => onPick({ url: sel.url, match_photo_id: sel.photo_id, hint: hint.trim() })}>Προσθήκη</Btn>
          </div>
        </div>
      ) : data?.map(m => (
        <div key={m.match_id}>
          <p className="text-[11px] text-dim font-bold mb-1">{m.label} · {m.date ? new Date(m.date).toLocaleDateString('el-GR') : ''}</p>
          <div className="grid grid-cols-3 gap-1.5 mb-2">
            {m.photos.map((p: any) => <img key={p.photo_id} src={p.url} alt="" loading="lazy" onClick={() => setSel(p)} className="w-full aspect-square object-cover rounded-lg" />)}
          </div>
        </div>
      ))}
    </Modal>
  )
}
