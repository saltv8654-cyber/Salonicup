import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { Crest, LiveDot, BottomNav, Empty, Watermark, FieldBadge } from './ui'
import NotificationsBell from './notifications-bell'
import LiveTicker from './live-ticker'
import LiveClock from './live-clock'
import ScrollActive from './scroll-active'
import { athensDateKey, fmtDay, fmtTime } from '@/lib/time'
import { ytWatch } from '@/lib/youtube'

const STAGE_LBL: Record<string, string> = { QF: 'Προημιτελικά', SF: 'Ημιτελικά', Final: 'Τελικός' }

/** Αριθμός σκέλους (1ο/2ο) για διπλά playoff (QF/SF), ανά ζευγάρι+φάση+πρωτάθλημα. */
function buildLegMap(matches: any[]) {
  const groups = new Map<string, any[]>()
  for (const m of matches) {
    if (!m.stage || m.stage === 'Final') continue
    const pair = [m.team_a, m.team_b].slice().sort().join('-')
    const k = `${m.league_id}:${m.stage}:${pair}`
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(m)
  }
  const out = new Map<string, number>()
  for (const arr of groups.values()) {
    // Τα QF/SF είναι πάντα διπλά — ο πρώτος (κατά ημ/νία) είναι Α΄, ακόμη κι αν
    // ο Β΄ δεν έχει καταχωρηθεί ακόμη.
    arr.sort((a, b) => (a.match_date ?? '').localeCompare(b.match_date ?? ''))
    arr.forEach((m, i) => out.set(m.match_id, i + 1))
  }
  return out
}

export const revalidate = 15

