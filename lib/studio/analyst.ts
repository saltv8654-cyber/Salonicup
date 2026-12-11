/**
 * DATA ANALYST AGENT
 * Διαβάζει ΠΡΑΓΜΑΤΙΚΑ δεδομένα SALONICUP και βρίσκει ιστορίες.
 * Κάθε γεγονός (Fact) κουβαλά την πηγή του — τίποτα επινοημένο.
 * Τρέχει μόνο server-side (service role).
 */
import type { SupabaseClient } from '@supabase/supabase-js'

export interface Fact {
  text: string
  source: { table: 'matches' | 'events' | 'standings' | 'player_stats' | 'teams'; id: string }
}

export interface Storyline {
  key: string                // σταθερό id για επιλογή στο UI
  theme: 'the_beginning' | 'rivals' | 'challenger' | 'derby' | 'fall' | 'title_race'
  title: string
  summary: string
  score: number              // πόσο «δυνατή» είναι η ιστορία (για ταξινόμηση)
  league_id: string
  league_name: string
  team_ids: string[]
  player_ids: string[]
  match_ids: string[]
  facts: Fact[]
}

type Team = {
  team_id: string; league_id: string; name: string; logo_url: string | null
  kit_primary: string | null; kit_secondary: string | null; kit_pattern: string | null
}
type Match = {
  match_id: string; league_id: string; round: number; match_date: string | null
  team_a: string; team_b: string; goals_team_a: number; goals_team_b: number
  pens_team_a: number; pens_team_b: number; match_status: string
  mvp_player_id: string | null; stage: string | null
}
type Ev = { event_id: string; match_id: string; team_id: string; player_id: string; event_type: string; period: string; minute: number | null }
type Standing = { team_id: string; league_id: string; team_name: string; played: number; wins: number; draws: number; losses: number; goals_for: number; goals_against: number; points: number; position: number }
type PStat = { player_id: string; team_id: string; league_id: string; full_name: string; number: number | null; photo_url: string | null; team_name: string; appearances: number; goals: number; assists: number; mvp_awards: number }

export interface LeagueData {
  leagues: { league_id: string; name: string; season: string }[]
  teams: Team[]
  matches: Match[]
  events: Ev[]
  standings: Standing[]
  players: PStat[]
}

const PLAYED = new Set(['Played', 'Forfeit'])

/** Πρωταθλήματα που ΔΕΝ μπαίνουν στη σειρά (ούτε στο ιστορικό αντιπαλοτήτων). */
export const EXCLUDED_LEAGUES = [/summer/i]
export const isExcludedLeague = (name: string) => EXCLUDED_LEAGUES.some(r => r.test(name))

/** Φέρνει σε σελίδες ώστε να μη χτυπάμε το όριο 1000 γραμμών του PostgREST. */
async function all<T>(q: () => any, page = 1000): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += page) {
    const { data, error } = await q().range(from, from + page - 1)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < page) break
  }
  return out
}

export async function loadData(db: SupabaseClient): Promise<LeagueData> {
  const [leagues, teams, matches, events, standings, players] = await Promise.all([
    all<any>(() => db.from('leagues').select('league_id, name, season').order('sort_order')),
    all<Team>(() => db.from('teams').select('team_id, league_id, name, logo_url, kit_primary, kit_secondary, kit_pattern')),
    all<Match>(() => db.from('matches').select('match_id, league_id, round, match_date, team_a, team_b, goals_team_a, goals_team_b, pens_team_a, pens_team_b, match_status, mvp_player_id, stage').order('match_date', { ascending: true })),
    all<Ev>(() => db.from('events').select('event_id, match_id, team_id, player_id, event_type, period, minute')),
    all<Standing>(() => db.from('standings').select('team_id, league_id, team_name, played, wins, draws, losses, goals_for, goals_against, points, position')),
    all<PStat>(() => db.from('player_stats').select('player_id, team_id, league_id, full_name, number, photo_url, team_name, appearances, goals, assists, mvp_awards')),
  ])
  const ok = new Set(leagues.filter(l => !isExcludedLeague(l.name)).map(l => l.league_id))
  const ms = matches.filter(m => ok.has(m.league_id))
  const mids = new Set(ms.map(m => m.match_id))
  return {
    leagues: leagues.filter(l => ok.has(l.league_id)),
    teams: teams.filter(t => ok.has(t.league_id)),
    matches: ms,
    events: events.filter(e => mids.has(e.match_id)),
    standings: standings.filter(s => ok.has(s.league_id)),
    players: players.filter(p => ok.has(p.league_id)),
  }
}

