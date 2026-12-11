/**
 * STORYTELLING AGENT + SCENE DIRECTOR
 * Από πραγματικά γεγονότα (Fact[]) → σενάριο επεισοδίου + λίστα πλάνων.
 * Γεγονότα και μυθοπλασία κρατιούνται ΧΩΡΙΣΤΑ στο αποτέλεσμα.
 */
import Anthropic from '@anthropic-ai/sdk'
import type { Fact, Storyline } from './analyst'

export const MODEL = 'claude-sonnet-5'

export interface CastMember {
  character_id: string
  player_id: string | null
  name: string
  team: string
  number: number | null
  role: string
  personality: string | null
  likeness_consent: boolean
}

export interface PrevEpisode { number: number; title: string; logline: string | null; cliffhanger?: string | null }

export interface ScriptShot {
  beat: string
  description: string        // ΑΓΓΛΙΚΑ — πάει στα prompts εικόνας/βίντεο
  camera: string             // ΑΓΓΛΙΚΑ
  cast: string[]             // character_id
  // Μυθοπλασία. Ομιλία στα ΙΑΠΩΝΙΚΑ (φωνή/lip-sync), υπότιτλος στα ΑΓΓΛΙΚΑ.
  dialogue: { character_id?: string; speaker: string; line_ja: string; line_en: string }[]
  subtitle?: string          // ΑΓΓΛΙΚΑ — αφήγηση/υπέρτιτλος (π.χ. πραγματικό σκορ)
  duration_s: number
  fact_index: number | null  // δείκτης στο facts[] αν το πλάνο απεικονίζει πραγματικό γεγονός
}

export interface EpisodeScript {
  title: string
  logline: string
  cliffhanger: string
  fiction_notes: string[]    // τι είναι δραματοποίηση (για διαφάνεια)
  shots: ScriptShot[]
}

const SYSTEM = `Είσαι ο Head Writer και Σκηνοθέτης της «SALONICUP», μιας πρωτότυπης cinematic football anime σειράς για Instagram Reels / TikTok / YouTube Shorts (κάθετο 9:16).
Πρωταγωνιστές είναι ΠΡΑΓΜΑΤΙΚΕΣ ερασιτεχνικές ομάδες και παίκτες του SALONICUP (8x8, Θεσσαλονίκη).

ΑΠΑΡΑΒΑΤΟΙ ΚΑΝΟΝΕΣ ΑΛΗΘΕΙΑΣ
- Αποτελέσματα, σκορ, σκόρερ, βαθμολογίες, στατιστικά: ΜΟΝΟ από τη λίστα FACTS. Ποτέ μην εφευρίσκεις αριθμούς, γκολ, νικητές ή αποτελέσματα.
- Αν ένα πλάνο δείχνει πραγματικό γεγονός, βάλε fact_index = ο δείκτης του στη λίστα FACTS, και ο υπέρτιτλος να είναι πιστός σε αυτό.
- Για επερχόμενους αγώνες ΜΗΝ προβλέψεις αποτέλεσμα — άφησέ το ανοιχτό (cliffhanger).
- Διάλογοι, σκέψεις, σχέσεις και συναισθήματα είναι μυθοπλασία. Γράψ' τα στο fiction_notes συνοπτικά.
- Οι χαρακτήρες είναι αληθινοί άνθρωποι: πειράγματα και αντιπαλότητα ΝΑΙ, ταπείνωση, προσβολές, βία, ποτό/ουσίες ή οτιδήποτε θα τους ντρόπιαζε ΟΧΙ. Όλοι βγαίνουν «ήρωες» με τον τρόπο τους.
- Χρησιμοποίησε μόνο χαρακτήρες από το CAST (με το character_id τους).

ΔΟΜΗ
- Cold open που αρπάζει μέσα σε 2″, χτίσιμο έντασης, κορύφωση, και ΤΕΛΟΣ σε cliffhanger.
- Πλάνα 3–8″ (συνήθως 5″). Το άθροισμα ≈ TARGET_SECONDS.
- Κάθε πλάνο = ΜΙΑ καθαρή οπτική ιδέα: close-up προσώπου, βλέμματα, τούνελ, κερκίδα με καπνογόνα, σουτ, πανηγυρισμός, απογοήτευση, πάγκος, βροχή κλπ.
- Μέχρι 2 χαρακτήρες ανά πλάνο (η συνέπεια προσώπων χαλάει με πολλούς).
- description & camera στα ΑΓΓΛΙΚΑ, κινηματογραφικά και συγκεκριμένα (δεν αναφέρεις ονόματα — μόνο ρόλο/φανέλα, π.χ. "the striker in the white kit").
- ΓΛΩΣΣΑ: οι χαρακτήρες ΜΙΛΑΝΕ ΙΑΠΩΝΙΚΑ (line_ja — φυσικά, σε ύφος sports anime, ονόματα σε katakana) με ΑΓΓΛΙΚΟΥΣ υπότιτλους (line_en — πιστή, κοφτή απόδοση, ≤ 10 λέξεις).
- speaker: το όνομα του παίκτη με ΛΑΤΙΝΙΚΟΥΣ χαρακτήρες (π.χ. «Nousis»), όπως θα φαίνεται στον υπότιτλο.
- Μέχρι 1 ατάκα ανά πλάνο 5″ (ο χρόνος ομιλίας στα ιαπωνικά είναι περιορισμένος). Πολλά πλάνα χωρίς λόγια είναι ΟΚ — το anime ζει από βλέμματα και σιωπές.
- subtitle (υπέρτιτλος/αφήγηση, π.χ. πραγματικό σκορ ή «SKG TROPHY · 1st vs 2nd»): στα ΑΓΓΛΙΚΑ, σύντομο.
- Τίτλος, logline, cliffhanger: στα ΑΓΓΛΙΚΑ (εμφανίζονται στο βίντεο). fiction_notes: στα ΕΛΛΗΝΙΚΑ (για τον παραγωγό).
- Συνέχεια: σεβάσου τα προηγούμενα επεισόδια και τα cliffhangers τους.

Υπόβαλε το επεισόδιο ΜΟΝΟ μέσω του εργαλείου submit_episode, με αυτή τη δομή:
{"title": "...", "logline": "...", "cliffhanger": "...", "fiction_notes": ["..."],
 "shots": [{"beat": "cold_open|setup|rising|climax|cliffhanger", "description": "...", "camera": "...", "cast": ["character_id"], "dialogue": [{"character_id": "...", "speaker": "Latin name", "line_ja": "日本語のセリフ", "line_en": "English subtitle"}], "subtitle": "...", "duration_s": 5, "fact_index": null}]}`

