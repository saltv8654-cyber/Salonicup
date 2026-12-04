'use client'
import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useAuth } from '@/lib/hooks/useAuth'
import { useLiveMatch } from '@/lib/hooks/useLiveMatch'
import { Watermark, Crest, Avatar, LiveDot, SectionLabel, Loading } from '@/app/ui'
import {
  PERIODS, EVENTS, PLAY_EVENTS, PEN_EVENTS, fmtMinute, absMinute, toRelativeMinute, playerTallies,
} from '@/lib/match'
import { clockLabel, clockRel, isRunning } from '@/lib/clock'
import { useNow } from '@/lib/hooks/useNow'
import { FORMATIONS, validFormation, normalizeLine } from '@/lib/formations'
import LineupPitch, { shortName } from '@/app/lineup-pitch'
import ReportSheet from './report'
import { notifyPush } from '@/lib/push'
import { fmtDay } from '@/lib/time'
import { downloadVersusCard, themeForLeague } from '@/app/admin/post/versus-card'
import toast from 'react-hot-toast'
import type { Period, EventType, Player } from '@/lib/types'
import {
  DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

type Side = 'a' | 'b'

const STAGE_LBL: Record<string, string> = { QF: 'Προημιτελικά', SF: 'Ημιτελικά', Final: 'Τελικός' }

/** URL για το OBS overlay, με τους χορηγούς (από localStorage) ως παράμετρο. */
function overlayUrl(matchId: string, preview: boolean) {
  const sp = ['sponsorA', 'sponsorB']
    .map(k => localStorage.getItem(k) || '')
    .filter(Boolean).map(encodeURIComponent).join(',')
  const q = new URLSearchParams()
  if (preview) q.set('preview', '1')
  if (sp) q.set('sponsors', sp)
  const qs = q.toString()
  return `${window.location.origin}/overlay/${matchId}${qs ? '?' + qs : ''}`
}

export default function SpeakerPanel() {
  const { matchId } = useParams()
  const router = useRouter()
  const { profile, isSpeaker, loading: authLoading } = useAuth()
  const supabase = createClient()
  const { match, events, loading, refresh } = useLiveMatch(matchId as string)

  const [phase, setPhase]     = useState<'squad' | 'live'>('squad')
  const [rosterA, setRosterA] = useState<Player[]>([])
  const [rosterB, setRosterB] = useState<Player[]>([])
  const [inA, setInA]         = useState<Set<string>>(new Set())
  const [inB, setInB]         = useState<Set<string>>(new Set())
  const [notes, setNotes]     = useState<Record<string, string>>({})

  // Διάταξη (γήπεδο) + πάγκος ανά ομάδα
  const [formA, setFormA]   = useState('3-3-1')
  const [formB, setFormB]   = useState('3-3-1')
  const [lineA, setLineA]   = useState<(string | null)[]>([])
  const [lineB, setLineB]   = useState<(string | null)[]>([])
  const [benchA, setBenchA] = useState<string[]>([])
  const [benchB, setBenchB] = useState<string[]>([])

  const [period, setPeriod]   = useState<Period>('H1')
  const [minute, setMinute]   = useState('')
  const [pick, setPick]       = useState<{ player: Player; side: Side } | null>(null)
  const [editPlayer, setEditPlayer] = useState<Player | null>(null)
  const [assistSide, setAssistSide] = useState<Side | null>(null)
  const [entryView, setEntryView]   = useState<'list' | 'pitch'>('list')
  const [eventsOpen, setEventsOpen] = useState(false)   // συρόμενο πάνελ «Περιγραφή» από δεξιά
  const [pitchSide, setPitchSide]   = useState<Side>('a')
  const [subMode, setSubMode]       = useState<{ side: Side; out: string | null } | null>(null)
  const [report, setReport]   = useState(false)
  const [editEv, setEditEv]   = useState<any>(null)
  const [obsBrand, setObsBrand] = useState('SALTV1')   // κανάλι στο overlay (ζωντανά)
  const [obsLive, setObsLive]   = useState(true)       // παλλόμενο LIVE στο overlay
  const [obsAuto, setObsAuto]   = useState(false)      // αυτόματα γραφικά στο overlay
  const [saving, setSaving]   = useState(false)
  const [clockBusy, setClockBusy] = useState(false)
  const [streamUrl, setStreamUrl] = useState('')
  const now = useNow(1000)

  useEffect(() => {
    if (!authLoading && !isSpeaker) router.replace('/')
  }, [authLoading, isSpeaker])

  // Το ημίχρονο ακολουθεί αυτόματα το ζωντανό χρονόμετρο
  useEffect(() => {
    if (isRunning(match?.clock_period)) setPeriod(match.clock_period as Period)
  }, [match?.clock_period])

  // Αν υπάρχει διάταξη, δείξε το γήπεδο στη ζωντανή καταχώρηση
  useEffect(() => {
    const has = (match?.lineup_a?.filter(Boolean).length ?? 0) > 0
      || (match?.lineup_b?.filter(Boolean).length ?? 0) > 0
    if (has) setEntryView('pitch')
  }, [match?.match_id])

  // Σε λειτουργία ασίστ, το γήπεδο δείχνει την ίδια ομάδα
  useEffect(() => { if (assistSide) setPitchSide(assistSide) }, [assistSide])

  // Έλεγχος χρονομέτρου: cp = φάση, started = αν τρέχει
  async function setClock(cp: string | null, started: boolean) {
    if (!match) return
    setClockBusy(true)
    const payload: any = {
      clock_period: cp,
      clock_started_at: started ? new Date().toISOString() : null,
    }
    const kickoff = !!cp && match.match_status === 'Scheduled'
    if (kickoff) payload.match_status = 'Live'
    const { error } = await supabase.from('matches').update(payload).eq('match_id', match.match_id)
    setClockBusy(false)
    if (error) { toast.error('Το χρονόμετρο χρειάζεται ενημέρωση βάσης'); return }
    // Ο αγώνας ξεκίνησε → ειδοποίηση (μία φορά, στο πρώτο ξεκίνημα)
    if (kickoff) {
      notifyPush({
        title: '🟢 Έναρξη αγώνα',
        body: `${match.team_a_data?.name} εναντίον ${match.team_b_data?.name} — ${match.league?.name ?? ''}`.trim(),
        url: `/match/${match.match_id}`,
        type: 'start', leagueId: match.league_id,
      })
    }
  }

  // Διόρθωση χρόνου: όρισε ημίχρονο (Α΄/Β΄/Παράταση) + τρέχον λεπτό.
  // Ρυθμίζει το clock_started_at ώστε το ρολόι να δείχνει ΑΚΡΙΒΩΣ το λεπτό που δηλώνει ο σπίκερ.
  async function setClockMinute(cp: 'H1' | 'H2' | 'ET', minute: number) {
    if (!match) return
    const BASE: Record<string, number> = { H1: 0, H2: 30, ET: 60 }
    const elapsedSec = Math.max(0, (minute - (BASE[cp] ?? 0))) * 60
    const startedAt = new Date(Date.now() - elapsedSec * 1000).toISOString()
    setClockBusy(true)
    const payload: any = { clock_period: cp, clock_started_at: startedAt }
    if (match.match_status === 'Scheduled') payload.match_status = 'Live'
    const { error } = await supabase.from('matches').update(payload).eq('match_id', match.match_id)
    setClockBusy(false)
    if (error) return toast.error('Δεν ενημερώθηκε το χρονόμετρο')
    toast.success(`Ρολόι: ${cp === 'H1' ? 'Α΄' : cp === 'H2' ? 'Β΄' : 'Παρ.'} ${minute}′`)
  }

  // Σχόλια παικτών (μόνο γι' αυτό το ματς) — αρχικοποίηση μία φορά ανά ματς
  useEffect(() => {
    if (match) setNotes(match.player_notes ?? {})
  }, [match?.match_id])

  // YouTube link — αρχικοποίηση ανά ματς
  useEffect(() => {
    if (match) setStreamUrl(match.stream_url ?? '')
  }, [match?.match_id])

  // Στέλνει «flash»/toggle στο OBS overlay μέσω realtime broadcast
  async function sendFlash(kind: string, extra?: Record<string, any>) {
    if (!match) return
    const ch = supabase.channel(`overlay:${match.match_id}`)
    await ch.subscribe()
    await ch.send({ type: 'broadcast', event: 'flash', payload: { kind, ...extra } })
    setTimeout(() => supabase.removeChannel(ch), 800)
  }

  async function sendLineups() {
    await sendFlash('LINEUPS')
    toast.success('Συνθέσεις στο overlay')
  }

  // Σκηνή συνέντευξης: ομάδα (a/b) + όνομα παίκτη· null = κρύψιμο
  async function setInterview(side: 'a' | 'b' | null, name?: string | null) {
    if (!match) return
    const { error } = await supabase.from('matches')
      .update({ interview_side: side, interview_name: side ? (name ?? null) : null }).eq('match_id', match.match_id)
    if (error) return toast.error('Δεν στάλθηκε: ' + error.message)
    toast.success(side ? '🎤 Συνέντευξη στο overlay' : 'Έκρυψα τη συνέντευξη')
  }

  async function saveStream(url: string) {
    if (!match) return
    const { error } = await supabase.from('matches')
      .update({ stream_url: url.trim() || null }).eq('match_id', match.match_id)
    if (error) toast.error('Δεν αποθηκεύτηκε ο σύνδεσμος')
    else toast.success(url.trim() ? 'Ο σύνδεσμος YouTube αποθηκεύτηκε' : 'Ο σύνδεσμος αφαιρέθηκε')
  }

  async function saveNote(playerId: string, text: string) {
    const t = text.trim()
    const nn = { ...notes }
    if (t) nn[playerId] = t; else delete nn[playerId]
    setNotes(nn)
    if (match) await supabase.from('matches').update({ player_notes: nn }).eq('match_id', match.match_id)
  }

  useEffect(() => {
    if (!match) return
    Promise.all([
      supabase.from('players').select('*, team:team_id(kit_primary, kit_secondary, kit_pattern)').eq('team_id', match.team_a)
        .eq('active', true).order('number', { nullsFirst: false }),
      supabase.from('players').select('*, team:team_id(kit_primary, kit_secondary, kit_pattern)').eq('team_id', match.team_b)
        .eq('active', true).order('number', { nullsFirst: false }),
    ]).then(([a, b]) => {
      const byOrder = (x: any, y: any) =>
        (x.sort_order ?? 1e9) - (y.sort_order ?? 1e9) ||
        (x.number ?? 999) - (y.number ?? 999)
      const ra = (a.data ?? []).slice().sort(byOrder)
      const rb = (b.data ?? []).slice().sort(byOrder)
      setRosterA(ra)
      setRosterB(rb)

      // Ξεκινά άδειο· ο σπίκερ προσθέτει όσους συμμετέχουν
      // (αν έχει ήδη αποθηκευτεί σύνθεση, τη φορτώνει)
      const setA = new Set<string>(match.squad_a ?? [])
      const setB = new Set<string>(match.squad_b ?? [])

      setInA(setA)
      setInB(setB)

      // Διάταξη + πάγκος
      const fA = match.formation_a ?? '3-3-1'
      const fB = match.formation_b ?? '3-3-1'
      const lA = normalizeLine(match.lineup_a, fA)
      const lB = normalizeLine(match.lineup_b, fB)
      setFormA(fA); setFormB(fB)
      setLineA(lA); setLineB(lB)
      const startersA = lA.filter(Boolean) as string[]
      const startersB = lB.filter(Boolean) as string[]
      setBenchA([...setA].filter(id => !startersA.includes(id)))
      setBenchB([...setB].filter(id => !startersB.includes(id)))

      // Αν έχει ήδη αποθηκευτεί σύνθεση (ή έχει ξεκινήσει), πήγαινε στην καταχώρηση
      if (match.match_status !== 'Scheduled' || match.squad_set_at) setPhase('live')
    })
  }, [match?.match_id])

  const [ytBusy, setYtBusy] = useState(false)

  // Playoff διπλός αγώνας — το άλλο σκέλος (ίδια φάση/ομάδες)
  const [tieLegs, setTieLegs] = useState<any[]>([])
  const stg = match?.stage
  const ta = match?.team_a, tb = match?.team_b
  useEffect(() => {
    if (!stg || stg === 'Final' || !ta || !tb) { setTieLegs([]); return }
    supabase.from('matches')
      .select('match_id, match_date, goals_team_a, goals_team_b, team_a, team_b, match_status, stage')
      .eq('stage', stg)
      .or(`and(team_a.eq.${ta},team_b.eq.${tb}),and(team_a.eq.${tb},team_b.eq.${ta})`)
      .order('match_date', { ascending: true, nullsFirst: true })
      .then(({ data }) => setTieLegs((data ?? []).length > 1 ? (data ?? []) : []))
  }, [stg, ta, tb, match?.match_id])

  const score = useMemo(() => ({
    a: match?.goals_team_a ?? 0,
    b: match?.goals_team_b ?? 0,
  }), [match])

  const pens = useMemo(() => ({
    a: match?.pens_team_a ?? 0,
    b: match?.pens_team_b ?? 0,
  }), [match])

  const hasPens = pens.a > 0 || pens.b > 0

  if (loading || authLoading || !match) return <Loading />
  // Μόνο Speaker/Admin βλέπουν/επεξεργάζονται (8άδα, σκορ, χρονόμετρο).
  // Οι υπόλοιποι ανακατευθύνονται — μη δείξεις ΠΟΤΕ την οθόνη (ούτε για μια στιγμή).
  if (!isSpeaker) return <Loading />

  const activeA = rosterA.filter(p => inA.has(p.player_id))
  const activeB = rosterB.filter(p => inB.has(p.player_id))
  const done    = ['Played', 'Forfeit'].includes(match.match_status)

  async function downloadYtCard() {
    if (!match) return
    setYtBusy(true)
    try {
      const [lg, sd, allM, sp] = await Promise.all([
        supabase.from('leagues').select('name, logo_url, season').eq('league_id', match.league_id).maybeSingle(),
        supabase.from('standings').select('team_id, position, points').eq('league_id', match.league_id),
        supabase.from('matches').select('match_id, team_a, team_b, goals_team_a, goals_team_b, match_status, match_date, stage')
          .eq('league_id', match.league_id),
        supabase.from('app_settings').select('sponsors').eq('id', 1).maybeSingle(),
      ])
      const res = await downloadVersusCard({
        match,
        allMatches: allM.data ?? [],
        standings: sd.data ?? [],
        sponsors: (sp.data?.sponsors ?? []).filter(Boolean),
        theme: themeForLeague(lg.data?.name),
        leagueName: lg.data?.name ?? '',
        leagueLogo: lg.data?.logo_url ?? null,
        season: lg.data?.season ?? '',
      })
      if (res === 'shared') toast.success('Αποθήκευσέ το στις Φωτογραφίες')
      else if (res === 'downloaded') toast.success('Κατέβηκε η κάρτα YouTube')
      else if (res === false) toast.error('Δεν δημιουργήθηκε')
    } catch {
      toast.error('Σφάλμα δημιουργίας')
    } finally {
      setYtBusy(false)
    }
  }

  // Playoff διπλός: τρέχον σκέλος + συνολικό σκορ (σκοπιά current)
  const tie = tieLegs.length > 1 ? tieLegs : null
  const legIdx = tie ? Math.max(0, tie.findIndex(l => l.match_id === match.match_id)) : 0
  let aggA = 0, aggB = 0
  if (tie) {
    for (const l of tie) {
      if (!['Played', 'Forfeit'].includes(l.match_status)) continue
      aggA += l.team_a === match.team_a ? l.goals_team_a : l.goals_team_b
      aggB += l.team_a === match.team_a ? l.goals_team_b : l.goals_team_a
    }
  }

  // Γήπεδο (ζωντανά): θέσεις από τη διάταξη + πάγκος
  const byIdA: Record<string, Player> = Object.fromEntries(rosterA.map(p => [p.player_id, p]))
  const byIdB: Record<string, Player> = Object.fromEntries(rosterB.map(p => [p.player_id, p]))
  const allById: Record<string, Player> = { ...byIdA, ...byIdB }
  const startersLiveA = (match.lineup_a ?? []).filter(Boolean) as string[]
  const startersLiveB = (match.lineup_b ?? []).filter(Boolean) as string[]
  const benchLiveA = activeA.filter(p => !startersLiveA.includes(p.player_id))
  const benchLiveB = activeB.filter(p => !startersLiveB.includes(p.player_id))
  const hasLineupLive = startersLiveA.length > 0 || startersLiveB.length > 0
  const tallies = playerTallies(events)

  /* ── Συνθέσεις: μόνο αποθήκευση (ο αγώνας ξεκινά με «Έναρξη Α΄») ── */
  async function saveSquad() {
    const squadA = [...new Set([...(lineA.filter(Boolean) as string[]), ...benchA])]
    const squadB = [...new Set([...(lineB.filter(Boolean) as string[]), ...benchB])]
    setSaving(true)
    // Βασικά (δουλεύει και χωρίς τις νέες στήλες διάταξης). Δεν αλλάζει κατάσταση.
    const { error } = await supabase.from('matches').update({
      squad_a: squadA,
      squad_b: squadB,
      squad_set_at: new Date().toISOString(),
      squad_set_by: profile?.id,
    }).eq('match_id', match.match_id)

    // Διάταξη (χρειάζεται νέες στήλες· αν λείπουν, αγνοείται)
    const { error: fErr } = await supabase.from('matches').update({
      formation_a: formA, formation_b: formB,
      lineup_a: lineA, lineup_b: lineB,
    }).eq('match_id', match.match_id)

    setSaving(false)
    if (error) { toast.error('Δεν αποθηκεύτηκε'); return }
    if (fErr) toast('Η διάταξη χρειάζεται ενημέρωση βάσης', { icon: 'ℹ️' })
    setInA(new Set(squadA)); setInB(new Set(squadB))
    toast.success('Η σύνθεση αποθηκεύτηκε')
    setPhase('live')
  }

  /* ── Καταχώρηση φάσης (πρώτα παίκτης, μετά φάση) ── */
  async function logEvent(player: Player, ev: EventType, evSide: Side) {
    const isPen = period === 'PEN'
    const wasGoal = ev === 'GOAL' && !isPen
    // Αν δεν γράφτηκε λεπτό, πάρ' το από το ζωντανό χρονόμετρο
    const fromClock = isRunning(match.clock_period) && match.clock_started_at
      ? clockRel(match.clock_started_at) : null
    const min = isPen ? null
      : (minute ? toRelativeMinute(period, parseInt(minute)) : fromClock)

    const { error } = await supabase.from('events').insert({
      match_id:   match.match_id,
      team_id:    evSide === 'a' ? match.team_a : match.team_b,
      player_id:  player.player_id,
      event_type: ev,
      period,
      minute:     min,
      created_by: profile?.id,
    })
    if (error) { toast.error('Δεν καταχωρήθηκε'); return }

    const teamName = evSide === 'a' ? match.team_a_data?.name : match.team_b_data?.name
    const vs = `${match.team_a_data?.name} εναντίον ${match.team_b_data?.name}`

    if (wasGoal) {
      notifyPush({
        title: `⚽ ΓΚΟΛ! ${teamName ?? ''}`.trim(),
        body: `${player.full_name} — ${vs}`,
        url: `/match/${match.match_id}`,
        type: 'goal', leagueId: match.league_id,
      })
      // Αλυσίδα: γκολ → ασίστ, ίδια ομάδα
      setAssistSide(evSide)
    } else if (ev === 'OWN' && !isPen) {
      // Αυτογκόλ → γκολ για την ΑΝΤΙΠΑΛΗ ομάδα (αυτή που πήγε +1)
      const benefName = evSide === 'a' ? match.team_b_data?.name : match.team_a_data?.name
      notifyPush({
        title: `⚽ ΓΚΟΛ! ${benefName ?? ''}`.trim(),
        body: `Αυτογκόλ ${player.full_name} — ${vs}`,
        url: `/match/${match.match_id}`,
        type: 'goal', leagueId: match.league_id,
      })
    } else if (ev === 'RED') {
      notifyPush({
        title: '🟥 Κόκκινη κάρτα',
        body: `${player.full_name} (${teamName}) — ${vs}`,
        url: `/match/${match.match_id}`,
        type: 'red', leagueId: match.league_id,
      })
    }
    setMinute('')
  }

  // Πάτημα παίκτη: αλλαγή → επιλογή εξόδου· ασίστ → ασίστ· αλλιώς → επιλογή φάσης
  function onPlayerTap(player: Player, s: Side) {
    if (subMode && subMode.side === s) { setSubMode({ side: s, out: player.player_id }); return }
    if (assistSide) {
      if (s === assistSide) { logEvent(player, 'ASSIST', s); setAssistSide(null) }
      return
    }
    setPick({ player, side: s })
  }

  function onPickEvent(ev: EventType) {
    if (!pick) return
    const p = pick
    setPick(null)
    logEvent(p.player, ev, p.side)
  }

  // Αλλαγή: ο παίκτης που μπαίνει παίρνει τη θέση αυτού που βγαίνει
  async function substitute(evSide: Side, outPid: string, inPid: string) {
    const line = (evSide === 'a' ? match.lineup_a : match.lineup_b) ?? []
    const nl = line.map((x: string | null) => (x === outPid ? inPid : x))
    const col = evSide === 'a' ? 'lineup_a' : 'lineup_b'
    const { error } = await supabase.from('matches').update({ [col]: nl }).eq('match_id', match.match_id)
    if (error) { toast.error('Δεν καταχωρήθηκε η αλλαγή'); return }

    // Καταγραφή στο ιστορικό (χρειάζεται στήλη subs· αν λείπει, αγνοείται)
    const fromClock = isRunning(match.clock_period) && match.clock_started_at
      ? clockRel(match.clock_started_at) : null
    const min = period === 'PEN' ? null
      : (minute ? toRelativeMinute(period, parseInt(minute)) : fromClock)
    const rec = { side: evSide, out: outPid, in: inPid, period, minute: min, ts: Date.now() }
    await supabase.from('matches').update({ subs: [...(match.subs ?? []), rec] }).eq('match_id', match.match_id)

    const inName = (evSide === 'a' ? byIdA : byIdB)[inPid]?.full_name ?? ''
    toast.success(`Αλλαγή: μπαίνει ${inName}`)
  }

  // Επεξεργασία στοιχείων παίκτη (νούμερο/όνομα) από το γήπεδο
  async function savePlayer(patch: { full_name?: string; number?: number | null }) {
    if (!editPlayer) return
    const pid = editPlayer.player_id
    const { error } = await supabase.from('players').update(patch).eq('player_id', pid)
    if (error) { toast.error('Δεν αποθηκεύτηκε: ' + error.message); return }
    const upd = (arr: Player[]) => arr.map(p => (p.player_id === pid ? { ...p, ...patch } : p))
    setRosterA(upd); setRosterB(upd)
    toast.success('Αποθηκεύτηκε')
    setEditPlayer(null)
  }

  // Πάτημα παίκτη στο γήπεδο (θέση) — σε λειτουργία αλλαγής επιλέγει ποιος βγαίνει
  function pitchTap(p: Player, s: Side) {
    if (subMode && subMode.side === s) { setSubMode({ side: s, out: p.player_id }); return }
    onPlayerTap(p, s)
  }
  // Πάτημα παίκτη πάγκου — σε λειτουργία αλλαγής (αφού διαλέξεις έξοδο) μπαίνει
  function benchTap(p: Player, s: Side) {
    if (subMode && subMode.side === s) {
      if (subMode.out) { substitute(s, subMode.out, p.player_id); setSubMode(null) }
      return
    }
    onPlayerTap(p, s)
  }

  async function removeEvent(id: string) {
    const { error } = await supabase.from('events').delete().eq('event_id', id)
    if (error) { toast.error('Δεν διαγράφηκε'); return }
    refresh()   // άμεση ενημέρωση (το realtime DELETE δεν φτάνει πάντα)
  }

  // Επεξεργασία φάσης: αλλαγή παίκτη / είδους / λεπτού
  async function saveEventEdit(id: string, patch: { player_id?: string; event_type?: string; period?: string; minute?: number | null }) {
    const { error } = await supabase.from('events').update(patch).eq('event_id', id)
    if (error) { toast.error('Δεν ενημερώθηκε'); return }
    setEditEv(null); refresh(); toast.success('Ενημερώθηκε')
  }

  // Προσθήκη ασίστ σε γκολ (ίδια ομάδα/ημίχρονο/λεπτό)
  async function addAssistTo(ev: any, playerId: string) {
    const { error } = await supabase.from('events').insert({
      match_id: match.match_id, team_id: ev.team_id, player_id: playerId,
      event_type: 'ASSIST', period: ev.period, minute: ev.minute, created_by: profile?.id,
    })
    if (error) { toast.error('Δεν προστέθηκε η ασίστ'); return }
    setEditEv(null); refresh(); toast.success('Ασίστ προστέθηκε')
  }

  async function undoLast() {
    if (!events.length) return
    const last = [...events].sort((a, b) =>
      (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0]
    const label = EVENTS[last.event_type as EventType]?.label ?? 'φάση'
    if (!confirm(`Αναίρεση: ${label}${last.player?.full_name ? ` — ${last.player.full_name}` : ''};`)) return
    await removeEvent(last.event_id)
    toast.success('Αναιρέθηκε')
  }

  return (
    <div className="min-h-screen bg-pitch flex flex-col">
      {/* Πίνακας σκορ */}
      <div className="relative bg-turf border-b-2 border-brand overflow-hidden shrink-0">
        <Watermark opacity={0.05} />
        <div className="relative px-3.5 pt-3.5 pb-5">
          <div className="flex items-center justify-between mb-4">
            <button onClick={() => router.push('/speaker')}
              className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06] grid place-items-center
                text-silver text-base">‹</button>
            <span className="text-[9.5px] text-dim font-bold text-center leading-tight">
              {stg && STAGE_LBL[stg]
                ? <>🏆 {match.league?.name} · {STAGE_LBL[stg]}{tie ? ` · ${legIdx === 0 ? 'Α΄' : 'Β΄'} αγώνας` : ''}</>
                : <>{match.league?.name} · Αγ. {match.round}</>}
            </span>
            <button onClick={() => router.push('/')} aria-label="Αρχική"
              className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06] grid place-items-center
                text-silver text-base">🏠</button>
          </div>

          <div className="flex items-start gap-2.5">
            <Badge team={match.team_a_data} n={activeA.length} />
            <div className="shrink-0 text-center pt-1.5">
              <div className="text-[40px] font-extrabold text-chalk leading-none
                tracking-tight tnum">
                {score.a}<span className="text-dim mx-1.5 font-normal">·</span>{score.b}
              </div>
              {hasPens && (
                <div className="text-[11px] font-extrabold text-lit mt-1.5 tnum">
                  πέν. {pens.a}–{pens.b}
                </div>
              )}
              <div className="mt-2">
                {done ? (
                  <span className="text-[9px] font-extrabold text-dim tracking-[0.14em]">
                    ΤΕΛΙΚΟ
                  </span>
                ) : <LiveDot />}
              </div>
            </div>
            <Badge team={match.team_b_data} n={activeB.length} />
          </div>

          {match.setter?.full_name && (
            <p className="text-[9px] text-off text-center mt-3">
              Καταχωρήθηκε από {match.setter.full_name}
            </p>
          )}

          {tie && (
            <div className="mt-3 rounded-lg border overflow-hidden"
              style={{ borderColor: 'rgba(232,185,35,0.3)', background: 'rgba(232,185,35,0.06)' }}>
              <div className="px-3 py-2 flex flex-col gap-1.5">
                {tie.map((l, i) => {
                  const isCur = l.match_id === match.match_id
                  const dn = ['Played', 'Forfeit'].includes(l.match_status)
                  const ga = l.team_a === match.team_a ? l.goals_team_a : l.goals_team_b
                  const gb = l.team_a === match.team_a ? l.goals_team_b : l.goals_team_a
                  return (
                    <div key={l.match_id} className="flex items-center gap-2 text-[11px]">
                      <span className="w-[58px] shrink-0 text-[8.5px] font-black text-dim tracking-wide">
                        {i === 0 ? 'Α΄ ΑΓΩΝΑΣ' : 'Β΄ ΑΓΩΝΑΣ'}
                      </span>
                      <span className={`flex-1 truncate ${isCur ? 'text-lit font-bold' : 'text-silver'}`}>
                        {isCur ? '● τώρα' : (l.match_date ? fmtDay(l.match_date) : '—')}
                      </span>
                      <span className="font-extrabold tnum text-chalk shrink-0">
                        {dn ? `${ga}-${gb}` : 'εκκρεμεί'}
                      </span>
                    </div>
                  )
                })}
                <div className="flex items-center justify-between border-t pt-1.5"
                  style={{ borderColor: 'rgba(232,185,35,0.18)' }}>
                  <span className="text-[9px] font-black text-lit tracking-wide">ΣΥΝΟΛΙΚΟ</span>
                  <span className="text-[14px] font-extrabold tnum" style={{ color: '#E8B923' }}>{aggA}-{aggB}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {phase === 'squad' ? (
        <>
          <div className="px-3.5 pt-3.5 shrink-0">
            <button onClick={downloadYtCard} disabled={ytBusy}
              className="w-full py-3 rounded-xl border text-[13px] font-extrabold
                flex items-center justify-center gap-2 active:opacity-90 disabled:opacity-60"
              style={{ borderColor: 'rgba(232,185,35,0.4)', background: 'rgba(232,185,35,0.10)', color: '#E8B923' }}>
              {ytBusy ? '⏳ Δημιουργία…' : '▶ Κάρτα YouTube → Φωτογραφίες (1920×1080)'}
            </button>
          </div>
          <LineupBuilder
          teamA={match.team_a_data} teamB={match.team_b_data}
          teamIdA={match.team_a} teamIdB={match.team_b}
          rosterA={rosterA} rosterB={rosterB}
          setRosterA={setRosterA} setRosterB={setRosterB}
          formA={formA} formB={formB} setFormA={setFormA} setFormB={setFormB}
          lineA={lineA} lineB={lineB} setLineA={setLineA} setLineB={setLineB}
          benchA={benchA} benchB={benchB} setBenchA={setBenchA} setBenchB={setBenchB}
          notes={notes} saveNote={saveNote}
          onSave={saveSquad} saving={saving}
        />
        </>
      ) : (
        <>
          <div className="px-3.5 pt-3.5 shrink-0 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <ClockBar cp={match.clock_period} startedAt={match.clock_started_at}
                now={now} busy={clockBusy} onSet={setClock} onSetMinute={setClockMinute} />
            </div>
            <button onClick={() => setPhase('squad')}
              className="shrink-0 h-[44px] px-3 rounded-xl border border-lit/35 bg-lit/[0.10]
                text-lit text-[12px] font-extrabold flex items-center gap-1 active:opacity-90"
              title="Επεξεργασία 8άδας">✏️ 8άδα</button>
          </div>
          <div className="px-3.5 pt-3 pb-3 shrink-0">
            {/* Περίοδος */}
            <div className="flex bg-turf rounded-xl p-[3px] mb-2.5
              border border-chalk/[0.05]">
              {PERIODS.map(P => (
                <button key={P.id}
                  onClick={() => { setPeriod(P.id); setMinute('') }}
                  className={`flex-1 py-2.5 rounded-lg text-xs font-bold transition-colors
                    ${period === P.id ? 'bg-brand text-chalk' : 'text-dim'}`}>
                  {P.short}
                </button>
              ))}
            </div>

            {entryView !== 'pitch' && (
              <>
                {period !== 'PEN' ? (
                  <div className="flex items-center gap-2">
                    <input
                      value={minute}
                      onChange={e => setMinute(e.target.value.replace(/\D/g, ''))}
                      inputMode="numeric" placeholder="Λεπτό (αυτόματο από χρονόμετρο)"
                      className="flex-1 bg-turf rounded-xl px-3 py-2.5 text-chalk
                        text-[13px] font-bold text-center tnum outline-none
                        border border-chalk/[0.07] focus:border-lit/50
                        placeholder:text-off placeholder:font-normal"
                    />
                    {minute && (
                      <span className="text-[11px] font-bold text-lit shrink-0">
                        → {fmtMinute(period, toRelativeMinute(period, parseInt(minute)))}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] text-off text-center py-1">
                    Πέναλτι: πάτα παίκτη → Εύστοχο / Άστοχο
                  </p>
                )}
                <p className="text-[9.5px] text-off text-center mt-1.5">
                  Πάτα τον <b className="text-silver">παίκτη</b> → μετά τη φάση. Το λεπτό μπαίνει μόνο του.
                </p>
              </>
            )}
          </div>

          {/* Ασίστ; (λίστα — στο γήπεδο εμφανίζεται ως overlay) */}
          {assistSide && entryView !== 'pitch' && (
            <div className="mx-3.5 mb-1.5 flex items-center gap-2 px-3 py-2 rounded-xl
              bg-lit/10 border border-lit/30 shrink-0">
              <span className="text-[14px]">🅰</span>
              <span className="flex-1 text-[12px] font-bold text-lit truncate">
                Ασίστ; διάλεξε παίκτη — {assistSide === 'a' ? match.team_a_data?.name : match.team_b_data?.name}
              </span>
              <button onClick={() => setAssistSide(null)}
                className="shrink-0 text-[11px] font-bold text-silver bg-chalk/[0.06]
                  rounded-lg px-2.5 py-1.5">
                Χωρίς ασίστ
              </button>
            </div>
          )}

          {/* Διακόπτης Γήπεδο / Λίστα (αν υπάρχει διάταξη) */}
          {hasLineupLive && (
            <div className="px-3.5 pb-2 shrink-0">
              <div className="flex bg-turf rounded-xl p-[3px] border border-chalk/[0.05]">
                {(['pitch', 'list'] as const).map(v => (
                  <button key={v} onClick={() => setEntryView(v)}
                    className={`flex-1 py-2 rounded-lg text-[12px] font-bold transition-colors
                      ${entryView === v ? 'bg-brand text-chalk' : 'text-dim'}`}>
                    {v === 'pitch' ? '⚽ Γήπεδο' : 'Λίστα'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {entryView === 'pitch' && hasLineupLive ? (
            /* Γήπεδο: πάτα παίκτη πάνω στο γήπεδο */
            <div className="px-3.5 pb-2 flex-1 min-h-0 overflow-y-auto"
              style={{ overflowAnchor: 'none' }}>
              <div className="flex items-center gap-2 mb-2">
                <div className="flex-1 flex bg-turf rounded-xl p-[3px] border border-chalk/[0.05]">
                  {(['a', 'b'] as Side[]).map(s => (
                    <button key={s} onClick={() => { setPitchSide(s); setSubMode(null) }}
                      className={`flex-1 py-2 rounded-lg text-[12px] font-bold truncate transition-colors
                        ${pitchSide === s ? 'bg-brand text-chalk' : 'text-dim'}`}>
                      {s === 'a' ? match.team_a_data?.name : match.team_b_data?.name}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setSubMode(subMode ? null : { side: pitchSide, out: null })}
                  className={`shrink-0 px-3 py-2.5 rounded-xl text-[12px] font-bold
                    ${subMode ? 'bg-danger/15 text-danger' : 'bg-chalk/[0.06] text-silver border border-chalk/[0.08]'}`}>
                  {subMode ? '✕ Άκυρο' : '🔄 Αλλαγή'}
                </button>
              </div>

              <div className="relative">
                <LineupPitch
                  formation={(pitchSide === 'a' ? match.formation_a : match.formation_b) ?? '3-3-1'}
                  line={(pitchSide === 'a' ? match.lineup_a : match.lineup_b) ?? []}
                  players={pitchSide === 'a' ? byIdA : byIdB}
                  accent={pitchSide === 'a' ? '#E05B1F' : '#3E6DDB'}
                  notes={notes}
                  stats={tallies}
                  onSlot={(i) => {
                    const line = (pitchSide === 'a' ? match.lineup_a : match.lineup_b) ?? []
                    const pid = line[i]
                    if (!pid) return
                    const p = (pitchSide === 'a' ? byIdA : byIdB)[pid]
                    if (p) pitchTap(p, pitchSide)
                  }}
                />

                {/* Μηνύματα πάνω στο γήπεδο (overlay — δεν μετακινούν τίποτα) */}
                {(subMode || assistSide) && (
                  <div className="absolute top-2 left-2 right-2 z-10 flex items-center gap-2
                    px-3 py-2 rounded-xl bg-black/75 border border-lit/40
                    text-[12px] font-bold text-lit">
                    <span className="flex-1 leading-tight">
                      {subMode
                        ? (subMode.out
                            ? `🔄 Βγαίνει: ${(pitchSide === 'a' ? byIdA : byIdB)[subMode.out]?.full_name ?? ''} → διάλεξε ποιος μπαίνει`
                            : '🔄 Διάλεξε ποιος βγαίνει (πάτα παίκτη)')
                        : `🅰 Ασίστ; διάλεξε παίκτη — ${assistSide === 'a' ? match.team_a_data?.name : match.team_b_data?.name}`}
                    </span>
                    {!subMode && assistSide && (
                      <button onClick={() => setAssistSide(null)}
                        className="shrink-0 text-[11px] font-bold text-silver bg-white/10 rounded-lg px-2.5 py-1.5">
                        Χωρίς
                      </button>
                    )}
                  </div>
                )}
              </div>
              {(pitchSide === 'a' ? benchLiveA : benchLiveB).length > 0 && (
                <div className="mt-2">
                  <p className="text-[9px] font-extrabold text-dim tracking-[0.1em] mb-1.5">
                    ΠΑΓΚΟΣ {subMode?.out ? '· πάτα ποιος μπαίνει' : ''}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(pitchSide === 'a' ? benchLiveA : benchLiveB).map(p => (
                      <button key={p.player_id} onClick={() => benchTap(p, pitchSide)}
                        onPointerDown={(e) => e.preventDefault()}
                        style={{ touchAction: 'manipulation' }}
                        className={`flex items-center gap-1.5 bg-turf border rounded-lg pl-1.5 pr-2 py-1.5
                          active:bg-brand/25 ${subMode?.out ? 'border-lit/50' : 'border-chalk/[0.06]'}`}>
                        <span className="text-[11px] font-extrabold text-dim tnum">{p.number ?? '·'}</span>
                        <span className="text-[12px] font-semibold text-chalk">{shortName(p.full_name)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Λίστα: ονόματα ανά ομάδα */
            <div className="px-3.5 pb-2 flex-1 min-h-0 overflow-y-auto">
              <div className="grid grid-cols-2 gap-2 items-start">
                <TeamGrid name={match.team_a_data?.name}
                  players={hasLineupLive ? activeA.filter(p => startersLiveA.includes(p.player_id)) : activeA}
                  bench={hasLineupLive ? benchLiveA : []}
                  side="a" notes={notes} dimmed={assistSide === 'b'} onTap={onPlayerTap} stats={tallies} />
                <TeamGrid name={match.team_b_data?.name}
                  players={hasLineupLive ? activeB.filter(p => startersLiveB.includes(p.player_id)) : activeB}
                  bench={hasLineupLive ? benchLiveB : []}
                  side="b" notes={notes} dimmed={assistSide === 'a'} onTap={onPlayerTap} stats={tallies} />
              </div>

              {/* Αλλαγές — και από τη λίστα */}
              {hasLineupLive && (
                <div className="mt-2.5">
                  {subMode ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-black/40
                        border border-lit/40 text-[12px] font-bold text-lit">
                        <span className="flex-1 leading-tight">
                          {subMode.out
                            ? `🔄 Βγαίνει: ${allById[subMode.out]?.full_name ?? ''} → πάτα ποιος μπαίνει (πάγκος)`
                            : `🔄 Διάλεξε ποιος βγαίνει — ${subMode.side === 'a' ? match.team_a_data?.name : match.team_b_data?.name}`}
                        </span>
                        <button onClick={() => setSubMode(null)}
                          className="shrink-0 text-[11px] font-bold text-silver bg-white/10 rounded-lg px-2.5 py-1.5">
                          ✕ Άκυρο
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(subMode.side === 'a' ? benchLiveA : benchLiveB).map(p => (
                          <button key={p.player_id} onClick={() => benchTap(p, subMode.side)}
                            onPointerDown={(e) => e.preventDefault()} style={{ touchAction: 'manipulation' }}
                            className="flex items-center gap-1.5 bg-turf border border-lit/50 rounded-lg pl-1.5 pr-2 py-1.5 active:bg-brand/25">
                            <span className="text-[11px] font-extrabold text-dim tnum">{p.number ?? '·'}</span>
                            <span className="text-[12px] font-semibold text-chalk">{shortName(p.full_name)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      {(['a', 'b'] as Side[]).map(s => (
                        <button key={s} onClick={() => setSubMode({ side: s, out: null })}
                          className="flex-1 py-2 rounded-xl text-[12px] font-bold bg-chalk/[0.06]
                            border border-chalk/[0.08] text-silver truncate">
                          🔄 Αλλαγή {s === 'a' ? match.team_a_data?.name : match.team_b_data?.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Κουμπί-λαβή: ανοίγει τις φάσεις (Περιγραφή) από δεξιά */}
          {!eventsOpen && (
            <button onClick={() => setEventsOpen(true)}
              className="fixed top-1/2 right-0 -translate-y-1/2 z-30 flex flex-col items-center gap-1.5
                bg-brand text-white rounded-l-xl pl-2 pr-1.5 py-3 shadow-lg active:opacity-90">
              <span className="text-[15px]">📋</span>
              <span className="text-[9px] font-extrabold tracking-wide"
                style={{ writingMode: 'vertical-rl' }}>ΦΑΣΕΙΣ</span>
              {(events.length + (match.subs?.length ?? 0)) > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-white text-brand
                  text-[10px] font-black grid place-items-center tnum">
                  {events.length + (match.subs?.length ?? 0)}
                </span>
              )}
            </button>
          )}

          {/* Backdrop */}
          {eventsOpen && (
            <div onClick={() => setEventsOpen(false)} className="fixed inset-0 z-30 bg-black/50" />
          )}

          {/* Συρόμενο πάνελ «Περιγραφή» (φάσεις) από δεξιά */}
          <div className={`fixed inset-y-0 right-0 z-40 w-[90%] max-w-[420px] bg-pitch
            border-l border-chalk/[0.08] shadow-2xl flex flex-col
            transform transition-transform duration-300
            ${eventsOpen ? 'translate-x-0' : 'translate-x-full'}`}>
            <div className="flex items-center gap-2 px-3.5 py-3 border-b border-chalk/[0.06] shrink-0">
              <SectionLabel>Περιγραφή</SectionLabel>
              <div className="flex-1" />
              {events.length > 0 && (
                <button onClick={undoLast}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg
                    bg-chalk/[0.05] text-silver text-[11px] font-bold active:bg-chalk/10">
                  ↶ Αναίρεση
                </button>
              )}
              <button onClick={() => setEventsOpen(false)}
                className="w-8 h-8 rounded-lg bg-chalk/[0.06] text-silver grid place-items-center
                  text-[14px] active:bg-chalk/10">✕</button>
            </div>
            <div style={{ overflowAnchor: 'none' }} className="flex-1 overflow-y-auto px-3.5 py-3">
            {!events.length && !(match.subs?.length) ? (
              <p className="text-dim text-[13px] text-center py-9">
                Πάτα παίκτη για να καταχωρήσεις φάση.
              </p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {PERIODS.slice().reverse().map(P => {
                  const evs = events
                    .filter(e => (e.period ?? 'H1') === P.id)
                    .map(e => ({ kind: 'event' as const, e, min: absMinute(P.id, e.minute) }))
                  const sbs = (match.subs ?? [])
                    .filter((s: any) => (s.period ?? 'H1') === P.id)
                    .map((s: any) => ({ kind: 'sub' as const, s, min: absMinute(P.id, s.minute) }))
                  const all = [...evs, ...sbs].sort((a, b) => b.min - a.min)
                  if (!all.length) return null

                  return (
                    <div key={P.id}>
                      <p className="text-[8.5px] font-extrabold text-off
                        tracking-[0.14em] mb-1.5 px-1">
                        {P.label.toUpperCase()}
                      </p>
                      <div className="flex flex-col gap-1">
                        {all.map(item => item.kind === 'event' ? (() => {
                          const e = item.e
                          const cfg  = EVENTS[e.event_type as EventType]
                          const home = e.team_id === match.team_a
                          return (
                            <div key={e.event_id}
                              className="bg-turf rounded-lg px-3 py-2.5 flex items-center gap-3"
                              style={{ borderLeft: `3px solid ${home ? '#E05B1F' : '#63636E'}` }}>
                              <span className="text-xs font-extrabold text-silver
                                w-9 shrink-0 tnum">
                                {fmtMinute(e.period as Period, e.minute)}
                              </span>
                              <span className="text-base shrink-0">{cfg?.icon}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-[13.5px] font-semibold text-chalk truncate">
                                  {e.player?.full_name}
                                </p>
                                <p className="text-[10px] text-dim">
                                  {cfg?.label} · {home
                                    ? match.team_a_data?.name
                                    : match.team_b_data?.name}
                                </p>
                              </div>
                              <button onClick={() => setEditEv(e)}
                                className="w-6 h-6 rounded-md bg-chalk/[0.05] text-silver
                                  text-[11px] shrink-0 grid place-items-center
                                  active:bg-chalk/10">
                                ✏️
                              </button>
                              <button onClick={() => removeEvent(e.event_id)}
                                className="w-6 h-6 rounded-md bg-chalk/[0.05] text-dim
                                  text-[10px] shrink-0 grid place-items-center
                                  active:bg-chalk/10">
                                ✕
                              </button>
                            </div>
                          )
                        })() : (
                          <div key={`sub-${item.s.ts}`}
                            className="bg-turf rounded-lg px-3 py-2.5 flex items-center gap-3"
                            style={{ borderLeft: `3px solid ${item.s.side === 'a' ? '#E05B1F' : '#63636E'}` }}>
                            <span className="text-xs font-extrabold text-silver w-9 shrink-0 tnum">
                              {fmtMinute(P.id, item.s.minute)}
                            </span>
                            <span className="text-base shrink-0">🔄</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] font-semibold text-chalk truncate">
                                <span className="text-lit">▲ {allById[item.s.in]?.full_name ?? '—'}</span>
                              </p>
                              <p className="text-[10px] text-dim truncate">
                                ▼ {allById[item.s.out]?.full_name ?? '—'}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            </div>
          </div>

          <div className="px-3.5 pt-2 pb-6 flex flex-col gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <input
                value={streamUrl}
                onChange={e => setStreamUrl(e.target.value)}
                placeholder="📺 YouTube link (live)"
                inputMode="url"
                className="flex-1 bg-turf rounded-xl px-3 py-2.5 text-chalk text-[12.5px]
                  outline-none border border-chalk/[0.07] focus:border-lit/50 placeholder:text-off"
              />
              <button onClick={() => saveStream(streamUrl)}
                className="shrink-0 px-3.5 py-2.5 rounded-xl bg-chalk/[0.06] border border-chalk/[0.08]
                  text-silver text-[12px] font-bold">
                Αποθήκευση
              </button>
            </div>
            <button onClick={() => setReport(true)}
              className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand
                text-white font-extrabold text-[15px]
                shadow-[0_4px_16px_rgba(224,91,31,0.3)] active:opacity-90">
              {done ? 'Κείμενο αγώνα' : 'Λήξη αγώνα'}
            </button>
            <div className="flex gap-2">
              <button onClick={() => window.open(overlayUrl(match.match_id, true), '_blank')}
                className="flex-1 py-3 rounded-xl text-silver font-semibold text-[12.5px]
                  bg-chalk/[0.05] border border-chalk/[0.07]">
                👁 Προεπισκόπηση
              </button>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(overlayUrl(match.match_id, false))
                  toast.success('Αντιγράφηκε το OBS overlay link')
                }}
                className="flex-1 py-3 rounded-xl text-silver font-semibold text-[12.5px]
                  bg-chalk/[0.05] border border-chalk/[0.07]">
                📺 Αντιγραφή link
              </button>
            </div>

            {/* ── Σκηνή Συνέντευξης (διαφανές overlay) ── */}
            <div className="rounded-xl border border-chalk/[0.08] bg-chalk/[0.03] p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-extrabold text-chalk">🎤 Συνέντευξη</span>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => window.open(`${window.location.origin}/overlay/interview/${match.match_id}?preview=1`, '_blank')}
                    className="text-[10px] font-bold text-silver">👁 Προεπισκόπηση & μέγεθος</button>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(`${window.location.origin}/overlay/interview/${match.match_id}`)
                      toast.success('Αντιγράφηκε το link σκηνής συνέντευξης')
                    }}
                    className="text-[10px] font-bold text-lit">📺 Αντιγραφή link</button>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => setInterview('a', match.interview_side === 'a' ? match.interview_name : null)}
                  className={`flex-1 py-2.5 rounded-lg text-[12px] font-extrabold border truncate
                    ${match.interview_side === 'a' ? 'bg-brand text-chalk border-brand'
                      : 'bg-chalk/[0.05] border-chalk/[0.07] text-silver'}`}>
                  {match.team_a_data?.name ?? 'Ομάδα Α'}
                </button>
                <button onClick={() => setInterview('b', match.interview_side === 'b' ? match.interview_name : null)}
                  className={`flex-1 py-2.5 rounded-lg text-[12px] font-extrabold border truncate
                    ${match.interview_side === 'b' ? 'bg-brand text-chalk border-brand'
                      : 'bg-chalk/[0.05] border-chalk/[0.07] text-silver'}`}>
                  {match.team_b_data?.name ?? 'Ομάδα Β'}
                </button>
                <button onClick={() => setInterview(null)}
                  className={`px-3 py-2.5 rounded-lg text-[12px] font-bold border shrink-0
                    ${!match.interview_side ? 'bg-chalk/[0.05] border-chalk/[0.07] text-silver' : 'bg-danger/15 border-danger/40 text-danger'}`}>
                  Κρύψε
                </button>
                <button onClick={() => supabase.from('matches').update({ interview_mvp: !match.interview_mvp }).eq('match_id', match.match_id).then(() => {}, () => {})}
                  className={`px-3 py-2.5 rounded-lg text-[12px] font-extrabold border shrink-0
                    ${match.interview_mvp ? 'text-[#0b0b0e] border-[#E8B923]' : 'bg-chalk/[0.05] border-chalk/[0.07] text-[#E8B923]'}`}
                  style={match.interview_mvp ? { background: '#E8B923' } : undefined}>
                  🏆 MVP
                </button>
              </div>
              {match.interview_side && (
                <select value={match.interview_name ?? ''}
                  onChange={e => setInterview(match.interview_side, e.target.value || null)}
                  className="mt-2 w-full bg-chalk/[0.05] rounded-lg px-2.5 py-2 text-silver text-[12px]
                    font-bold outline-none border border-chalk/[0.07]">
                  <option value="">— Μόνο ομάδα (χωρίς παίκτη) —</option>
                  {(match.interview_side === 'a' ? rosterA : rosterB).map(p => (
                    <option key={p.player_id} value={p.full_name}>
                      {p.number != null ? `${p.number} · ` : ''}{p.full_name}
                    </option>
                  ))}
                </select>
              )}
              <p className="text-[9.5px] text-dim leading-snug mt-2">
                Διάλεξε ομάδα/παίκτη εδώ. Για μέγεθος/θέση & OBS link πάτα «👁 Προεπισκόπηση & μέγεθος».
              </p>
            </div>
            <button
              onClick={() => { const n = !obsAuto; setObsAuto(n); sendFlash('AUTO', { on: n }); toast.success(n ? '🤖 Αυτόματα γραφικά ON — σχολίασε ελεύθερα' : 'Αυτόματα γραφικά OFF') }}
              className={`w-full py-3 rounded-xl font-black text-[13px] border transition-colors
                ${obsAuto ? 'bg-gradient-to-b from-[#16a34a] to-[#0e7a3a] text-white border-[#16a34a]'
                  : 'bg-chalk/[0.05] border-chalk/[0.09] text-silver'}`}>
              🤖 Αυτόματη λειτουργία {obsAuto ? 'ON' : 'OFF'}
            </button>
            <p className="text-[10.5px] text-dim leading-snug -mt-1">
              Όταν είναι ON, το overlay βγάζει μόνο του βαθμολογία/σκόρερς στο ημίχρονο & τελικό και pre-match πριν το σφύριγμα — εσύ απλώς σχολιάζεις.
            </p>
            <div className="flex gap-2">
              <button onClick={() => { sendFlash('VAR'); toast.success('VAR στο overlay') }}
                className="flex-1 py-2.5 rounded-xl font-bold text-[12.5px]
                  bg-[#1436b0]/20 border border-[#1436b0]/50 text-[#8fa8ff]">
                📺 VAR
              </button>
              <button onClick={sendLineups}
                className="flex-1 py-2.5 rounded-xl font-bold text-[12.5px] border
                  bg-chalk/[0.04] border-chalk/[0.06] text-silver">
                📋 Συνθέσεις
              </button>
              <button onClick={() => { sendFlash('SCORERS'); toast.success('Σκόρερς στο overlay') }}
                className="flex-1 py-2.5 rounded-xl font-bold text-[12.5px] border
                  bg-[#1f5e3a]/25 border-[#35c66b]/40 text-[#8fe6b0]">
                ⚽ Σκόρερς
              </button>
              <button onClick={() => { sendFlash('STANDINGS'); toast.success('Βαθμολογία στο overlay') }}
                className="flex-1 py-2.5 rounded-xl font-bold text-[12.5px] border
                  bg-[#3d0a45]/40 border-[#ff2882]/40 text-[#ff8fc0]">
                📊 Βαθμολογία
              </button>
              <button onClick={() => { sendFlash('PREMATCH'); toast.success('Pre-match στο overlay') }}
                className="flex-1 py-2.5 rounded-xl font-bold text-[12.5px] border
                  bg-[#12001a]/60 border-[#ff2882]/40 text-[#ff8fc0]">
                📋 Pre-match
              </button>
            </div>

            {/* Κανάλι + LIVE — αλλάζουν ΖΩΝΤΑΝΑ στο OBS overlay */}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold text-dim tracking-[0.1em] shrink-0">ΚΑΝΑΛΙ</span>
              {(['SALTV1', 'SALTV2', 'SALTV3', ''] as const).map(v => (
                <button key={v || 'none'}
                  onClick={() => { setObsBrand(v); sendFlash('BRAND', { value: v }); toast.success(v ? `Κανάλι: ${v}` : 'Χωρίς logo') }}
                  className={`flex-1 py-2 rounded-xl font-bold text-[11px] border truncate
                    ${obsBrand === v ? 'bg-brand text-chalk border-brand' : 'bg-chalk/[0.05] border-chalk/[0.07] text-silver'}`}>
                  {v ? v.replace('SAL', '') : '—'}
                </button>
              ))}
              <button
                onClick={() => { const n = !obsLive; setObsLive(n); sendFlash('LIVE', { on: n }); toast.success(n ? 'LIVE ON' : 'LIVE OFF') }}
                className={`shrink-0 py-2 px-3 rounded-xl font-bold text-[11px] border
                  ${obsLive ? 'bg-[#c81e1e] text-white border-[#c81e1e]' : 'bg-chalk/[0.05] border-chalk/[0.07] text-silver'}`}>
                🔴 LIVE
              </button>
            </div>
            <button onClick={() => setPhase('squad')}
              className="w-full py-3 rounded-xl border border-lit/35 bg-lit/[0.10] text-lit
                font-extrabold text-[13px] flex items-center justify-center gap-1.5 active:opacity-90">
              ✏️ Επεξεργασία 8άδας / συμμετοχών
            </button>
          </div>
        </>
      )}

      {/* Επιλογή φάσης για τον παίκτη */}
      {pick && (
        <EventSheet
          player={pick.player}
          teamName={pick.side === 'a' ? match.team_a_data?.name : match.team_b_data?.name}
          minuteLabel={period === 'PEN' ? '' :
            (minute ? fmtMinute(period, toRelativeMinute(period, parseInt(minute)))
              : (isRunning(match.clock_period) && match.clock_started_at
                  ? fmtMinute(period, clockRel(match.clock_started_at)) : ''))}
          isPen={period === 'PEN'}
          onPick={onPickEvent}
          onEdit={() => { setEditPlayer(pick.player); setPick(null) }}
          onClose={() => setPick(null)}
        />
      )}

      {editPlayer && (
        <PlayerEditSheet player={editPlayer}
          note={notes[editPlayer.player_id] ?? ''}
          onSaveNote={(v) => saveNote(editPlayer.player_id, v)}
          onSave={savePlayer} onClose={() => setEditPlayer(null)} />
      )}

      {/* Κείμενο αγώνα */}
      {report && (
        <ReportSheet
          match={match}
          events={events}
          onClose={() => setReport(false)}
          onFinished={() => { setReport(false); router.push('/speaker') }}
        />
      )}

      {/* Επεξεργασία φάσης */}
      {editEv && (
        <EditEventSheet
          ev={editEv}
          roster={editEv.team_id === match.team_a ? activeA : activeB}
          teamName={editEv.team_id === match.team_a ? match.team_a_data?.name : match.team_b_data?.name}
          onClose={() => setEditEv(null)}
          onSave={saveEventEdit}
          onAddAssist={addAssistTo}
          onDelete={() => { removeEvent(editEv.event_id); setEditEv(null) }}
        />
      )}
    </div>
  )
}

/* ── Επεξεργασία καταχωρημένης φάσης ── */
function EditEventSheet({ ev, roster, teamName, onClose, onSave, onAddAssist, onDelete }: {
  ev: any; roster: Player[]; teamName?: string
  onClose: () => void
  onSave: (id: string, patch: { player_id?: string; event_type?: string; period?: string; minute?: number | null }) => void
  onAddAssist: (ev: any, playerId: string) => void
  onDelete: () => void
}) {
  const [player, setPlayer] = useState<string>(ev.player_id ?? '')
  const [type, setType]     = useState<string>(ev.event_type)
  const [period, setPeriod] = useState<string>(ev.period ?? 'H1')
  const [minute, setMinute] = useState<string>(ev.minute != null ? String(ev.minute) : '')
  const [assist, setAssist] = useState<string>('')

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-3"
      onClick={onClose}>
      <div onClick={e => e.stopPropagation()}
        className="w-full max-w-sm bg-pitch rounded-2xl border border-chalk/10 p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-chalk">Επεξεργασία φάσης</h3>
          <span className="text-[11px] text-dim font-bold">{teamName}</span>
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΠΑΙΚΤΗΣ</label>
          <select value={player} onChange={e => setPlayer(e.target.value)}
            className="w-full bg-turf rounded-xl px-3 py-2.5 text-chalk text-sm outline-none border border-chalk/[0.07]">
            {roster.map(p => <option key={p.player_id} value={p.player_id}>{p.full_name}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΕΙΔΟΣ</label>
            <select value={type} onChange={e => setType(e.target.value)}
              className="w-full bg-turf rounded-xl px-3 py-2.5 text-chalk text-sm outline-none border border-chalk/[0.07]">
              {PLAY_EVENTS.map(t => <option key={t} value={t}>{EVENTS[t].icon} {EVENTS[t].label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΛΕΠΤΟ</label>
            <input value={minute} inputMode="numeric"
              onChange={e => setMinute(e.target.value.replace(/\D/g, ''))}
              className="w-full bg-turf rounded-xl px-3 py-2.5 text-chalk text-sm text-center tnum outline-none border border-chalk/[0.07]" />
          </div>
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΗΜΙΧΡΟΝΟ</label>
          <div className="flex bg-turf rounded-xl p-[3px] border border-chalk/[0.05]">
            {PERIODS.map(P => (
              <button key={P.id} onClick={() => setPeriod(P.id)}
                className={`flex-1 py-2 rounded-lg text-xs font-bold ${period === P.id ? 'bg-brand text-chalk' : 'text-dim'}`}>
                {P.short}
              </button>
            ))}
          </div>
        </div>

        {/* Προσθήκη ασίστ (για γκολ) */}
        {(type === 'GOAL' || ev.event_type === 'GOAL') && (
          <div>
            <label className="block text-[8.5px] font-extrabold text-dim tracking-[0.12em] mb-1.5">🅰 ΠΡΟΣΘΗΚΗ ΑΣΙΣΤ</label>
            <div className="flex gap-2">
              <select value={assist} onChange={e => setAssist(e.target.value)}
                className="flex-1 bg-turf rounded-xl px-3 py-2.5 text-chalk text-sm outline-none border border-chalk/[0.07]">
                <option value="">— διάλεξε —</option>
                {roster.filter(p => p.player_id !== player).map(p =>
                  <option key={p.player_id} value={p.player_id}>{p.full_name}</option>)}
              </select>
              <button disabled={!assist} onClick={() => assist && onAddAssist(ev, assist)}
                className="px-3.5 py-2.5 rounded-xl bg-lit/15 border border-lit/40 text-lit text-[12px] font-bold disabled:opacity-40">
                + Ασίστ
              </button>
            </div>
          </div>
        )}

        <div className="flex gap-2 mt-1">
          <button onClick={onDelete}
            className="px-3.5 py-3 rounded-xl bg-danger/15 border border-danger/30 text-danger text-[13px] font-bold">
            Διαγραφή
          </button>
          <button
            onClick={() => onSave(ev.event_id, {
              player_id: player, event_type: type, period,
              minute: minute ? parseInt(minute) : null,
            })}
            className="flex-1 py-3 rounded-xl bg-gradient-to-b from-lit to-brand text-white font-extrabold text-[14px]">
            Αποθήκευση
          </button>
        </div>
      </div>
    </div>
  )
}

/* ── Ομάδα στο scoreboard ── */
/* ── Χρονόμετρο αγώνα ── */
function ClockBar({ cp, startedAt, now, busy, onSet, onSetMinute }: {
  cp: string | null; startedAt: string | null; now: number; busy: boolean
  onSet: (cp: string | null, started: boolean) => void
  onSetMinute: (cp: 'H1' | 'H2' | 'ET', minute: number) => void
}) {
  const label = clockLabel(cp, startedAt, now)
  const running = isRunning(cp)
  const [fix, setFix] = useState(false)
  // Προεπιλογή ημιχρόνου στη διόρθωση: το τρέχον (ή Α΄)
  const [fixHalf, setFixHalf] = useState<'H1' | 'H2' | 'ET'>(
    cp === 'H2' ? 'H2' : cp === 'ET' ? 'ET' : 'H1')
  const [fixMin, setFixMin] = useState('')

  const Big = ({ children, onClick, tone = 'go' }: {
    children: React.ReactNode; onClick: () => void; tone?: 'go' | 'stop' | 'soft'
  }) => (
    <button onClick={onClick} disabled={busy}
      className={`flex-1 py-3 rounded-xl text-[13px] font-extrabold disabled:opacity-50
        ${tone === 'go' ? 'bg-brand text-chalk'
          : tone === 'stop' ? 'bg-danger/15 text-danger'
          : 'bg-turf border border-chalk/[0.08] text-silver'}`}>
      {children}
    </button>
  )

  const applyFix = () => {
    const m = parseInt(fixMin)
    if (isNaN(m) || m < 0) return toast.error('Βάλε λεπτό (π.χ. 18)')
    onSetMinute(fixHalf, m)
    setFix(false); setFixMin('')
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-turf border border-chalk/[0.06] p-2">
      <div className="flex items-center gap-2">
        {/* Ένδειξη */}
        <div className="shrink-0 w-[74px] text-center">
          {running ? (
            <div className="flex items-center justify-center gap-1.5">
              <LiveDot />
              <span className="text-[18px] font-extrabold text-chalk tnum leading-none">{label}</span>
            </div>
          ) : (
            <span className="text-[12px] font-extrabold text-dim tracking-[0.12em]">
              {label ?? '—'}
            </span>
          )}
        </div>

        {/* Κουμπιά ανάλογα με τη φάση */}
        <div className="flex-1 flex gap-2">
          {!cp && <Big onClick={() => onSet('H1', true)}>▶ Έναρξη Α΄</Big>}
          {cp === 'H1' && <Big tone="stop" onClick={() => onSet('HT', false)}>⏸ Ημίχρονο</Big>}
          {cp === 'HT' && <>
            <Big tone="soft" onClick={() => onSet('H1', true)}>↺ Πίσω στο Α΄</Big>
            <Big onClick={() => onSet('H2', true)}>▶ Έναρξη Β΄</Big>
          </>}
          {cp === 'H2' && <>
            <Big tone="soft" onClick={() => onSet('ET', true)}>Παράταση</Big>
            <Big tone="stop" onClick={() => onSet('FT', false)}>⏹ Λήξη</Big>
          </>}
          {cp === 'ET' && <Big tone="stop" onClick={() => onSet('FT', false)}>⏹ Λήξη</Big>}
          {cp === 'FT' && <Big tone="soft" onClick={() => onSet(null, false)}>↺ Επαναφορά</Big>}
        </div>

        {/* Άνοιγμα διόρθωσης χρόνου */}
        <button onClick={() => setFix(v => !v)} disabled={busy}
          className="shrink-0 w-9 h-9 rounded-lg bg-chalk/[0.05] border border-chalk/[0.08]
            text-silver text-[13px] disabled:opacity-50" title="Διόρθωση λεπτού">⏱</button>
      </div>

      {/* Διόρθωση: ημίχρονο + τρέχον λεπτό */}
      {fix && (
        <div className="flex items-center gap-2 pt-1 border-t border-chalk/[0.06]">
          <div className="flex bg-chalk/[0.04] rounded-lg p-[3px] border border-chalk/[0.07]">
            {(['H1', 'H2', 'ET'] as const).map(h => (
              <button key={h} onClick={() => setFixHalf(h)}
                className={`px-2.5 py-1.5 rounded-md text-[11px] font-extrabold
                  ${fixHalf === h ? 'bg-brand text-chalk' : 'text-dim'}`}>
                {h === 'H1' ? 'Α΄' : h === 'H2' ? 'Β΄' : 'Παρ.'}
              </button>
            ))}
          </div>
          <input inputMode="numeric" value={fixMin} onChange={e => setFixMin(e.target.value)}
            placeholder="λεπτό"
            className="w-[70px] bg-chalk/[0.04] rounded-lg px-2.5 py-2 text-chalk text-[13px] font-bold
              tnum outline-none border border-chalk/[0.07] focus:border-lit/50 placeholder:text-off" />
          <button onClick={applyFix} disabled={busy}
            className="flex-1 py-2 rounded-lg bg-brand text-chalk text-[12.5px] font-extrabold disabled:opacity-50">
            ✓ Όρισε &amp; συνέχισε
          </button>
        </div>
      )}
    </div>
  )
}

function Badge({ team, n }: { team: any; n: number }) {
  const inner = (
    <>
      <Crest url={team?.logo_url} name={team?.name} size={52} />
      <span className="text-xs font-bold text-chalk text-center leading-tight">
        {team?.name}
      </span>
      <span className="text-[8.5px] text-dim font-bold tracking-[0.04em]">
        {n} ΠΑΙΚΤΕΣ
      </span>
    </>
  )
  // Λογότυπο + όνομα clickable → σελίδα ομάδας
  return team?.team_id ? (
    <Link href={`/team/${team.team_id}`}
      className="flex-1 min-w-0 flex flex-col items-center gap-1.5 active:opacity-70">
      {inner}
    </Link>
  ) : (
    <div className="flex-1 min-w-0 flex flex-col items-center gap-1.5">{inner}</div>
  )
}

/* ── Συμμετοχές: μέσα / έξω ── */
/* ── Γραμμή παίκτη με drag ── */
function SortableRow({ p, on, note, onToggle, onEdit }: {
  p: Player; on: boolean; note?: string; onToggle: () => void; onEdit: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: p.player_id })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.7 : 1,
    zIndex: isDragging ? 20 : undefined,
  }
  return (
    <div ref={setNodeRef} style={style}
      className={`rounded-xl flex items-center border
        ${on ? 'bg-lit/[0.07] border-lit/[0.28]' : 'bg-turf border-transparent'}
        ${isDragging ? 'ring-1 ring-lit/40 bg-turf' : ''}`}>
      <button {...attributes} {...listeners} aria-label="Μετακίνηση"
        className="w-9 self-stretch shrink-0 grid place-items-center text-off text-lg
          touch-none cursor-grab active:cursor-grabbing">⠿</button>
      <button onClick={onToggle}
        className="flex-1 min-w-0 pr-1 py-3 flex items-center gap-3">
        <span className="w-6 text-[12.5px] font-extrabold text-dim text-center shrink-0 tnum">
          {p.number ?? '—'}
        </span>
        <Avatar url={p.photo_url} name={p.full_name} size={28} />
        <span className={`flex-1 text-left min-w-0 ${on ? 'text-chalk' : 'text-chalk/[0.28]'}`}>
          <span className="block text-[14.5px] font-semibold truncate">{p.full_name}</span>
          {note && <span className="block text-[10.5px] text-lit truncate">📝 {note}</span>}
        </span>
        <span className="text-[9px] font-bold text-dim tracking-[0.06em] shrink-0">
          {on ? 'ΣΥΜΜΕΤΟΧΗ' : 'ΕΚΤΟΣ'}
        </span>
      </button>
      <button onClick={onEdit} aria-label="Επεξεργασία"
        className="w-11 self-stretch shrink-0 grid place-items-center text-silver
          text-[15px] active:bg-chalk/[0.06] rounded-r-xl">✎</button>
    </div>
  )
}

/* ── Στήσιμο σύνθεσης σε γήπεδο (διάταξη + θέσεις + πάγκος) ── */
function LineupBuilder({
  teamA, teamB, teamIdA, teamIdB, rosterA, rosterB, setRosterA, setRosterB,
  formA, formB, setFormA, setFormB, lineA, lineB, setLineA, setLineB,
  benchA, benchB, setBenchA, setBenchB, notes, saveNote, onSave, saving,
}: any) {
  const supabase = createClient()
  const [tab, setTab] = useState<Side>('a')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Player | null>(null)
  const [busy, setBusy] = useState(false)
  const [assign, setAssign] = useState<{ mode: 'slot' | 'bench'; slot?: number } | null>(null)
  const [customForms, setCustomForms] = useState<string[]>([])

  useEffect(() => {
    try { setCustomForms(JSON.parse(localStorage.getItem('formations') || '[]')) } catch {}
  }, [])

  const roster   = tab === 'a' ? rosterA : rosterB
  const setRoster = tab === 'a' ? setRosterA : setRosterB
  const teamId   = tab === 'a' ? teamIdA : teamIdB
  const teamName = tab === 'a' ? teamA?.name : teamB?.name
  const form     = tab === 'a' ? formA : formB
  const setForm  = tab === 'a' ? setFormA : setFormB
  const line: (string | null)[] = tab === 'a' ? lineA : lineB
  const setLine  = tab === 'a' ? setLineA : setLineB
  const bench: string[] = tab === 'a' ? benchA : benchB
  const setBench = tab === 'a' ? setBenchA : setBenchB

  const byId: Record<string, Player> = Object.fromEntries(roster.map((p: Player) => [p.player_id, p]))
  const placed = new Set(line.filter(Boolean) as string[])
  const allForms = [...FORMATIONS, ...customForms.filter(f => !FORMATIONS.includes(f))]

  function changeForm(f: string) { setForm(f); setLine(normalizeLine(line, f)) }

  function addCustomForm() {
    const f = prompt('Νέα διάταξη (π.χ. 2-3-2):')?.trim()
    if (!f) return
    if (!validFormation(f)) { toast.error('Μη έγκυρη διάταξη'); return }
    const next = [...new Set([...customForms, f])]
    setCustomForms(next); localStorage.setItem('formations', JSON.stringify(next))
    changeForm(f)
  }

  function assignPlayer(pid: string) {
    if (!assign) return
    if (assign.mode === 'slot' && assign.slot != null) {
      const nl = line.map(x => (x === pid ? null : x))
      nl[assign.slot] = pid
      setLine(nl)
      setBench(bench.filter(b => b !== pid))
    } else {
      if (line.includes(pid)) setLine(line.map(x => (x === pid ? null : x)))
      if (!bench.includes(pid)) setBench([...bench, pid])
    }
    setAssign(null)
  }
  function clearSlot(i: number) { const nl = [...line]; nl[i] = null; setLine(nl) }
  function removeBench(pid: string) { setBench(bench.filter(b => b !== pid)) }

  async function addPlayer(name: string, number: string) {
    setBusy(true)
    const { data, error } = await supabase.from('players').insert({
      full_name: name.trim(), number: number ? parseInt(number) : null,
      team_id: teamId, active: true,
    }).select().single()
    setBusy(false)
    if (error || !data) { toast.error('Δεν προστέθηκε ο παίκτης'); return }
    setRoster([...roster, data])
    setBench([...bench, data.player_id])
    toast.success('Ο παίκτης προστέθηκε στον πάγκο'); setAdding(false)
  }
  async function savePlayer(p: Player, name: string, number: string) {
    setBusy(true)
    const { error } = await supabase.from('players').update({
      full_name: name.trim(), number: number ? parseInt(number) : null,
    }).eq('player_id', p.player_id)
    setBusy(false)
    if (error) { toast.error('Δεν αποθηκεύτηκε'); return }
    setRoster(roster.map((x: Player) => x.player_id === p.player_id
      ? { ...x, full_name: name.trim(), number: number ? parseInt(number) : null } : x))
    toast.success('Αποθηκεύτηκε'); setEditing(null)
  }
  async function deletePlayer(p: Player) {
    if (!confirm(`Αφαίρεση του «${p.full_name}» από το ρόστερ;`)) return
    setBusy(true)
    const { error } = await supabase.from('players').delete().eq('player_id', p.player_id)
    setBusy(false)
    if (error) { toast.error('Δεν αφαιρέθηκε (ίσως έχει φάσεις)'); return }
    setRoster(roster.filter((x: Player) => x.player_id !== p.player_id))
    setLine(line.map(x => (x === p.player_id ? null : x)))
    setBench(bench.filter(b => b !== p.player_id))
    setEditing(null)
  }

  const starters = line.filter(Boolean).length
  const benchPlayers = bench.map(id => byId[id]).filter(Boolean) as Player[]
  const totalStarters = (lineA.filter(Boolean).length as number) + (lineB.filter(Boolean).length as number)
  const accent = tab === 'a' ? '#E05B1F' : '#3E6DDB'

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="px-3.5 pt-3.5 pb-2">
        <h2 className="text-base font-bold text-chalk tracking-tight">Σύνθεση & Διάταξη</h2>
        <p className="text-[11px] text-dim mt-0.5">Διάλεξε διάταξη, πάτα θέση → βάλε παίκτη.</p>
      </div>

      {/* Ομάδα */}
      <div className="px-3.5 pb-2">
        <div className="flex bg-turf rounded-xl p-[3px] border border-chalk/[0.05]">
          {([['a', teamA], ['b', teamB]] as const).map(([s, t]) => (
            <button key={s} onClick={() => setTab(s as Side)}
              className={`flex-1 py-2.5 px-1.5 rounded-lg text-[12.5px] font-bold truncate
                ${tab === s ? 'bg-brand text-chalk' : 'text-dim'}`}>
              {t?.name}
              <span className="ml-1.5 text-[11px] opacity-50">
                {(s === 'a' ? lineA : lineB).filter(Boolean).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Διάταξη */}
      <div className="px-3.5 pb-2 flex gap-1.5 overflow-x-auto">
        {allForms.map(f => (
          <button key={f} onClick={() => changeForm(f)}
            className={`shrink-0 px-3 py-2 rounded-lg text-[12px] font-extrabold tnum
              ${form === f ? 'bg-brand text-chalk' : 'bg-turf text-dim border border-chalk/[0.06]'}`}>
            {f}
          </button>
        ))}
        <button onClick={addCustomForm}
          className="shrink-0 px-3 py-2 rounded-lg text-[12px] font-extrabold
            bg-lit/[0.12] text-lit">＋</button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 pb-3" style={{ overflowAnchor: 'none' }}>
        {/* Γήπεδο */}
        <LineupPitch formation={form} line={line} players={byId} accent={accent} notes={notes}
          onSlot={(i) => setAssign({ mode: 'slot', slot: i })} />

        {/* Πάγκος / Αλλαγές */}
        <div className="mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-[9px] font-extrabold text-dim tracking-[0.12em]">
              ΠΑΓΚΟΣ / ΑΛΛΑΓΕΣ
            </p>
            <div className="flex gap-1.5">
              <button onClick={() => setAdding(true)}
                className="text-[11px] font-bold text-lit bg-lit/[0.12] rounded-lg px-2.5 py-1.5">
                + Νέος
              </button>
              <button onClick={() => setAssign({ mode: 'bench' })}
                className="text-[11px] font-bold text-silver bg-chalk/[0.06] rounded-lg px-2.5 py-1.5">
                + Πάγκος
              </button>
            </div>
          </div>
          {benchPlayers.length === 0 ? (
            <p className="text-[11px] text-off py-2">Κανείς στον πάγκο.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {benchPlayers.map(p => (
                <span key={p.player_id}
                  className="flex items-center gap-1.5 bg-turf border border-chalk/[0.06]
                    rounded-lg pl-2 pr-1 py-1.5">
                  <span className="text-[11px] font-extrabold text-dim tnum">{p.number ?? '·'}</span>
                  <span className="text-[12px] font-semibold text-chalk">{shortName(p.full_name)}</span>
                  <button onClick={() => setEditing(p)}
                    className="w-5 h-5 grid place-items-center text-silver text-[11px]">✎</button>
                  <button onClick={() => removeBench(p.player_id)}
                    className="w-5 h-5 grid place-items-center text-dim text-[11px]">✕</button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="p-3.5">
        <button onClick={onSave} disabled={!totalStarters || saving}
          className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand
            text-white font-extrabold text-[15px] disabled:opacity-25
            shadow-[0_4px_16px_rgba(224,91,31,0.3)]">
          {saving ? 'Αποθήκευση…' : 'Αποθήκευση & συνέχεια'}
        </button>
        <p className="text-[10px] text-off text-center mt-1.5">
          {teamName}: {starters} βασικοί · {benchPlayers.length} πάγκος · ο αγώνας ξεκινά με «Έναρξη Α΄»
        </p>
      </div>

      {assign && (
        <RosterSheet
          title={assign.mode === 'bench' ? 'Πρόσθεσε στον πάγκο' : `Θέση ${assign.slot === 0 ? 'Τερματοφύλακα' : assign.slot}`}
          teamName={teamName}
          players={roster} notes={notes} placed={placed} bench={new Set(bench)}
          showClear={assign.mode === 'slot' && assign.slot != null && !!line[assign.slot!]}
          onPick={assignPlayer}
          onClear={() => { if (assign.slot != null) clearSlot(assign.slot); setAssign(null) }}
          onAdd={() => { setAssign(null); setAdding(true) }}
          onEdit={(p: Player) => { setAssign(null); setEditing(p) }}
          onClose={() => setAssign(null)}
        />
      )}

      {adding && (
        <AddPlayerSheet teamName={teamName} busy={busy}
          onAdd={addPlayer} onClose={() => setAdding(false)} />
      )}
      {editing && (
        <EditPlayerSheet player={editing} busy={busy}
          note={notes?.[editing.player_id] ?? ''}
          onSaveNote={(t: string) => saveNote(editing.player_id, t)}
          onSave={savePlayer} onDelete={deletePlayer}
          onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

/* ── Επιλογή παίκτη για θέση/πάγκο ── */
function RosterSheet({ title, teamName, players, notes, placed, bench, showClear, onPick, onClear, onAdd, onEdit, onClose }: {
  title: string; teamName?: string; players: Player[]; notes?: Record<string, string>
  placed: Set<string>; bench: Set<string>; showClear?: boolean
  onPick: (id: string) => void; onClear: () => void; onAdd: () => void
  onEdit: (p: Player) => void; onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75" />
      <div onClick={e => e.stopPropagation()}
        className="relative bg-turf rounded-t-[20px] max-h-[80vh] flex flex-col border-t-2 border-brand">
        <div className="px-4.5 pt-4.5 pb-3 shrink-0 border-b border-chalk/[0.06] flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-chalk truncate">{title}</h3>
            <p className="text-[11px] text-dim">{teamName}</p>
          </div>
          <button onClick={onAdd}
            className="text-[11px] font-bold text-lit bg-lit/[0.12] rounded-lg px-2.5 py-2 shrink-0">
            + Νέος
          </button>
          <button onClick={onClose}
            className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06] grid place-items-center text-silver text-sm shrink-0">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto px-3.5 py-3">
          {showClear && (
            <button onClick={onClear}
              className="w-full mb-2 py-3 rounded-xl bg-danger/15 text-danger font-bold text-[13px]">
              Άδειασε τη θέση
            </button>
          )}
          <div className="flex flex-col gap-1">
            {players.map((p: Player) => {
              const inSlot = placed.has(p.player_id)
              const onBench = bench.has(p.player_id)
              return (
                <div key={p.player_id}
                  className="w-full bg-chalk/[0.04] rounded-xl flex items-center">
                  <button onClick={() => onPick(p.player_id)}
                    className="flex-1 min-w-0 px-3.5 py-3 flex items-center gap-3 text-left active:bg-chalk/[0.09] rounded-l-xl">
                    <span className="w-6 text-[12.5px] font-extrabold text-dim text-center shrink-0 tnum">
                      {p.number ?? '—'}
                    </span>
                    <Avatar url={p.photo_url} name={p.full_name} size={30} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[14px] font-semibold text-chalk truncate">{p.full_name}</span>
                      {notes?.[p.player_id] && (
                        <span className="block text-[11px] text-lit truncate">📝 {notes[p.player_id]}</span>
                      )}
                    </span>
                    {(inSlot || onBench) && (
                      <span className={`text-[8.5px] font-extrabold shrink-0 tracking-[0.06em]
                        ${inSlot ? 'text-lit' : 'text-dim'}`}>
                        {inSlot ? 'ΓΗΠΕΔΟ' : 'ΠΑΓΚΟΣ'}
                      </span>
                    )}
                  </button>
                  <button onClick={() => onEdit(p)}
                    className="w-11 self-stretch grid place-items-center text-silver text-[15px] active:bg-chalk/[0.06] rounded-r-xl shrink-0">✎</button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

function SquadPicker({
  teamA, teamB, teamIdA, teamIdB, rosterA, rosterB, setRosterA, setRosterB,
  inA, inB, setInA, setInB, notes, saveNote, onSave, saving,
}: any) {
  const supabase = createClient()
  const [tab, setTab]       = useState<Side>('a')
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Player | null>(null)
  const [busy, setBusy]     = useState(false)

  const roster    = tab === 'a' ? rosterA : rosterB
  const setRoster = tab === 'a' ? setRosterA : setRosterB
  const teamId    = tab === 'a' ? teamIdA : teamIdB
  const teamName  = tab === 'a' ? teamA?.name : teamB?.name
  const set       = tab === 'a' ? inA : inB
  const setSet    = tab === 'a' ? setInA : setInB

  const toggle = (id: string) => {
    const next = new Set(set)
    next.has(id) ? next.delete(id) : next.add(id)
    setSet(next)
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  )

  async function persistOrder(list: Player[]) {
    await Promise.all(list.map((p, i) =>
      supabase.from('players').update({ sort_order: i }).eq('player_id', p.player_id)
    )).catch(() => {})
  }

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e
    if (!over || active.id === over.id) return
    const oldIndex = roster.findIndex((p: Player) => p.player_id === active.id)
    const newIndex = roster.findIndex((p: Player) => p.player_id === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    const next = arrayMove(roster as Player[], oldIndex, newIndex)
    setRoster(next)
    persistOrder(next)
  }

  async function addPlayer(name: string, number: string) {
    setBusy(true)
    const { data, error } = await supabase.from('players').insert({
      full_name: name.trim(),
      number: number ? parseInt(number) : null,
      team_id: teamId,
      active: true,
    }).select().single()
    setBusy(false)

    if (error || !data) { toast.error('Δεν προστέθηκε ο παίκτης'); return }
    setRoster([...roster, data])
    const next = new Set(set); next.add(data.player_id); setSet(next)
    toast.success('Ο παίκτης προστέθηκε')
    setAdding(false)
  }

  async function savePlayer(p: Player, name: string, number: string) {
    setBusy(true)
    const { error } = await supabase.from('players').update({
      full_name: name.trim(),
      number: number ? parseInt(number) : null,
    }).eq('player_id', p.player_id)
    setBusy(false)
    if (error) { toast.error('Δεν αποθηκεύτηκε'); return }
    setRoster(roster.map((x: Player) => x.player_id === p.player_id
      ? { ...x, full_name: name.trim(), number: number ? parseInt(number) : null } : x))
    toast.success('Αποθηκεύτηκε')
    setEditing(null)
  }

  async function deletePlayer(p: Player) {
    if (!confirm(`Αφαίρεση του «${p.full_name}» από το ρόστερ;`)) return
    setBusy(true)
    const { error } = await supabase.from('players').delete().eq('player_id', p.player_id)
    setBusy(false)
    if (error) { toast.error('Δεν αφαιρέθηκε (ίσως έχει φάσεις)'); return }
    setRoster(roster.filter((x: Player) => x.player_id !== p.player_id))
    const next = new Set(set); next.delete(p.player_id); setSet(next)
    toast.success('Αφαιρέθηκε')
    setEditing(null)
  }

  const total = inA.size + inB.size

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="px-3.5 pt-4 pb-3">
        <h2 className="text-base font-bold text-chalk tracking-tight">Συμμετοχές</h2>
        <p className="text-xs text-dim mt-0.5">
          Πάτα παίκτη για να τον βάλεις στη σύνθεση
        </p>
      </div>

      <div className="px-3.5 pb-2.5">
        <div className="flex bg-turf rounded-xl p-[3px] border border-chalk/[0.05]">
          {([['a', teamA, inA], ['b', teamB, inB]] as const).map(([s, t, st]) => (
            <button key={s} onClick={() => setTab(s as Side)}
              className={`flex-1 py-2.5 px-1.5 rounded-lg text-[12.5px] font-bold truncate
                ${tab === s ? 'bg-brand text-chalk' : 'text-dim'}`}>
              {t?.name}
              <span className="ml-1.5 text-[11px] opacity-50">{(st as Set<string>).size}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex gap-1.5 px-3.5 pb-2.5">
        <button
          onClick={() => setSet(new Set(roster.map((p: Player) => p.player_id)))}
          className="flex-1 py-2 rounded-lg bg-chalk/[0.04] text-[11px]
            font-bold text-silver">
          Όλοι
        </button>
        <button onClick={() => setSet(new Set())}
          className="flex-1 py-2 rounded-lg bg-chalk/[0.04] text-[11px]
            font-bold text-silver">
          Καθαρισμός
        </button>
        <button onClick={() => setAdding(true)}
          className="flex-1 py-2 rounded-lg bg-lit/[0.12] text-[11px]
            font-bold text-lit">
          + Νέος παίκτης
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={roster.map((p: Player) => p.player_id)}
            strategy={verticalListSortingStrategy}>
            <div className="flex flex-col gap-1">
              {roster.map((p: Player) => (
                <SortableRow key={p.player_id} p={p}
                  on={set.has(p.player_id)}
                  note={notes?.[p.player_id]}
                  onToggle={() => toggle(p.player_id)}
                  onEdit={() => setEditing(p)} />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      </div>

      <div className="p-3.5">
        <button onClick={onSave} disabled={!total || saving}
          className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand
            text-white font-extrabold text-[15px] disabled:opacity-25
            shadow-[0_4px_16px_rgba(224,91,31,0.3)]">
          {saving ? 'Αποθήκευση…' : 'Έναρξη αγώνα'}
        </button>
      </div>

      {adding && (
        <AddPlayerSheet
          teamName={teamName} busy={busy}
          onAdd={addPlayer} onClose={() => setAdding(false)}
        />
      )}

      {editing && (
        <EditPlayerSheet
          player={editing} busy={busy}
          note={notes?.[editing.player_id] ?? ''}
          onSaveNote={(t: string) => saveNote(editing.player_id, t)}
          onSave={savePlayer} onDelete={deletePlayer}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

/* ── Επεξεργασία / αφαίρεση παίκτη ── */
function EditPlayerSheet({ player, busy, note, onSaveNote, onSave, onDelete, onClose }: {
  player: Player; busy: boolean
  note: string
  onSaveNote: (t: string) => void
  onSave: (p: Player, name: string, number: string) => void
  onDelete: (p: Player) => void
  onClose: () => void
}) {
  const [name, setName] = useState(player.full_name)
  const [num, setNum]   = useState(player.number != null ? String(player.number) : '')
  const [noteVal, setNoteVal] = useState(note)

  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75" />
      <div onClick={e => e.stopPropagation()}
        className="relative bg-turf rounded-t-[20px] flex flex-col
          border-t-2 border-brand p-4 gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-chalk">Επεξεργασία παίκτη</h3>
          <button onClick={onClose}
            className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06]
              grid place-items-center text-silver text-sm">✕</button>
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim
            tracking-[0.12em] mb-1.5 pl-0.5">ΟΝΟΜΑΤΕΠΩΝΥΜΟ</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus
            className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
              outline-none border border-chalk/[0.07] focus:border-lit/50" />
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim
            tracking-[0.12em] mb-1.5 pl-0.5">ΝΟΥΜΕΡΟ</label>
          <input value={num} onChange={e => setNum(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric" placeholder="—"
            className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
              outline-none border border-chalk/[0.07] focus:border-lit/50" />
        </div>

        {/* Σχόλιο μόνο γι' αυτό το ματς (π.χ. ροζ παπούτσια) */}
        <div>
          <label className="block text-[8.5px] font-extrabold text-lit
            tracking-[0.12em] mb-1.5 pl-0.5">ΣΗΜΕΙΩΣΗ ΓΙΑ ΤΟ ΜΑΤΣ</label>
          <input value={noteVal}
            onChange={e => setNoteVal(e.target.value)}
            onBlur={() => { if (noteVal !== note) onSaveNote(noteVal) }}
            placeholder="π.χ. ροζ παπούτσια, κοτσίδα…"
            className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
              outline-none border border-lit/25 focus:border-lit/50 placeholder:text-off" />
          <p className="text-[10px] text-off mt-1 pl-0.5">Μένει μόνο γι' αυτόν τον αγώνα.</p>
        </div>

        <button onClick={() => { if (noteVal !== note) onSaveNote(noteVal); onSave(player, name, num) }}
          disabled={busy || !name.trim()}
          className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand
            text-white font-extrabold text-[15px] disabled:opacity-40">
          {busy ? 'Αποθήκευση…' : 'Αποθήκευση'}
        </button>
        <button onClick={() => onDelete(player)} disabled={busy}
          className="w-full py-3 rounded-xl bg-danger/15 text-danger
            font-bold text-[13px] disabled:opacity-40">
          Αφαίρεση από το ρόστερ
        </button>
      </div>
    </div>
  )
}

/* ── Προσθήκη νέου παίκτη (από τις συνθέσεις) ── */
function AddPlayerSheet({ teamName, busy, onAdd, onClose }: {
  teamName?: string; busy: boolean
  onAdd: (name: string, number: string) => void; onClose: () => void
}) {
  const [name, setName] = useState('')
  const [num, setNum]   = useState('')

  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75" />
      <div onClick={e => e.stopPropagation()}
        className="relative bg-turf rounded-t-[20px] flex flex-col
          border-t-2 border-brand p-4 gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-chalk">
            Νέος παίκτης{teamName ? ` · ${teamName}` : ''}
          </h3>
          <button onClick={onClose}
            className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06]
              grid place-items-center text-silver text-sm">✕</button>
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim
            tracking-[0.12em] mb-1.5 pl-0.5">ΟΝΟΜΑΤΕΠΩΝΥΜΟ</label>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus
            placeholder="Παύλου Γιάννης"
            className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
              outline-none border border-chalk/[0.07] focus:border-lit/50
              placeholder:text-off" />
        </div>

        <div>
          <label className="block text-[8.5px] font-extrabold text-dim
            tracking-[0.12em] mb-1.5 pl-0.5">ΝΟΥΜΕΡΟ</label>
          <input value={num} onChange={e => setNum(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric" placeholder="9"
            className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
              outline-none border border-chalk/[0.07] focus:border-lit/50
              placeholder:text-off" />
        </div>

        <button onClick={() => onAdd(name, num)} disabled={busy || !name.trim()}
          className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand
            text-white font-extrabold text-[15px] disabled:opacity-40
            shadow-[0_4px_16px_rgba(224,91,31,0.3)]">
          {busy ? 'Προσθήκη…' : 'Προσθήκη στη σύνθεση'}
        </button>
      </div>
    </div>
  )
}

/* ── Επιλογή παίκτη ── */
/* ── Πλέγμα ομάδας: ονόματα μόνιμα ορατά, tap = επιλογή παίκτη ── */
function TeamGrid({ name, players, bench, side, notes, dimmed, onTap, stats }: {
  name?: string; players: Player[]; bench?: Player[]; side: Side; notes?: Record<string, string>
  dimmed?: boolean; onTap: (p: Player, s: Side) => void
  stats?: Record<string, { g: number; a: number; y: number; r: number }>
}) {
  const Row = (p: Player, sub: boolean) => {
    const st = stats?.[p.player_id]
    return (
      <button key={p.player_id} onClick={() => onTap(p, side)}
        className={`w-full rounded-lg pl-1.5 pr-2 py-2 flex items-center gap-1.5
          border active:bg-brand/25 text-left
          ${sub ? 'bg-turf/60 border-chalk/[0.04]' : 'bg-turf border-chalk/[0.05]'}`}>
        <span className="w-5 text-[11px] font-extrabold text-dim text-center shrink-0 tnum self-start mt-0.5">
          {p.number ?? '·'}
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block text-[12.5px] font-semibold leading-tight break-words
            ${sub ? 'text-chalk/70' : 'text-chalk'}`}>
            {p.full_name}
          </span>
          {notes?.[p.player_id] && (
            <span className="block text-[9px] text-lit leading-tight break-words">📝 {notes[p.player_id]}</span>
          )}
        </span>
        {st && (st.g || st.a || st.y || st.r) ? (
          <span className="shrink-0 flex items-center gap-0.5 text-[10px] font-extrabold self-start mt-0.5">
            {st.g > 0 && <span>⚽{st.g > 1 ? st.g : ''}</span>}
            {st.a > 0 && <span>🅰{st.a > 1 ? st.a : ''}</span>}
            {st.y > 0 && <span>🟨</span>}
            {st.r > 0 && <span>🟥</span>}
          </span>
        ) : null}
      </button>
    )
  }
  const hasBench = (bench?.length ?? 0) > 0
  return (
    <div className={dimmed ? 'opacity-35 pointer-events-none' : ''}>
      <p className="text-[9px] font-extrabold text-dim tracking-[0.08em] mb-1.5 px-0.5 truncate">
        {name?.toUpperCase()}
      </p>
      <div className="flex flex-col gap-1">
        {players.length === 0 && !hasBench ? (
          <p className="text-[10px] text-off px-1 py-2">— χωρίς παίκτες —</p>
        ) : players.map(p => Row(p, false))}

        {hasBench && (
          <>
            {/* Διαχωριστική γραμμή: από κάτω οι αναπληρωματικοί (μπερδεύεται ο σπίκερ με τις αλλαγές) */}
            <div className="flex items-center gap-1.5 mt-1.5 mb-0.5 px-0.5">
              <span className="h-px flex-1 bg-chalk/[0.12]" />
              <span className="text-[8px] font-extrabold text-off tracking-[0.14em] shrink-0">
                ΑΝΑΠΛΗΡΩΜΑΤΙΚΟΙ
              </span>
              <span className="h-px flex-1 bg-chalk/[0.12]" />
            </div>
            {bench!.map(p => Row(p, true))}
          </>
        )}
      </div>
    </div>
  )
}

/* ── Επιλογή φάσης για τον επιλεγμένο παίκτη ── */
function EventSheet({ player, teamName, minuteLabel, isPen, onPick, onEdit, onClose }: {
  player: Player; teamName?: string; minuteLabel: string; isPen: boolean
  onPick: (ev: EventType) => void; onEdit: () => void; onClose: () => void
}) {
  const opts = isPen ? PEN_EVENTS : PLAY_EVENTS
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75" />
      <div onClick={e => e.stopPropagation()}
        className="relative bg-turf rounded-t-[20px] flex flex-col border-t-2 border-brand pb-7">
        <div className="px-4.5 pt-4.5 pb-3 flex items-center gap-3 border-b border-chalk/[0.06]">
          <Avatar url={player.photo_url} name={player.full_name} size={40} />
          <div className="flex-1 min-w-0">
            <h3 className="text-base font-bold text-chalk truncate">
              {player.number != null ? <span className="text-dim">#{player.number} </span> : null}{player.full_name}
            </h3>
            <p className="text-[11px] text-dim mt-0.5">
              {teamName}{minuteLabel ? ` · ${minuteLabel}` : ''}
            </p>
          </div>
          <button onClick={onEdit}
            className="px-2.5 h-[30px] rounded-lg bg-chalk/[0.06] border border-chalk/[0.08]
              grid place-items-center text-silver text-[12px] font-bold shrink-0">✎ Επεξ.</button>
          <button onClick={onClose}
            className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06]
              grid place-items-center text-silver text-sm shrink-0">✕</button>
        </div>
        <div className={`px-3.5 py-4 grid gap-2 ${isPen ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {opts.map(t => (
            <button key={t} onClick={() => onPick(t)}
              className="bg-chalk/[0.04] rounded-xl py-4 flex flex-col items-center gap-1.5
                border border-chalk/[0.05] active:bg-chalk/[0.09]">
              <span className="text-[26px]">{EVENTS[t].icon}</span>
              <span className="text-[11px] font-bold text-silver">{EVENTS[t].label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Επεξεργασία στοιχείων παίκτη (νούμερο & όνομα & σημείωση) από το γήπεδο. */
function PlayerEditSheet({ player, note, onSaveNote, onSave, onClose }: {
  player: Player; note: string; onSaveNote: (v: string) => void
  onSave: (patch: { full_name?: string; number?: number | null }) => void; onClose: () => void
}) {
  const [name, setName] = useState(player.full_name ?? '')
  const [num, setNum] = useState(player.number != null ? String(player.number) : '')
  const [noteVal, setNoteVal] = useState(note)
  const [busy, setBusy] = useState(false)
  return (
    <div className="fixed inset-0 z-[60] flex flex-col justify-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/75" />
      <div onClick={e => e.stopPropagation()}
        className="relative bg-turf rounded-t-[20px] flex flex-col border-t-2 border-lit pb-7">
        <div className="px-4.5 pt-4.5 pb-3 flex items-center gap-3 border-b border-chalk/[0.06]">
          <span className="text-lg">✎</span>
          <h3 className="flex-1 text-base font-bold text-chalk">Επεξεργασία παίκτη</h3>
          <button onClick={onClose}
            className="w-[30px] h-[30px] rounded-lg bg-chalk/[0.06] grid place-items-center text-silver text-sm">✕</button>
        </div>
        <div className="px-4 py-4 flex flex-col gap-3">
          <div>
            <label className="block text-[9px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΟΝΟΜΑΤΕΠΩΝΥΜΟ</label>
            <input value={name} onChange={e => setName(e.target.value)} placeholder="Όνομα Επίθετο"
              className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
                outline-none border border-chalk/[0.07] focus:border-lit/50" />
          </div>
          <div>
            <label className="block text-[9px] font-extrabold text-dim tracking-[0.12em] mb-1.5">ΝΟΥΜΕΡΟ</label>
            <input value={num} onChange={e => setNum(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="π.χ. 10"
              className="w-[120px] bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-lg font-extrabold tnum
                outline-none border border-chalk/[0.07] focus:border-lit/50" />
          </div>
          <div>
            <label className="block text-[9px] font-extrabold text-dim tracking-[0.12em] mb-1.5">📝 ΣΗΜΕΙΩΣΗ (για αναγνώριση)</label>
            <input value={noteVal} onChange={e => setNoteVal(e.target.value)} placeholder="π.χ. ροζ παπούτσια"
              className="w-full bg-chalk/[0.04] rounded-xl px-3.5 py-3 text-chalk text-sm
                outline-none border border-chalk/[0.07] focus:border-lit/50" />
          </div>
          <button disabled={busy}
            onClick={async () => {
              if (!name.trim()) { toast.error('Γράψε όνομα'); return }
              setBusy(true)
              if (noteVal.trim() !== note.trim()) onSaveNote(noteVal)
              await onSave({ full_name: name.trim(), number: num.trim() ? parseInt(num) : null })
              setBusy(false)
            }}
            className="w-full py-3.5 rounded-xl bg-gradient-to-b from-lit to-brand text-white
              font-extrabold text-[15px] mt-1 disabled:opacity-50">
            {busy ? 'Αποθήκευση…' : 'Αποθήκευση'}
          </button>
        </div>
      </div>
    </div>
  )
}
