# SALONICUP Anime Studio — Runner παραγωγής

Το OpenArt δεν έχει δημόσιο REST API· η παραγωγή εικόνων/βίντεο τρέχει από το Claude
(με το OpenArt connector) μέσα στο project «Salonicup». Η εφαρμογή κρατάει την κατάσταση,
τις εγκρίσεις και το ιστορικό· ο runner διαβάζει την ουρά και γράφει πίσω τα αποτελέσματα.

## Ροή (με ανθρώπινη έγκριση σε κάθε στάδιο που ξοδεύει credits)

| # | Βήμα | Ποιος | Πού |
|---|------|-------|-----|
| 1–4 | Ιστορία → ανάλυση → σενάριο → storyboard | Data Analyst + Storytelling + Scene Director (Claude API) | `/admin/studio/new` → GENERATE |
| ✓ | Έγκριση σεναρίου & storyboard | Admin | σελίδα επεισοδίου |
| 5 | Character sheets (image2image με φωτογραφίες αναφοράς) | Runner | ουρά `characters_pending` |
| ✓ | Έγκριση sheet | Admin | `/admin/studio/characters` |
| 6 | Keyframe ανά πλάνο (image2image, refs = sheets) | Runner | σκηνές `pending` χωρίς `blocked_on_characters` |
| ✓ | Έγκριση keyframe | Admin | σελίδα επεισοδίου |
| 7 | Clip (image2video/element2video από το keyframe) | Runner | σκηνές `keyframe_approved` |
| ✓ | Έγκριση clip / Regenerate | Admin | σελίδα επεισοδίου |
| 8–10 | Υπότιτλοι, ήχος, μοντάζ | `tools/studio/assemble.py` | επεισόδια `assembling` |
| 11 | Τελικός έλεγχος | Admin | «Έγκριση τελικού» |
| 12 | Εξαγωγή 1080×1920 + teaser + poster | assemble.py → Storage `studio/` | λήψη από τη σελίδα |

## API (Authorization: Bearer $STUDIO_RUNNER_TOKEN)

- `GET  /api/studio/runner` → ουρά: επεισόδια, χαρακτήρες που θέλουν sheet, σκηνές με prompts/references.
- `POST /api/studio/runner` → `{ kind, id, url, openart_id, credits, model, prompt }`
  - `character_sheet` (id = character_id) → κατάσταση `sheet_pending`
  - `keyframe` / `clip` (id = scene_id) → `keyframe_ready` / `clip_ready` (απορρίπτεται αν δεν υπάρχει έγκριση του προηγούμενου βήματος)
  - `final` / `poster` / `teaser` (id = episode_id, url = path στο bucket `studio`)
- `POST /api/studio/runner/upload` → `{ path: "episodes/<id>/episode-01.mp4" }` → signed upload URL (PUT).

## Μοντέλα (OpenArt, Pro)

- Εικόνες: `byte-plus-seedream-5-5` image2image (9–24 credits) — σταθερό στυλ από `lib/studio/style.ts`.
- Βίντεο: `kling-3-omni` element2video/image2video, 5″, 9:16 (≈175 credits/clip).
- Γλώσσα: οι χαρακτήρες μιλάνε **ιαπωνικά** με **αγγλικούς υπότιτλους**. Το Kling 3 Omni (`generateSound: true`)
  λέει την ατάκα `line_ja` με lip-sync· οι υπότιτλοι (`line_en`) καίγονται στο μοντάζ.
  Εφεδρεία αν η ιαπωνική φωνή βγει κακή: εργαλείο `dub-video` του OpenArt → `ja` με lip-sync (επιπλέον credits).
- Μουσική προστίθεται στο μοντάζ (`--music`).

## Κανόνες συνέπειας χαρακτήρων

1. Κάθε χαρακτήρας έχει ΕΝΑ εγκεκριμένο character sheet· κάθε keyframe τον παίρνει ως reference.
2. Μέχρι 2 χαρακτήρες ανά πλάνο.
3. Φανέλες από τα πραγματικά `kit_primary/kit_secondary/kit_pattern` της ομάδας, χωρίς σήματα/χορηγούς.
4. Αλλαγή εμφάνισης/φωτογραφιών → νέα έκδοση χαρακτήρα → νέο sheet (κρατιέται ιστορικό).
5. Χωρίς συναίνεση → πρωτότυπος χαρακτήρας, ποτέ το πρόσωπο του παίκτη.

## Μοντάζ

```bash
curl -s -H "Authorization: Bearer $STUDIO_RUNNER_TOKEN" $APP/api/studio/runner \
  | jq '.episodes[] | select(.number==1)' > ep.json
python3 tools/studio/assemble.py ep.json --out build [--music bed.mp3]
```