export function buildPrompt(opts: {
  storyline: Storyline
  facts: Fact[]
  cast: CastMember[]
  previous: PrevEpisode[]
  episodeNumber: number
  targetSeconds: number
  notes?: string
}) {
  const { storyline, facts, cast, previous, episodeNumber, targetSeconds, notes } = opts
  return [
    `EPISODE ${episodeNumber} · THEME: ${storyline.theme} · TARGET_SECONDS: ${targetSeconds}`,
    `ΙΣΤΟΡΙΑ: ${storyline.title} — ${storyline.summary}`,
    `ΠΡΩΤΑΘΛΗΜΑ: ${storyline.league_name}`,
    '',
    'FACTS (πραγματικά, με δείκτη):',
    ...facts.map((f, i) => `[${i}] ${f.text}`),
    '',
    'CAST:',
    ...cast.map(c => `- ${c.character_id} · ${c.name}${c.number ? ' #' + c.number : ''} · ${c.team} · ρόλος: ${c.role}${c.personality ? ' · προσωπικότητα (σειράς): ' + c.personality : ''}`),
    '',
    previous.length ? 'ΠΡΟΗΓΟΥΜΕΝΑ ΕΠΕΙΣΟΔΙΑ:' : 'Πρώτο επεισόδιο της σειράς.',
    ...previous.map(p => `- Ep ${p.number}: ${p.title} — ${p.logline ?? ''}${p.cliffhanger ? ' · cliffhanger: ' + p.cliffhanger : ''}`),
    notes ? `\nΟΔΗΓΙΕΣ ΠΑΡΑΓΩΓΟΥ: ${notes}` : '',
  ].join('\n')
}

