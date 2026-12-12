import { NextResponse } from 'next/server'
import { requireRunner, fail } from '@/lib/studio/server'

export const dynamic = 'force-dynamic'

/** Signed upload URL για μεγάλα αρχεία (τελικό επεισόδιο/teaser) — παρακάμπτει το όριο σώματος του Vercel. */
export async function POST(req: Request) {
  try {
    const { db } = requireRunner(req)
    const { path, read } = await req.json()
    // episodes/<id>/<file> (μοντάζ) ή characters/<id>/<file> (φωτογραφίες αναφοράς χαρακτήρων)
    if (typeof path !== 'string' || !/^(episodes|characters)\/[\w-]+\/[\w.-]+\.(mp4|jpg|jpeg|png|webp)$/.test(path)) {
      return NextResponse.json({ error: 'Μη έγκυρο path' }, { status: 400 })
    }
    if (read) {
      // Προσωρινό URL ανάγνωσης (π.χ. για να το δει το OpenArt ως reference)
      const { data, error } = await db.storage.from('studio').createSignedUrl(path, 60 * 60 * 24)
      if (error) throw new Error(error.message)
      return NextResponse.json(data)
    }
    const { data, error } = await db.storage.from('studio').createSignedUploadUrl(path, { upsert: true })
    if (error) throw new Error(error.message)
    return NextResponse.json(data)
  } catch (e) { return fail(e) }
}