/* ── βοηθητικά ── */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9α-ω]/g, '')
const d = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('el-GR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Athens' }) : 'χωρίς ημερομηνία'
const score = (m: Match) => `${m.goals_team_a}-${m.goals_team_b}` + (m.pens_team_a || m.pens_team_b ? ` (πέν. ${m.pens_team_a}-${m.pens_team_b})` : '')

export class Analyst {
  teamById = new Map<string, Team>()
  leagueById = new Map<string, { league_id: string; name: string; season: string }>()
  playerById = new Map<string, PStat>()
  played: Match[]
  constructor(public data: LeagueData) {
    data.teams.forEach(t => this.teamById.set(t.team_id, t))
    data.leagues.forEach(l => this.leagueById.set(l.league_id, l))
    data.players.forEach(p => this.playerById.set(p.player_id, p))
    this.played = data.matches.filter(m => PLAYED.has(m.match_status))
  }

  tname(id: string) { return this.teamById.get(id)?.name ?? '—' }
  /** Το ίδιο «brand» ομάδας σε διαφορετικές σεζόν/πρωταθλήματα έχει διαφορετικό team_id. */
  brand(id: string) { return norm(this.tname(id)) }

  matchFact(m: Match): Fact {
    const l = this.leagueById.get(m.league_id)
    return {
      text: `${d(m.match_date)} · ${l?.name ?? ''} ${l?.season ?? ''}${m.stage && m.stage !== 'regular' ? ' · ' + m.stage : ` · ${m.round}η αγωνιστική`}: ${this.tname(m.team_a)} ${score(m)} ${this.tname(m.team_b)}`,
      source: { table: 'matches', id: m.match_id },
    }
  }

  /** Όλα τα παιχνίδια ανάμεσα σε δύο «brands» ομάδων, σε όλες τις σεζόν. */
  headToHead(a: string, b: string): Match[] {
    const A = this.brand(a), B = this.brand(b)
    return this.played.filter(m => {
      const x = this.brand(m.team_a), y = this.brand(m.team_b)
      return (x === A && y === B) || (x === B && y === A)
    })
  }

  form(teamId: string, n = 5): { m: Match; r: 'W' | 'D' | 'L' }[] {
    return this.played
      .filter(m => m.team_a === teamId || m.team_b === teamId)
      .slice(-n)
      .map(m => {
        const gf = m.team_a === teamId ? m.goals_team_a : m.goals_team_b
        const ga = m.team_a === teamId ? m.goals_team_b : m.goals_team_a
        return { m, r: gf > ga ? 'W' : gf < ga ? 'L' : 'D' }
      })
  }