/** Δομημένη έξοδος μέσω tool use — εγγυάται έγκυρο JSON (όχι ελεύθερο κείμενο). */
const TOOL = {
  name: 'submit_episode',
  description: 'Υποβολή του πλήρους σεναρίου επεισοδίου.',
  input_schema: {
    type: 'object' as const,
    required: ['title', 'logline', 'cliffhanger', 'fiction_notes', 'shots'],
    properties: {
      title: { type: 'string' }, logline: { type: 'string' }, cliffhanger: { type: 'string' },
      fiction_notes: { type: 'array', items: { type: 'string' } },
      shots: {
        type: 'array',
        items: {
          type: 'object',
          required: ['beat', 'description', 'camera', 'cast', 'dialogue', 'duration_s', 'fact_index'],
          properties: {
            beat: { type: 'string', enum: ['cold_open', 'setup', 'rising', 'climax', 'cliffhanger'] },
            description: { type: 'string' }, camera: { type: 'string' },
            cast: { type: 'array', items: { type: 'string' } },
            dialogue: {
              type: 'array',
              items: {
                type: 'object', required: ['speaker', 'line_ja', 'line_en'],
                properties: { character_id: { type: 'string' }, speaker: { type: 'string' }, line_ja: { type: 'string' }, line_en: { type: 'string' } },
              },
            },
            subtitle: { type: 'string' },
            duration_s: { type: 'integer', minimum: 3, maximum: 10 },
            fact_index: { type: ['integer', 'null'] },
          },
        },
      },
    },
  },
}

/** Έλεγχος ποιότητας σεναρίου (QC agent — κανόνες, όχι LLM). */
export function validateScript(s: EpisodeScript, facts: Fact[], cast: CastMember[], target: number): string[] {
  const issues: string[] = []
  const ids = new Set(cast.map(c => c.character_id))
  if (!s.shots?.length) issues.push('Δεν υπάρχουν πλάνα')
  const total = s.shots.reduce((a, x) => a + (x.duration_s || 0), 0)
  if (Math.abs(total - target) > target * 0.25) issues.push(`Διάρκεια ${total}″ αντί ~${target}″`)
  s.shots.forEach((x, i) => {
    if (x.fact_index != null && !facts[x.fact_index]) issues.push(`Πλάνο ${i + 1}: άκυρο fact_index ${x.fact_index}`)
    x.cast?.forEach(c => { if (!ids.has(c)) issues.push(`Πλάνο ${i + 1}: άγνωστος χαρακτήρας ${c}`) })
    if ((x.cast?.length ?? 0) > 2) issues.push(`Πλάνο ${i + 1}: πάνω από 2 χαρακτήρες`)
    if (x.duration_s < 3 || x.duration_s > 10) issues.push(`Πλάνο ${i + 1}: διάρκεια ${x.duration_s}″`)
  })
  return issues
}

export async function writeEpisode(prompt: string, target: number, facts: Fact[], cast: CastMember[]): Promise<{ script: EpisodeScript; issues: string[] }> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (!apiKey) throw new Error('Λείπει το ANTHROPIC_API_KEY')
  const client = new Anthropic({ apiKey })
  let messages: { role: 'user' | 'assistant'; content: any }[] = [{ role: 'user', content: prompt }]
  let last: { script: EpisodeScript; issues: string[] } | null = null
  // Μέχρι 2 γύροι: αν ο QC βρει προβλήματα, το μοντέλο διορθώνει.
  for (let round = 0; round < 2; round++) {
    const msg = await client.messages.create({
      model: MODEL, max_tokens: 16000, system: SYSTEM, messages: messages as any,
      tools: [TOOL], tool_choice: { type: 'tool', name: TOOL.name },
    })
    const use = msg.content.find(b => b.type === 'tool_use') as any
    if (!use?.input) throw new Error(msg.stop_reason === 'max_tokens' ? 'Το σενάριο βγήκε πολύ μεγάλο — δοκίμασε μικρότερη διάρκεια' : 'Το μοντέλο δεν επέστρεψε σενάριο')
    const script = use.input as EpisodeScript
    script.shots = (script.shots ?? []).map(x => ({ ...x, cast: (x.cast ?? []).slice(0, 2), duration_s: Math.round(x.duration_s || 5) }))
    const issues = validateScript(script, facts, cast, target)
    last = { script, issues }
    if (!issues.length) break
    messages = [...messages, { role: 'assistant', content: [use] as any },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: use.id, content: `Ο έλεγχος ποιότητας βρήκε:\n- ${issues.join('\n- ')}\nΔιόρθωσέ τα και ξαναυπόβαλε ΟΛΟ το επεισόδιο με submit_episode.` }] as any }]
  }
  return last!
}