export default async function Home({
  searchParams,
}: { searchParams: { date?: string } }) {
  const supabase = createClient()

  const { data: rows } = await supabase
    .from('matches')
    .select(`
      *,
      team_a_data:team_a(name, logo_url),
      team_b_data:team_b(name, logo_url),
      league:league_id(name, logo_url, sort_order)
    `)
    .order('match_date', { ascending: true })

  const matches = rows ?? []
  const legNoById = buildLegMap(matches)

  // Ομαδοποίηση ανά ημέρα (ζώνη Ελλάδας)
  const byDay = new Map<string, any[]>()
  const undated: any[] = []
  for (const m of matches) {
    if (!m.match_date) { undated.push(m); continue }
    const k = athensDateKey(m.match_date)
    if (!byDay.has(k)) byDay.set(k, [])
    byDay.get(k)!.push(m)
  }

  const now = new Date()
  const todayKey = athensDateKey(now.toISOString())
  // Το «Σήμερα» εμφανίζεται πάντα στη ροδέλα, ακόμη κι αν δεν έχει αγώνες
  if (!byDay.has(todayKey)) byDay.set(todayKey, [])
  const yestKey  = athensDateKey(new Date(now.getTime() - 86400000).toISOString())
  const tomKey   = athensDateKey(new Date(now.getTime() + 86400000).toISOString())

  const days = [...byDay.keys()].sort()
  const selected = searchParams.date && (byDay.has(searchParams.date) || searchParams.date === 'none')
    ? searchParams.date
    : byDay.has(todayKey) ? todayKey
    : days.find(d => d >= todayKey) ?? days[days.length - 1] ?? (undated.length ? 'none' : todayKey)

  const dayLabel = (key: string, sampleIso: string) =>
    key === todayKey ? 'Σήμερα'
    : key === yestKey ? 'Χθες'
    : key === tomKey ? 'Αύριο'
    : fmtDay(sampleIso)

  const tabs: { key: string; label: string }[] = days.map(k => ({
    key: k, label: dayLabel(k, byDay.get(k)![0]?.match_date ?? now.toISOString()),
  }))
  if (undated.length) tabs.push({ key: 'none', label: 'Χωρίς ημ/νία' })

  const dayMatches = selected === 'none' ? undated : (byDay.get(selected) ?? [])

  // Ομαδοποίηση ανά διοργάνωση
  const leagues = new Map<string, { id: string; name: string; logo: string | null; order: number; list: any[] }>()
  for (const m of dayMatches) {
    const key = m.league_id
    if (!leagues.has(key)) leagues.set(key, {
      id: key, name: m.league?.name ?? '—', logo: m.league?.logo_url ?? null,
      order: m.league?.sort_order ?? 0, list: [],
    })
    leagues.get(key)!.list.push(m)
  }
  const leagueGroups = [...leagues.values()].sort((a, b) => a.order - b.order)

  return (
    <div className="min-h-screen bg-pitch pb-20">
      <header className="relative px-4 pt-6 pb-3 overflow-hidden">
        <div className="absolute -right-6 -top-4 w-32 h-36">
          <Watermark opacity={0.05} />
        </div>
        <div className="relative">
          {/* Τίτλος — αληθινό κέντρο */}
          <div className="text-center px-10">
            <div className="flex items-center justify-center gap-2 leading-none">
              <span className="text-lit/50 text-[15px]">✦</span>
              <span className="text-[30px] font-black tracking-tight"
                style={{
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  fontStyle: 'italic',
                  backgroundImage: 'linear-gradient(180deg,#FFF6CF 0%,#FFDD86 26%,#F6B24A 58%,#D98A2B 100%)',
                  WebkitBackgroundClip: 'text', backgroundClip: 'text',
                  WebkitTextFillColor: 'transparent', color: 'transparent',
                  filter: 'drop-shadow(0 1px 0 rgba(120,60,0,0.35)) drop-shadow(0 3px 14px rgba(255,180,60,0.5))',
                }}>
                SalonicApp
              </span>
              <span className="text-lit/50 text-[15px]">✦</span>
            </div>
            <div className="mt-1 flex items-center justify-center gap-2">
              <span className="h-px w-6 bg-gradient-to-r from-transparent to-lit/45" />
              <span className="text-[13px] font-black tracking-[0.34em] uppercase"
                style={{
                  fontStyle: 'italic',
                  backgroundImage: 'linear-gradient(180deg,#FFFFFF 0%,#E8ECF6 55%,#B9C2D6 100%)',
                  WebkitBackgroundClip: 'text', backgroundClip: 'text',
                  WebkitTextFillColor: 'transparent', color: 'transparent',
                  filter: 'drop-shadow(0 0 10px rgba(255,255,255,0.35))',
                }}>
                Livescore
              </span>
              <span className="h-px w-6 bg-gradient-to-l from-transparent to-lit/45" />
            </div>
          </div>

          {/* Αναζήτηση — αριστερά (απόλυτη) */}
          <Link href="/search" aria-label="Αναζήτηση"
            className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-[32px] h-[32px]
              rounded-full grid place-items-center text-[13px] bg-turf border border-chalk/[0.08] text-silver">
            🔎
          </Link>

          {/* Ρυθμίσεις + ειδοποιήσεις — δεξιά (απόλυτα) */}
          <div className="absolute right-0 top-1/2 -translate-y-1/2 z-10 flex items-center gap-1.5">
            <Link href="/settings/notifications" aria-label="Ρυθμίσεις ειδοποιήσεων"
              className="w-[32px] h-[32px] rounded-full grid place-items-center
                text-[13px] bg-turf border border-chalk/[0.08] text-silver">
              ⚙️
            </Link>
            <NotificationsBell />
          </div>
        </div>
      </header>

      <LiveTicker />

      {/* Ροδέλα ημερών — κεντράρει στο «Σήμερα» */}
      {tabs.length > 0 && (
        <ScrollActive className="flex gap-1 px-3.5 pb-3 overflow-x-auto border-b border-chalk/[0.06]">
          {tabs.map(t => {
            const on = t.key === selected
            return (
              <Link key={t.key} href={`/?date=${t.key}`} data-on={on ? '1' : undefined}
                className={`shrink-0 px-3.5 py-2 text-[12.5px] font-bold whitespace-nowrap
                  border-b-2 -mb-[1px] transition-colors
                  ${on ? 'text-lit border-lit' : 'text-dim border-transparent'}`}>
                {t.label}
              </Link>
            )
          })}
        </ScrollActive>
      )}

      <div className="px-3.5 pt-4">
        {/* SALONICUP ARCADE — το παιχνίδι (στατική σελίδα στο /arcade) */}
        <a href="/arcade"
          className="mb-4 flex items-center gap-3 px-3.5 py-3 rounded-xl bg-turf border border-lit/30 active:opacity-70">
          <span className="text-xl" aria-hidden="true">🎮</span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-black tracking-[0.12em] text-chalk">SALONICUP ARCADE</span>
            <span className="block text-[11px] text-dim">Παίξε με τις ομάδες του πρωταθλήματος</span>
          </span>
          <span className="text-lit text-[12px] font-extrabold">ΠΑΙΞΕ ›</span>
        </a>
        {!leagueGroups.length ? (
          <Empty>Δεν υπάρχουν αγώνες.</Empty>
        ) : (
          <div className="flex flex-col gap-4">
            {leagueGroups.map((g, gi) => (
              <div key={gi}>
                {/* Κεφαλίδα διοργάνωσης — clickable (→ βαθμολογία) */}
                <Link href={`/standings?league=${g.id}`}
                  className="flex items-center gap-2.5 px-1 mb-2 active:opacity-70">
                  {g.logo
                    ? <img src={g.logo} alt="" className="w-5 h-5 object-contain" />
                    : <span className="text-base">🏆</span>}
                  <span className="text-[13px] font-extrabold text-chalk">{g.name}</span>
                  <span className="text-dim text-[11px]">›</span>
                </Link>
                <div className="bg-turf rounded-xl border border-chalk/[0.05] overflow-hidden">
                  {g.list.map((m, i) => (
                    <MatchRow key={m.match_id} m={m} first={i === 0} leg={legNoById.get(m.match_id)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  )
}

function MatchRow({ m, first, leg }: { m: any; first: boolean; leg?: number }) {
  const live = m.match_status === 'Live'
  const done = ['Played', 'Forfeit'].includes(m.match_status)
  const watch = ytWatch(m.stream_url)
  const isPlayoff = !!m.stage && !!STAGE_LBL[m.stage]
  const legLbl = leg ? (leg === 1 ? 'Α΄ αγώνας' : leg === 2 ? 'Β΄ αγώνας' : `${leg}ο σκέλος`) : ''

  return (
    <div className={first ? '' : 'border-t border-chalk/[0.05]'}>
    <Link href={`/match/${m.match_id}`}
      className={`block px-3 pt-3 ${watch ? 'pb-2' : 'pb-3'} active:bg-[#1C1C22]`}>
      {isPlayoff && (
        <div className="flex items-center justify-center gap-1.5 mb-2">
          <span className="text-[8px] font-black uppercase tracking-wide px-1.5 py-0.5 rounded-full"
            style={{ color: '#E8B923', background: 'rgba(232,185,35,0.14)' }}>🏆 PLAYOFF</span>
          <span className="text-[9px] font-bold text-dim">
            {STAGE_LBL[m.stage]}{legLbl ? ` · ${legLbl}` : ''}
          </span>
        </div>
      )}
      <div className="grid items-center gap-2 [grid-template-columns:1fr_54px_1fr]">
        {/* Γηπεδούχος */}
        <div className="flex items-center justify-end gap-2 min-w-0">
          <span className="text-[13px] font-semibold text-chalk truncate text-right">
            {m.team_a_data?.name ?? m.placeholder_a ?? 'Εκκρεμεί'}
          </span>
          <Crest url={m.team_a_data?.logo_url} name={m.team_a_data?.name ?? m.placeholder_a ?? '?'} size={22} />
        </div>

        {/* Κέντρο: σκορ ή ώρα */}
        <div className="flex flex-col items-center justify-center">
          {live || done ? (
            <span className="text-[15px] font-extrabold text-chalk tnum leading-none">
              {m.goals_team_a} - {m.goals_team_b}
            </span>
          ) : (
            <span className="text-[13px] font-extrabold text-silver tnum leading-none">
              {m.match_date ? fmtTime(m.match_date) : 'VS'}
            </span>
          )}
          {live
            ? <span className="mt-1 flex items-center gap-1">
                <LiveDot />
                <LiveClock period={m.clock_period} startedAt={m.clock_started_at} withHalf
                  className="text-[9px] font-extrabold text-live tnum leading-none" />
              </span>
            : done
            ? <span className="text-[8px] font-extrabold text-dim tracking-[0.1em] mt-1">ΤΕΛ</span>
            : null}
        </div>

        {/* Φιλοξενούμενος */}
        <div className="flex items-center justify-start gap-2 min-w-0">
          <Crest url={m.team_b_data?.logo_url} name={m.team_b_data?.name ?? m.placeholder_b ?? '?'} size={22} />
          <span className="text-[13px] font-semibold text-chalk truncate">
            {m.team_b_data?.name ?? m.placeholder_b ?? 'Εκκρεμεί'}
          </span>
        </div>
      </div>

      {/* Γήπεδο — χρωματιστό ανά γήπεδο */}
      {m.field && (
        <div className="flex justify-center mt-1.5">
          <FieldBadge field={m.field} />
        </div>
      )}
    </Link>

    {/* Ροή YouTube — ανοίγει απευθείας από τη λίστα */}
    {watch && (
      <a href={watch} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-1.5 pb-2.5 -mt-0.5
          text-[11px] font-extrabold text-live active:opacity-70">
        <span className={live ? 'animate-pulse' : ''}>📺</span>
        {live ? 'Δες το ζωντανά' : 'Παρακολούθηση ροής'}
      </a>
    )}
    </div>
  )
}
