'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export async function api<T = any>(url: string, init?: RequestInit & { json?: any }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error ?? `Σφάλμα ${res.status}`)
  return data
}

export const EP_STATUS: Record<string, { l: string; c: string }> = {
  draft:               { l: 'Πρόχειρο',            c: '#63636E' },
  script_ready:        { l: 'Σενάριο έτοιμο',      c: '#F2C230' },
  storyboard_approved: { l: 'Σε αναμονή παραγωγής', c: '#FF7A2F' },
  producing:           { l: 'Σε παραγωγή',          c: '#FF7A2F' },
  assembling:          { l: 'Μοντάζ',               c: '#5B9BFF' },
  review:              { l: 'Τελικός έλεγχος',      c: '#F2C230' },
  final:               { l: 'Ολοκληρώθηκε',         c: '#2FA84F' },
  archived:            { l: 'Αρχειοθετήθηκε',       c: '#63636E' },
}

export const SC_STATUS: Record<string, { l: string; c: string }> = {
  pending:           { l: 'Αναμονή keyframe',  c: '#63636E' },
  keyframe_ready:    { l: 'Keyframe για έγκριση', c: '#F2C230' },
  keyframe_approved: { l: 'Αναμονή clip',      c: '#FF7A2F' },
  clip_ready:        { l: 'Clip για έγκριση',  c: '#F2C230' },
  approved:          { l: 'Εγκρίθηκε',         c: '#2FA84F' },
}

export const THEMES: Record<string, string> = {
  the_beginning: 'The Beginning', rivals: 'The Rivals', challenger: 'The Challenger',
  derby: 'The Derby', fall: 'The Fall', title_race: 'Title Race',
}

export function Badge({ s, map }: { s: string; map: Record<string, { l: string; c: string }> }) {
  const x = map[s] ?? { l: s, c: '#63636E' }
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-1 rounded-md whitespace-nowrap"
      style={{ color: x.c, background: x.c + '1A' }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: x.c }} />{x.l}
    </span>
  )
}

export function StudioTabs() {
  const path = usePathname()
  const tabs = [
    { href: '/admin/studio', l: 'Επεισόδια' },
    { href: '/admin/studio/new', l: '＋ Νέο επεισόδιο' },
    { href: '/admin/studio/characters', l: 'Χαρακτήρες' },
  ]
  return (
    <div className="mb-4">
      <p className="text-[9px] tracking-[0.25em] uppercase text-lit font-extrabold">Salonicup</p>
      <h1 className="text-xl font-black text-chalk mb-3">Anime Studio</h1>
      <div className="flex gap-1.5 overflow-x-auto">
        {tabs.map(t => {
          const on = t.href === '/admin/studio' ? path === t.href || /^\/admin\/studio\/[0-9a-f-]{36}$/.test(path) : path.startsWith(t.href)
          return (
            <Link key={t.href} href={t.href}
              className={`px-3 py-2 rounded-lg text-[12px] font-extrabold whitespace-nowrap border
                ${on ? 'bg-brand text-chalk border-brand' : 'bg-turf text-silver border-chalk/[0.06]'}`}>{t.l}</Link>
          )
        })}
      </div>
    </div>
  )
}

export function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-turf rounded-xl border border-chalk/[0.06] p-3.5 ${className}`}>{children}</div>
}

export function Btn({ children, onClick, disabled, kind = 'primary', className = '' }: {
  children: React.ReactNode; onClick?: () => void; disabled?: boolean; kind?: 'primary' | 'ghost' | 'danger' | 'ok'; className?: string
}) {
  const k = {
    primary: 'bg-gradient-to-b from-lit to-brand text-white shadow-[0_4px_16px_rgba(224,91,31,0.3)]',
    ghost: 'bg-chalk/[0.06] text-silver',
    danger: 'bg-danger/15 text-danger',
    ok: 'bg-[#2FA84F]/15 text-[#2FA84F]',
  }[kind]
  return <button onClick={onClick} disabled={disabled}
    className={`px-3.5 py-2.5 rounded-xl text-[13px] font-extrabold disabled:opacity-40 ${k} ${className}`}>{children}</button>
}

export const fmtMs = (ms: number) => ms < 60000 ? `${Math.round(ms / 1000)}″` : `${Math.round(ms / 60000)}′`
