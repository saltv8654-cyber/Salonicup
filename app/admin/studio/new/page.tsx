'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { api, Btn, Card, StudioTabs, THEMES } from '../shared'
import { isExcludedLeague } from '@/lib/studio/analyst'

export default function NewEpisode() {
  const router = useRouter()
  const [leagues, setLeagues] = useState<{ league_id: string; name: string; season: string }[]>([])
  const [league, setLeague] = useState('')
  const [theme, setTheme] = useState('')
  const [stories, setStories] = useState<any[] | null>(null)
  const [pick, setPick] = useState<string>('')
  const [duration, setDuration] = useState(120)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    createClient().from('leagues').select('league_id, name, season').eq('active', true).order('sort_order')
      .then(({ data }) => setLeagues((data ?? []).filter(l => !isExcludedLeague(l.name))))
  }, [])

  useEffect(() => {
    setStories(null); setPick('')
    api(`/api/studio/storylines${league ? `?league=${league}` : ''}`)
      .then(d => setStories(d.storylines)).catch(e => setErr(e.message))
  }, [league])

  const shown = useMemo(() => (stories ?? []).filter(s => !theme || s.theme === theme), [stories, theme])
  const chosen = shown.find(s => s.key === pick)

  async function generate() {
    if (!pick) return
    setBusy(true); setErr('')
    try {
      const { episode_id } = await api('/api/studio/episodes', { method: 'POST', json: { key: pick, duration, notes } })
      router.push(`/admin/studio/${episode_id}`)
    } catch (e: any) { setErr(e.message); setBusy(false) }
  }

  return (
    <div className="p-4 max-w-2xl mx-auto pb-40">
      <StudioTabs />

      <div className="flex gap-1.5 overflow-x-auto mb-2">
        <Chip on={!league} onClick={() => setLeague('')}>Όλα</Chip>
        {leagues.map(l => <Chip key={l.league_id} on={league === l.league_id} onClick={() => setLeague(l.league_id)}>{l.name}</Chip>)}
      </div>
      <div className="flex gap-1.5 overflow-x-auto mb-4">
        <Chip on={!theme} onClick={() => setTheme('')}>Κάθε θέμα</Chip>
        {Object.entries(THEMES).map(([k, v]) => <Chip key={k} on={theme === k} onClick={() => setTheme(k)}>{v}</Chip>)}
      </div>

      <p className="text-[10px] font-extrabold text-dim tracking-[0.12em] mb-2">ΠΡΟΤΑΣΕΙΣ ΑΠΟ ΤΑ ΠΡΑΓΜΑΤΙΚΑ ΔΕΔΟΜΕΝΑ</p>
      {!stories && !err && <p className="text-dim text-sm">Ο Data Analyst ψάχνει ιστορίες…</p>}
      {stories && !shown.length && <Card className="text-dim text-sm">Καμία ιστορία για αυτό το φίλτρο.</Card>}
      <div className="flex flex-col gap-2">
        {shown.map(s => (
          <button key={s.key} onClick={() => setPick(s.key)} className="text-left">
            <Card className={pick === s.key ? '!border-lit' : ''}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[10px] font-black text-lit tracking-[0.12em]">{THEMES[s.theme]?.toUpperCase()} · {s.league_name}</span>
                {pick === s.key && <span className="text-lit text-sm">●</span>}
              </div>
              <p className="text-chalk font-extrabold">{s.title}</p>
              <p className="text-silver text-[12px] mt-0.5">{s.summary}</p>
              {pick === s.key && (
                <ul className="mt-2.5 border-t border-chalk/[0.06] pt-2 flex flex-col gap-1">
                  {s.facts.slice(0, 8).map((f: any, i: number) => (
                    <li key={i} className="text-[11px] text-silver flex gap-1.5"><span className="text-[#2FA84F]">✓</span>{f.text}</li>
                  ))}
                  {s.facts.length > 8 && <li className="text-[10px] text-dim">+{s.facts.length - 8} ακόμα γεγονότα</li>}
                </ul>
              )}
            </Card>
          </button>
        ))}
      </div>

      {chosen && (
        <div className="fixed bottom-[58px] inset-x-0 z-20 bg-pitch/95 backdrop-blur-xl border-t border-chalk/[0.08] p-4">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-extrabold text-dim tracking-[0.12em]">ΔΙΑΡΚΕΙΑ</span>
              <span className="text-chalk font-black tnum">{duration}″ · ~{Math.round(duration / 5)} πλάνα</span>
            </div>
            <input type="range" min={60} max={180} step={15} value={duration} onChange={e => setDuration(+e.target.value)} className="w-full accent-[#FF7A2F] mb-2" />
            <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Οδηγίες προς τον σεναριογράφο (προαιρετικά)"
              className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-2.5 text-chalk text-sm outline-none border border-chalk/[0.07] mb-2 placeholder:text-off" />
            {err && <p className="text-danger text-[12px] mb-2">{err}</p>}
            <Btn onClick={generate} disabled={busy} className="w-full !py-3.5 !text-[15px]">
              {busy ? 'Γράφεται το σενάριο… (~1 λεπτό)' : 'GENERATE NEW EPISODE'}
            </Btn>
            <p className="text-[10px] text-dim text-center mt-1.5">Φτιάχνει σενάριο & storyboard. Δεν ξοδεύει credits μέχρι να το εγκρίνεις.</p>
          </div>
        </div>
      )}
      {err && !chosen && <p className="text-danger text-sm mt-3">{err}</p>}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick}
    className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold whitespace-nowrap border
      ${on ? 'bg-lit/15 text-lit border-lit/40' : 'bg-turf text-dim border-chalk/[0.06]'}`}>{children}</button>
}
