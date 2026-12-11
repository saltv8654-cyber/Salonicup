/**
 * ART DIRECTOR — «βίβλος» εικαστικής ταυτότητας της σειράς.
 * Τα prompts χτίζονται ΝΤΕΤΕΡΜΙΝΙΣΤΙΚΑ από εδώ (όχι ελεύθερα από LLM),
 * ώστε κάθε πλάνο κάθε επεισοδίου να μοιράζεται το ίδιο στυλ, φως και φανέλες.
 */

export const SERIES = {
  name: 'SALONICUP',
  aspect: '9:16' as const,
  width: 1080,
  height: 1920,
}

/** Πρωτότυπη ταυτότητα: σκοτεινό ερασιτεχνικό γήπεδο πόλης, πορτοκαλί καπνογόνα, ψυχρό φως προβολέων. */
export const STYLE = [
  'premium cinematic sports anime, modern TV anime production quality',
  'clean confident linework, detailed cel shading with soft painterly light falloff',
  'realistic adult proportions and anatomy, expressive but grounded faces',
  'night football under harsh white floodlights, warm burnt-orange flare smoke and embers as accent light',
  'deep blacks, orange (#E05B1F / #FF7A2F) and cold steel-blue colour grade',
  'shallow depth of field, anamorphic lens feel, subtle film grain',
].join(', ')

/** Το σκηνικό της σειράς: τα πραγματικά ερασιτεχνικά γήπεδα 8x8, «ανεβασμένα» κινηματογραφικά. */
export const WORLD = 'an 8-a-side artificial-turf football pitch in Thessaloniki at night, tall chain-link fences, floodlight masts, small packed stands and fans pressed against the fence, city lights and apartment blocks beyond'

export const AVOID = 'no real-world club crests, no sponsor brands, no readable text or logos on clothing except shirt numbers, no watermark, no extra fingers, no face morphing, no duplicate characters'

export interface CharLike {
  display_name: string
  likeness_consent: boolean
  reference_photos?: unknown[] | null
  appearance: Record<string, string | undefined>
  number?: number | null
}
export interface KitLike { name: string; kit_primary: string | null; kit_secondary: string | null; kit_pattern: string | null }

const COLOR_NAMES: [string, string][] = [
  ['#ffffff', 'white'], ['#000000', 'black'], ['#111318', 'near-black'], ['#5c5c5c', 'graphite grey'],
]
function colorWord(hex: string | null) {
  if (!hex) return null
  const h = hex.toLowerCase()
  const named = COLOR_NAMES.find(([k]) => k === h)?.[1]
  return named ? `${named} (${h})` : h
}

/** Περιγραφή φανέλας από τα πραγματικά χρώματα της ομάδας (kit_primary/secondary/pattern). */
export function kitText(team?: KitLike | null, number?: number | null) {
  if (!team) return 'plain dark football kit'
  const p = colorWord(team.kit_primary) ?? 'dark'
  const s = colorWord(team.kit_secondary)
  const pattern = team.kit_pattern === 'stripes' ? `vertical ${p} and ${s ?? 'dark'} stripes`
    : team.kit_pattern === 'halves' ? `split halves ${p} and ${s ?? 'dark'}`
    : `solid ${p} shirt${s ? ` with ${s} collar, cuffs and shorts` : ''}`
  return `football kit: ${pattern}${number ? `, large shirt number ${number} on the back` : ''}, no crest, no sponsor`
}

/** Περιγραφή χαρακτήρα. Χωρίς συναίνεση → σκόπιμα ΠΡΩΤΟΤΥΠΟ πρόσωπο. */
export function charText(c: CharLike) {
  // Χωρίς συναίνεση Ή χωρίς φωτογραφίες → πρωτότυπος χαρακτήρας (δεν παρουσιάζουμε επινοημένα χαρακτηριστικά ως πραγματικά)
  if (!c.likeness_consent || (Array.isArray(c.reference_photos) && !c.reference_photos.length)) {
    return `an original fictional player (not based on any real person) named ${c.display_name}`
  }
  const a = c.appearance ?? {}
  const bits = [a.age && `${a.age}`, a.build, a.skin && `${a.skin} skin`, a.hair && `${a.hair_color ? a.hair_color + ' ' : ''}${a.hair}`,
    a.facial_hair, a.tattoos && `visible tattoos: ${a.tattoos}`, a.distinct].filter(Boolean)
  return `${c.display_name}${bits.length ? ' — ' + bits.join(', ') : ''}`
}

/** Character sheet: ΜΙΑ φορά ανά χαρακτήρα, με φωτογραφίες αναφοράς ως image2image. */
export function sheetPrompt(c: CharLike, team?: KitLike | null) {
  return [
    `Anime character reference sheet of ${charText(c)}.`,
    c.likeness_consent && (c.reference_photos?.length ?? 0) > 0 ? 'Faithfully keep the facial structure, haircut, hairline, beard, skin tone, body type and any visible tattoos of the person in the reference photos, translated into anime style.' : '',
    'Three views on a neutral dark grey background: front head-and-shoulders close-up, three-quarter view, full body standing.',
    `Wearing ${kitText(team, c.number)}.`,
    `Style: ${STYLE}.`,
    `Avoid: ${AVOID}.`,
  ].filter(Boolean).join(' ')
}

export interface ShotLike {
  description: string; camera?: string | null; beat?: string | null
  dialogue?: { speaker?: string; line_ja?: string; line?: string }[] | null
}

/** Keyframe (πρώτο καρέ) πλάνου — image2image με τα character sheets ως αναφορές. */
export function keyframePrompt(shot: ShotLike, chars: { c: CharLike; team?: KitLike | null }[]) {
  const cast = chars.map(({ c, team }) => `${charText(c)} wearing ${kitText(team, c.number)}`).join('; ')
  return [
    `Vertical 9:16 cinematic anime frame. ${shot.description}.`,
    cast ? `Characters (match the reference sheets exactly — same face, hair, build, kit): ${cast}.` : '',
    shot.camera ? `Camera/framing: ${shot.camera}.` : '',
    `Setting: ${WORLD}.`,
    `Style: ${STYLE}.`,
    `Avoid: ${AVOID}.`,
  ].filter(Boolean).join(' ')
}

/**
 * Κίνηση clip από το keyframe. Αν υπάρχει ατάκα, το model τη λέει στα ΙΑΠΩΝΙΚΑ με lip-sync
 * (generateSound). Οι αγγλικοί υπότιτλοι μπαίνουν στο μοντάζ.
 */
export function clipPrompt(shot: ShotLike) {
  const lines = (shot.dialogue ?? []).filter(l => l.line_ja)
  const speech = lines.length
    ? `The speaking character says in Japanese, with clear anime voice acting and accurate lip-sync: ${lines.map(l => `「${l.line_ja}」`).join(' ')}. Only this line is spoken, in Japanese.`
    : 'Ambient stadium sound only (crowd, wind, distant chants), no speech.'
  return [
    `${shot.description}.`,
    shot.camera ? `Camera: ${shot.camera}.` : 'Camera: slow cinematic push-in.',
    'Natural body movement and facial expression, smooth consistent motion.',
    'Keep every face, hairstyle, shirt colour and number identical to the start frame for the whole clip; no morphing, no new people appearing.',
    'Keep the cel-shaded anime look and lighting of the start frame.',
    speech,
  ].join(' ')
}
