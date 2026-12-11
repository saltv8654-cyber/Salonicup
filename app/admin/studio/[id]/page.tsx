'use client'
import { useCallback, useEffect, useState } from 'react'
import { api, Badge, Btn, Card, EP_STATUS, SC_STATUS, StudioTabs, THEMES } from '../shared'

export default function EpisodePage({ params }: { params: { id: string } }) {
  const [d, setD] = useState<any>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState<'scenes' | 'facts' | 'log'>('scenes')
  const [busy, setBusy] = useState('')

  const load = useCallback(() => api(`/api/studio/episodes/${params.id}`).then(setD).catch(e => setErr(e.message)), [params.id])
  useEffect(() => { load() }, [load])
  // Όσο τρέχει παραγωγή, ανανέωση κάθε 20″
  useEffect(() => {
    if (!d || !['producing', 'storyboard_approved', 'assembling'].includes(d.episode.status)) return
    const iv = setInterval(load, 20000); return () => clearInterval(iv)
  }, [d, load])

  async function act(url: string, json: any, key: string) {
    setBusy(key); setErr('')
    try { await api(url, { method: 'PATCH', json }); await load() } catch (e: any) { setErr(e.message) } finally { setBusy('') }
  }

  if (!d) return <div className="p-4 max-w-2xl mx-auto"><StudioTabs /><p className="text-dim text-sm">{err || 'Φόρτωση…'}</p></div>
  const { episode: e, scenes, characters, jobs } = d
  const name = (id: string) => characters.find((c: any) => c.character_id === id)?.display_name ?? '—'
  const approved = scenes.filter((s: any) => s.status === 'approved').length
  const needReview = scenes.filter((s: any) => ['keyframe_ready', 'clip_ready'].includes(s.status)).length
  const charsPending = characters.filter((c: any) => c.status !== 'approved')
  const script = e.script ?? {}

  return (
    <div className="p-4 max-w-2xl mx-auto">
      <StudioTabs />
      <Card className="mb-3">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[10px] text-lit font-black tracking-[0.15em]">EPISODE {e.number} · {THEMES[e.theme] ?? e.theme} · {e.duration_s}″</p>
          <Badge s={e.status} map={EP_STATUS} />
        </div>
        <h2 className="text-lg font-black text-chalk mt-1">{e.title}</h2>
        {e.logline && <p className="text-silver text-[13px] mt-1">{e.logline}</p>}
        {script.cliffhanger && <p className="text-[12px] mt-2"><span className="text-lit font-extrabold">Cliffhanger: </span><span className="text-silver">{script.cliffhanger}</span></p>}

        <div className="h-2 bg-chalk/[0.06] rounded-full overflow-hidden mt-3 mb-1">
          <div className="h-full bg-gradient-to-r from-brand to-lit transition-all" style={{ width: `${scenes.length ? approved / scenes.length * 100 : 0}%` }} />
        </div>
        <p className="text-[10px] text-dim font-bold">{approved}/{scenes.length} πλάνα εγκεκριμένα · {needReview} για έλεγχο · {e.cost_credits.toLocaleString('el-GR')} credits</p>

        {script.qc_issues?.length > 0 && (
          <div className="mt-3 rounded-lg bg-card/10 p-2.5">
            <p className="text-[11px] font-extrabold text-card mb-1">Σημειώσεις ελέγχου ποιότητας</p>
            {script.qc_issues.map((x: string, i: number) => <p key={i} className="text-[11px] text-silver">• {x}</p>)}
          </div>
        )}

        {e.status === 'script_ready' && (
          <div className="mt-3">
            <Btn onClick={() => act(`/api/studio/episodes/${e.episode_id}`, { action: 'approve_storyboard' }, 'sb')} disabled={!!busy} className="w-full">
              {busy === 'sb' ? '…' : '✓ Έγκριση σεναρίου & storyboard'}
            </Btn>
            <p className="text-[10px] text-dim text-center mt-1.5">Μετά την έγκριση ξεκινά η παραγωγή στο OpenArt (ξοδεύει credits).</p>
          </div>
        )}
        {['storyboard_approved', 'producing'].includes(e.status) && (
          <p className="text-[12px] text-silver mt-3 rounded-lg bg-lit/10 p-2.5">
            Η παραγωγή τρέχει μέσω του OpenArt. Γράψε στο Claude, στο project «Salonicup»: <b className="text-chalk">«Τρέξε το επεισόδιο {e.number}»</b>.
            {charsPending.length > 0 && <> Πρώτα θα φτιαχτούν {charsPending.length} character sheets — έγκρινέ τα στους <a href="/admin/studio/characters" className="text-lit underline">Χαρακτήρες</a>.</>}
          </p>
        )}
        {e.status === 'assembling' && <p className="text-[12px] text-silver mt-3 rounded-lg bg-[#5B9BFF]/10 p-2.5">Όλα τα πλάνα εγκρίθηκαν. Γράψε στο Claude «Κάνε μοντάζ στο επεισόδιο {e.number}».</p>}
        {e.final_video_url && (
          <div className="mt-3">
            <video src={e.final_video_url} controls playsInline className="w-full max-w-[320px] mx-auto rounded-xl aspect-[9/16] bg-black" />
            <div className="flex gap-2 mt-2">
              <a href={e.final_video_url} download className="flex-1 text-center px-3 py-2.5 rounded-xl bg-chalk/[0.06] text-silver text-[13px] font-extrabold">⬇ Λήψη</a>
              {e.status === 'review' && <Btn kind="ok" className="flex-1" onClick={() => act(`/api/studio/episodes/${e.episode_id}`, { action: 'approve_final' }, 'fin')}>✓ Έγκριση τελικού</Btn>}
            </div>
          </div>
        )}
        {(e.poster_url || e.teaser_url) && (
          <div className="flex gap-2 mt-2">
            {e.poster_url && <a href={e.poster_url} target="_blank" className="flex-1 text-center px-3 py-2 rounded-xl bg-chalk/[0.06] text-silver text-[12px] font-bold">Poster</a>}
            {e.teaser_url && <a href={e.teaser_url} target="_blank" className="flex-1 text-center px-3 py-2 rounded-xl bg-chalk/[0.06] text-silver text-[12px] font-bold">Teaser</a>}
          </div>
        )}
      </Card>

      {err && <Card className="text-danger text-sm mb-3">{err}</Card>}

      <div className="flex gap-1.5 mb-3">
        {([['scenes', `Πλάνα (${scenes.length})`], ['facts', 'Γεγονότα & μυθοπλασία'], ['log', 'Ιστορικό']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold border ${tab === k ? 'bg-lit/15 text-lit border-lit/40' : 'bg-turf text-dim border-chalk/[0.06]'}`}>{l}</button>
        ))}
      </div>

      {tab === 'scenes' && (
        <div className="flex flex-col gap-2">
          {scenes.map((s: any) => <Scene key={s.scene_id} s={s} name={name} busy={busy} editable={e.status === 'script_ready'}
            onAct={(json, key) => act(`/api/studio/scenes/${s.scene_id}`, json, key)} />)}
        </div>
      )}

      {tab === 'facts' && (
        <div className="flex flex-col gap-3">
          <Card>
            <p className="text-[11px] font-black text-[#2FA84F] tracking-[0.1em] mb-2">✓ ΠΡΑΓΜΑΤΙΚΑ ΓΕΓΟΝΟΤΑ (από τη βάση SALONICUP)</p>
            {e.facts.map((f: any, i: number) => <p key={i} className="text-[12px] text-silver mb-1">[{i}] {f.text}</p>)}
          </Card>
          <Card>
            <p className="text-[11px] font-black text-card tracking-[0.1em] mb-2">✎ ΜΥΘΟΠΛΑΣΙΑ / ΔΡΑΜΑΤΟΠΟΙΗΣΗ</p>
            {(script.fiction_notes ?? []).map((f: string, i: number) => <p key={i} className="text-[12px] text-silver mb-1">• {f}</p>)}
            <p className="text-[11px] text-dim mt-2">Όλοι οι διάλογοι είναι φανταστικοί (ιαπωνικά με αγγλικούς υποτίτλους). Στο τελικό βίντεο μπαίνει σήμανση «Based on real SALONICUP results · dialogue is fictional».</p>
          </Card>
        </div>
      )}

      {tab === 'log' && (
        <Card>
          {jobs.length === 0 && <p className="text-dim text-sm">Τίποτα ακόμα.</p>}
          {jobs.map((j: any) => (
            <div key={j.id} className="flex items-center justify-between gap-2 py-1.5 border-b border-chalk/[0.04] last:border-0">
              <span className="text-[12px] text-silver">{new Date(j.created_at).toLocaleString('el-GR', { dateStyle: 'short', timeStyle: 'short' })} · <b className="text-chalk">{j.kind}</b>{j.payload?.reason ? ` — ${j.payload.reason}` : ''}</span>
              <span className="text-[11px] text-dim tnum">{j.credits ? `${j.credits} cr` : ''}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function Scene({ s, name, onAct, busy, editable }: { s: any; name: (id: string) => string; onAct: (json: any, key: string) => void; busy: string; editable: boolean }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [desc, setDesc] = useState(s.description)
  const [sub, setSub] = useState(s.subtitle ?? '')
  const review = ['keyframe_ready', 'clip_ready'].includes(s.status)
  return (
    <Card className={review ? '!border-card/50' : ''}>
      <button onClick={() => setOpen(!open)} className="w-full text-left">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-black text-chalk">#{s.idx} <span className="text-dim font-bold">· {s.beat} · {s.duration_s}″{s.is_fact && <span className="text-[#2FA84F]"> · πραγματικό γεγονός</span>}</span></span>
          <Badge s={s.status} map={SC_STATUS} />
        </div>
        {s.subtitle && <p className="text-chalk text-[13px] font-bold mt-1.5">«{s.subtitle}»</p>}
        {s.dialogue?.map((l: any, i: number) => (
          <div key={i} className="mt-0.5">
            <p className="text-silver text-[12px]"><b className="text-lit">{l.speaker}:</b> {l.line_en ?? l.line}</p>
            {l.line_ja && <p className="text-dim text-[11px] pl-2">🇯🇵 {l.line_ja}</p>}
          </div>
        ))}
        {s.character_ids.length > 0 && <p className="text-[10px] text-dim mt-1">{s.character_ids.map(name).join(' · ')}</p>}
      </button>

      {(s.keyframe_url || s.clip_url) && (
        <div className="flex gap-2 mt-2.5">
          {s.keyframe_url && <img src={s.keyframe_url} alt="" className="w-[42%] aspect-[9/16] object-cover rounded-lg bg-black" />}
          {s.clip_url && <video src={s.clip_url} controls playsInline loop className="w-[42%] aspect-[9/16] rounded-lg bg-black" />}
        </div>
      )}
      {s.reject_reason && <p className="text-[11px] text-danger mt-1.5">Απορρίφθηκε: {s.reject_reason}</p>}

      {review && (
        <div className="mt-2.5 flex flex-col gap-2">
          <div className="flex gap-2">
            <Btn kind="ok" className="flex-1" disabled={!!busy} onClick={() => onAct({ action: 'approve' }, 'a' + s.scene_id)}>✓ Έγκριση</Btn>
            <Btn kind="danger" className="flex-1" disabled={!!busy || !reason.trim()} onClick={() => onAct({ action: 'reject', reason }, 'r' + s.scene_id)}>↻ Ξανά</Btn>
          </div>
          <input value={reason} onChange={e => setReason(e.target.value)} placeholder="Τι να διορθωθεί; (π.χ. άλλαξε το πρόσωπο, λάθος φανέλα)"
            className="w-full bg-chalk/[0.04] rounded-lg px-3 py-2 text-chalk text-[12px] outline-none border border-chalk/[0.07] placeholder:text-off" />
        </div>
      )}
      {s.status === 'approved' && (
        <button onClick={() => { const r = prompt('Γιατί να ξαναγίνει;'); if (r) onAct({ action: 'reject', reason: r }, 'r' + s.scene_id) }}
          className="text-[11px] text-dim underline mt-2">Regenerate scene</button>
      )}

      {open && (
        <div className="mt-2.5 border-t border-chalk/[0.06] pt-2.5 flex flex-col gap-2">
          {editable ? (<>
            <label className="text-[9px] font-extrabold text-dim tracking-[0.12em]">ΣΚΗΝΟΘΕΤΙΚΗ ΠΕΡΙΓΡΑΦΗ (EN)</label>
            <textarea value={desc} onChange={e => setDesc(e.target.value)} rows={3} className="w-full bg-chalk/[0.04] rounded-lg p-2.5 text-chalk text-[12px] outline-none border border-chalk/[0.07]" />
            <label className="text-[9px] font-extrabold text-dim tracking-[0.12em]">ΥΠΕΡΤΙΤΛΟΣ (EN)</label>
            <input value={sub} onChange={e => setSub(e.target.value)} className="w-full bg-chalk/[0.04] rounded-lg px-2.5 py-2 text-chalk text-[12px] outline-none border border-chalk/[0.07]" />
            <Btn kind="ghost" disabled={!!busy} onClick={() => onAct({ action: 'edit', description: desc, subtitle: sub }, 'e' + s.scene_id)}>Αποθήκευση πλάνου</Btn>
          </>) : (<>
            <p className="text-[11px] text-silver"><b className="text-dim">Περιγραφή:</b> {s.description}</p>
            {s.camera && <p className="text-[11px] text-silver"><b className="text-dim">Κάμερα:</b> {s.camera}</p>}
          </>)}
          {s.prompt_image && <details><summary className="text-[11px] text-dim">Prompt εικόνας</summary><p className="text-[11px] text-silver mt-1 whitespace-pre-wrap">{s.prompt_image}</p></details>}
          {s.prompt_video && <details><summary className="text-[11px] text-dim">Prompt video</summary><p className="text-[11px] text-silver mt-1 whitespace-pre-wrap">{s.prompt_video}</p></details>}
          <p className="text-[10px] text-dim">Προσπάθειες: {s.attempts} · {s.credits} credits</p>
        </div>
      )}
    </Card>
  )
}
