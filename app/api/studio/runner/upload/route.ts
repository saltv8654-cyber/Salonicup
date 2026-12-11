import { NextResponse } from 'next/server'
import { requireRunner, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

/** Signed upload URL για μεγάλα αρχεία (τελικό επεισόδιο/teaser) — παρακάμπτει το όριο σώματος του Vercel. */
export async function POST(req: Request) {
  try {
    const { db } = requireRunner(req)
    const { path } = await req.json()
    if (typeof path !== 'string' || !/^episodes\/[\w-]+\/[\w.-]+\.(mp4|jpg|png|webp)$/.test(path)) {
      return NextResponse.json({ error: 'Μη έγκυρο path' }, { status: 400 })
    }
    const { data, error } = await db.storage.from('studio').createSignedUploadUrl(path, { upsert: true })
    if (error) throw new Error(error.message)
    return NextResponse.json(data)
  } catch (e) { return fail(e) }
}
