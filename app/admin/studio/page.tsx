'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { api, Badge, Card, EP_STATUS, StudioTabs, THEMES, fmtMs } from './shared'

export default function StudioHome() {
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState('')
  useEffect(() => { api('/api/studio/episodes').then(setData).catch(e => setErr(e.message)) }, [])
  const a = data?.analytics
  return (
    <div className="p-4 max-w-2xl mx-auto">
      <StudioTabs />
      {err && <Card className="text-danger text-sm mb-3">{err}{/relation|does not exist/.test(err) && ' — τρέξε πρώτα το supabase/studio.sql'}</Card>}
      {a && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            ['Επεισόδια', `${a.episodes_final}/${a.episodes_total}`],
            ['Credits σύνολο', a.credits_total.toLocaleString('el-GR')],
            ['Credits/επεισόδιο', a.credits_per_episode?.toLocaleString('el-GR') ?? '—'],
            ['Credits/σκηνή', a.credits_per_scene ?? '—'],
            ['Credits χαρακτήρων', a.credits_characters.toLocaleString('el-GR')],
            ['Χρόνος παραγωγής', a.production_ms ? fmtMs(a.production_ms) : '—'],
          ].map(([l, v]) => (
            <Card key={l as string} className="!p-3">
              <div className="text-lg font-black text-lit leading-none tnum">{v}</div>
              <div className="text-[9px] text-dim font-bold mt-1.5 uppercase tracking-[0.06em]">{l}</div>
            </Card>
          ))}
        </div>
      )}
      {!data && !err && <p className="text-dim text-sm">Φόρτωση…</p>}
      {data && !data.episodes.length && (
        <Card className="text-center py-8">
          <p className="text-chalk font-extrabold mb-1">Δεν υπάρχουν επεισόδια ακόμα</p>
          <p className="text-dim text-sm mb-4">Διάλεξε ένα ντέρμπι ή πρωτάθλημα και πάτα GENERATE.</p>
          <Link href="/admin/studio/new" className="inline-block px-4 py-3 rounded-xl bg-gradient-to-b from-lit to-brand text-white font-black">GENERATE NEW EPISODE</Link>
        </Card>
      )}
      <div className="flex flex-col gap-2">
        {data?.episodes.map((e: any) => (
          <Link key={e.episode_id} href={`/admin/studio/${e.episode_id}`}>
            <Card className="active:bg-[#1C1C22]">
              <div className="flex items-start justify-between gap-2 mb-1">
                <div className="min-w-0">
                  <p className="text-[10px] text-lit font-black tracking-[0.15em]">EPISODE {e.number} · {THEMES[e.theme] ?? e.theme}</p>
                  <p className="text-chalk font-extrabold truncate">{e.title}</p>
                </div>
                <Badge s={e.status} map={EP_STATUS} />
              </div>
              {e.logline && <p className="text-silver text-[12px] line-clamp-2 mb-2">{e.logline}</p>}
              <div className="h-1.5 bg-chalk/[0.06] rounded-full overflow-hidden mb-1.5">
                <div className="h-full bg-gradient-to-r from-brand to-lit" style={{ width: `${e.scenes ? (e.scenes_approved / e.scenes) * 100 : 0}%` }} />
              </div>
              <p className="text-[10px] text-dim font-bold">{e.scenes_approved}/{e.scenes} πλάνα · {e.duration_s}″ · {e.credits.toLocaleString('el-GR')} credits</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