  topScorers(teamId: string, n = 3) {
    return this.data.players.filter(p => p.team_id === teamId && p.goals > 0)
      .sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, n)
  }

  scorersIn(m: Match) {
    return this.data.events.filter(e => e.match_id === m.match_id && (e.event_type === 'GOAL' || e.event_type === 'PEN_SCORED') && e.period !== 'PEN')
  }

  /** Βασικό πακέτο γεγονότων για μία ομάδα. */
  teamFacts(teamId: string): Fact[] {
    const out: Fact[] = []
    const st = this.data.standings.find(s => s.team_id === teamId)
    if (st && st.played) out.push({
      text: `${st.team_name}: ${st.position}η θέση, ${st.points} βαθμοί σε ${st.played} αγώνες (${st.wins}Ν-${st.draws}Ι-${st.losses}Η, γκολ ${st.goals_for}-${st.goals_against})`,
      source: { table: 'standings', id: teamId },
    })
    const f = this.form(teamId)
    if (f.length) out.push({ text: `Φόρμα ${this.tname(teamId)} (τελευταίοι ${f.length}): ${f.map(x => x.r === 'W' ? 'Ν' : x.r === 'D' ? 'Ι' : 'Η').join(' ')}`, source: { table: 'standings', id: teamId } })
    for (const p of this.topScorers(teamId)) out.push({
      text: `${p.full_name}${p.number ? ` (#${p.number})` : ''} — ${p.goals} γκολ, ${p.assists} ασίστ, ${p.mvp_awards} MVP σε ${p.appearances} συμμετοχές`,
      source: { table: 'player_stats', id: p.player_id },
    })
    return out
  }

  upcoming(a: string, b: string): Match | undefined {
    const now = Date.now()
    return this.data.matches.find(m => m.match_status === 'Scheduled'
      && ((m.team_a === a && m.team_b === b) || (m.team_a === b && m.team_b === a))
      && (!m.match_date || new Date(m.match_date).getTime() >= now))
  }

  /* ═══ Εύρεση ιστοριών ═══ */
  storylines(leagueId?: string): Storyline[] {
    const out: Storyline[] = []
    const leagues = this.data.leagues.filter(l => !leagueId || l.league_id === leagueId)

    for (const L of leagues) {
      const table = this.data.standings.filter(s => s.league_id === L.league_id && s.played > 0).sort((a, b) => a.position - b.position)
      const lteams = this.data.teams.filter(t => t.league_id === L.league_id)
      if (!lteams.length) continue
      const base = { league_id: L.league_id, league_name: L.name }

      // 1) THE BEGINNING — παρουσίαση του πρωταθλήματος
      if (table.length >= 2) {
        const top = table.slice(0, 4)
        const stars = this.data.players.filter(p => p.league_id === L.league_id && p.goals > 0).sort((a, b) => b.goals - a.goals).slice(0, 3)
        out.push({
          ...base, key: `beginning:${L.league_id}`, theme: 'the_beginning', score: 40 + table.length,
          title: `${L.name}: ο κόσμος του SALONICUP`,
          summary: `Γνωριμία με το ${L.name}: η κορυφή (${top.map(t => t.team_name).join(', ')}) και οι πρώτοι σκόρερ.`,
          team_ids: top.map(t => t.team_id), player_ids: stars.map(s => s.player_id), match_ids: [],
          facts: [...top.flatMap(t => this.teamFacts(t.team_id).slice(0, 1)),
            ...stars.map(p => ({ text: `${p.full_name} (${p.team_name}) — ${p.goals} γκολ στο ${L.name}`, source: { table: 'player_stats' as const, id: p.player_id } }))],
        })
      }

      // 2) DERBY / RIVALS — ζευγάρια με ιστορικό (σε όλες τις σεζόν) ή επερχόμενο ματς κορυφής
      for (let i = 0; i < lteams.length; i++) for (let j = i + 1; j < lteams.length; j++) {
        const a = lteams[i], b = lteams[j]
        const h2h = this.headToHead(a.team_id, b.team_id)
        const next = this.upcoming(a.team_id, b.team_id)
        const pa = table.find(t => t.team_id === a.team_id)?.position ?? 99
        const pb = table.find(t => t.team_id === b.team_id)?.position ?? 99
        const close = h2h.filter(m => Math.abs(m.goals_team_a - m.goals_team_b) <= 1).length
        const topClash = pa <= 4 && pb <= 4
        let s = h2h.length * 6 + close * 4 + (next ? 25 : 0) + (topClash ? 20 : 0) - (pa + pb)
        if (h2h.length < 2 && !(next && topClash)) continue
        const aw = h2h.filter(m => (this.brand(m.team_a) === this.brand(a.team_id) ? m.goals_team_a > m.goals_team_b : m.goals_team_b > m.goals_team_a)).length
        const bw = h2h.filter(m => (this.brand(m.team_a) === this.brand(b.team_id) ? m.goals_team_a > m.goals_team_b : m.goals_team_b > m.goals_team_a)).length
        const facts: Fact[] = []
        if (h2h.length) facts.push({ text: `Ιστορικό ${a.name} – ${b.name}: ${h2h.length} αγώνες, ${aw} νίκες ${a.name}, ${bw} νίκες ${b.name}, ${h2h.length - aw - bw} ισοπαλίες`, source: { table: 'matches', id: h2h[h2h.length - 1].match_id } })
        facts.push(...h2h.slice(-5).map(m => this.matchFact(m)))
        if (next) facts.push({ text: `Επόμενη αναμέτρηση: ${d(next.match_date)} (${next.round}η αγωνιστική)`, source: { table: 'matches', id: next.match_id } })
        facts.push(...this.teamFacts(a.team_id), ...this.teamFacts(b.team_id))
        const players = [...this.topScorers(a.team_id, 2), ...this.topScorers(b.team_id, 2)].map(p => p.player_id)
        out.push({
          ...base, key: `derby:${a.team_id}:${b.team_id}`, theme: next ? 'derby' : 'rivals', score: s,
          title: next ? `Το ντέρμπι: ${a.name} vs ${b.name}` : `Αντίπαλοι: ${a.name} vs ${b.name}`,
          summary: next
            ? `${a.name} (${pa < 99 ? pa + 'η' : '—'}) και ${b.name} (${pb < 99 ? pb + 'η' : '—'}) ετοιμάζονται να συγκρουστούν${h2h.length ? `, με ${h2h.length} προηγούμενες μάχες` : ''}.`
            : `${h2h.length} αναμετρήσεις, ${close} κρίθηκαν με διαφορά ενός γκολ ή λιγότερο.`,
          team_ids: [a.team_id, b.team_id], player_ids: players,
          match_ids: [...h2h.slice(-5).map(m => m.match_id), ...(next ? [next.match_id] : [])],
          facts,
        })
      }

      // 3) TITLE RACE — 1ος και 2ος κοντά
      if (table.length >= 2 && table[0].points - table[1].points <= 3) {
        const [x, y] = table
        out.push({
          ...base, key: `title:${L.league_id}`, theme: 'title_race', score: 55 - (x.points - y.points) * 5,
          title: `Μάχη για την κορυφή του ${L.name}`,
          summary: `${x.team_name} (${x.points}β) και ${y.team_name} (${y.points}β) χωρίζονται από ${x.points - y.points} βαθμ${x.points - y.points === 1 ? 'ό' : 'ούς'}.`,
          team_ids: [x.team_id, y.team_id], player_ids: [...this.topScorers(x.team_id, 2), ...this.topScorers(y.team_id, 2)].map(p => p.player_id), match_ids: [],
          facts: [...this.teamFacts(x.team_id), ...this.teamFacts(y.team_id)],
        })
      }

      // 4) CHALLENGER — παίκτης σε φόρμα (γκολ στα τελευταία 3 ματς της ομάδας του)
      const lplayers = this.data.players.filter(p => p.league_id === L.league_id && p.goals >= 3)
      for (const p of lplayers) {
        const recent = this.form(p.team_id, 3).map(x => x.m)
        const rg = this.data.events.filter(e => e.player_id === p.player_id && e.event_type === 'GOAL' && recent.some(m => m.match_id === e.match_id))
        const scoredIn = new Set(rg.map(e => e.match_id))
        if (scoredIn.size < 2) continue
        const pos = table.find(t => t.team_id === p.team_id)?.position ?? 99
        out.push({
          ...base, key: `challenger:${p.player_id}`, theme: 'challenger', score: rg.length * 8 + p.goals + (pos > 3 ? 10 : 0),
          title: `Ο διεκδικητής: ${p.full_name}`,
          summary: `${rg.length} γκολ στα τελευταία ${recent.length} παιχνίδια της ${p.team_name}· ${p.goals} συνολικά.`,
          team_ids: [p.team_id], player_ids: [p.player_id], match_ids: recent.map(m => m.match_id),
          facts: [
            { text: `${p.full_name} (${p.team_name}) — ${p.goals} γκολ, ${p.assists} ασίστ, ${p.mvp_awards} MVP σε ${p.appearances} συμμετοχές`, source: { table: 'player_stats', id: p.player_id } },
            ...recent.filter(m => scoredIn.has(m.match_id)).map(m => {
              const n = rg.filter(e => e.match_id === m.match_id).length
              return { ...this.matchFact(m), text: this.matchFact(m).text + ` — ${n} γκολ ο ${p.full_name}` }
            }),
            ...this.teamFacts(p.team_id).slice(0, 2),
          ],
        })
      }

      // 5) THE FALL — ομάδα από την πρώτη τετράδα που έχασε το τελευταίο της ματς
      for (const t of table.slice(0, 4)) {
        const f = this.form(t.team_id, 3)
        const last = f[f.length - 1]
        if (!last || last.r !== 'L') continue
        const losses = f.filter(x => x.r === 'L').length
        out.push({
          ...base, key: `fall:${t.team_id}`, theme: 'fall', score: 30 + losses * 10 + (5 - t.position) * 3,
          title: `Η πτώση: ${t.team_name}`,
          summary: `Η ${t.team_name} (${t.position}η) έχασε${losses > 1 ? ` ${losses} από τα τελευταία ${f.length}` : ' το τελευταίο της παιχνίδι'} και πρέπει να απαντήσει.`,
          team_ids: [t.team_id], player_ids: this.topScorers(t.team_id, 3).map(p => p.player_id), match_ids: f.map(x => x.m.match_id),
          facts: [...f.map(x => this.matchFact(x.m)), ...this.teamFacts(t.team_id)],
        })
      }
    }
    // Ποικιλία: ανά πρωτάθλημα κρατάμε τις καλύτερες ιστορίες κάθε θέματος
    const CAP: Record<Storyline['theme'], number> = { the_beginning: 1, title_race: 1, derby: 3, rivals: 2, challenger: 2, fall: 2 }
    const kept: Storyline[] = []
    const count = new Map<string, number>()
    for (const s of out.sort((a, b) => b.score - a.score)) {
      const k = s.league_id + s.theme
      const n = count.get(k) ?? 0
      if (n >= CAP[s.theme]) continue
      count.set(k, n + 1); kept.push(s)
    }
    // Εναλλαγή θεμάτων στη λίστα ώστε να μη βγαίνουν 10 ίδιες στη σειρά
    const byTheme = new Map<string, Storyline[]>()
    kept.forEach(s => byTheme.set(s.theme, [...(byTheme.get(s.theme) ?? []), s]))
    const mixed: Storyline[] = []
    while (mixed.length < kept.length) for (const arr of Array.from(byTheme.values())) { const x = arr.shift(); if (x) mixed.push(x) }
    return mixed
  }

  /** Λεπτομέρειες αγώνων (σκόρερ/MVP) για τα ματς μιας ιστορίας — για το σενάριο. */
  matchDetails(matchIds: string[]): Fact[] {
    const out: Fact[] = []
    for (const id of matchIds) {
      const m = this.data.matches.find(x => x.match_id === id)
      if (!m || !PLAYED.has(m.match_status)) continue
      const goals = this.scorersIn(m)
        .sort((a, b) => (a.period > b.period ? 1 : a.period < b.period ? -1 : (a.minute ?? 0) - (b.minute ?? 0)))
        .map(e => `${this.playerById.get(e.player_id)?.full_name ?? '—'} ${e.period === 'H2' ? '2ο ημ.' : e.period === 'H1' ? '1ο ημ.' : e.period} ${e.minute ?? ''}'`)
      if (goals.length) out.push({ text: `Σκόρερ ${this.tname(m.team_a)} ${score(m)} ${this.tname(m.team_b)}: ${goals.join(', ')}`, source: { table: 'matches', id: m.match_id } })
      if (m.mvp_player_id) out.push({ text: `MVP ${this.tname(m.team_a)}–${this.tname(m.team_b)}: ${this.playerById.get(m.mvp_player_id)?.full_name ?? '—'}`, source: { table: 'matches', id: m.match_id } })
    }
    return out
  }
}
