#!/usr/bin/env python3
"""
SALONICUP Anime Studio — μοντάζ επεισοδίου (Video Editing step).

Παίρνει το JSON ενός επεισοδίου (όπως το δίνει GET /api/studio/runner) και τα
εγκεκριμένα clips, και βγάζει:
  episode.mp4  1080x1920, 30fps, H.264/AAC — intro, πλάνα, υπότιτλοι, outro (cliffhanger)
  teaser.mp4   ~15″ από το cold open + outro
  poster.jpg   1080x1920 από το keyframe της κορύφωσης

Χρήση:
  python3 assemble.py episode.json --out ./build [--music bed.mp3] [--fonts ../../public/fonts]

Απαιτεί: ffmpeg, Pillow.
"""
import argparse, json, os, subprocess, sys, textwrap, unicodedata, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H, FPS = 1080, 1920, 30
ORANGE, LIT, PITCH = (224, 91, 31), (255, 122, 47), (11, 11, 14)
DISCLAIMER = 'Based on real SALONICUP results · dialogue is fictional'


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.stderr.write(r.stderr[-3000:])
        raise SystemExit(f'ffmpeg απέτυχε: {" ".join(cmd[:6])}…')


def fetch(url, dst: Path):
    if dst.exists() and dst.stat().st_size > 0:
        return dst
    if url.startswith('http'):
        # curl: το CDN του OpenArt απορρίπτει το urllib (403)
        subprocess.run(['curl', '-sfL', '-m', '180', '-o', str(dst), url], check=True)
    else:
        dst.write_bytes(Path(url).read_bytes())
    return dst


def font(fonts: Path, size, bold=True):
    return ImageFont.truetype(str(fonts / ('DejaVuSans-Bold.ttf' if bold else 'DejaVuSans.ttf')), size)


def card(path: Path, fonts: Path, top: str, big: str, sub: str = '', foot: str = '', bg: Path | None = None):
    """Κάρτα τίτλου (intro/outro/poster) — σκοτεινή, πορτοκαλί, κινηματογραφική."""
    if bg and bg.exists():
        img = Image.open(bg).convert('RGB')
        s = max(W / img.width, H / img.height)
        img = img.resize((int(img.width * s) + 1, int(img.height * s) + 1))
        l, t = (img.width - W) // 2, (img.height - H) // 2
        img = img.crop((l, t, l + W, t + H))
        shade = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        dd = ImageDraw.Draw(shade)
        for y in range(H):  # σκοτείνιασμα προς τα κάτω για να διαβάζεται ο τίτλος
            a = int(40 + 200 * max(0, (y - H * 0.35) / (H * 0.65)))
            dd.line([(0, y), (W, y)], fill=(0, 0, 0, min(a, 235)))
        img = Image.alpha_composite(img.convert('RGBA'), shade).convert('RGB')
    else:
        img = Image.new('RGB', (W, H), PITCH)
        glow = Image.new('RGB', (W, H), PITCH)
        ImageDraw.Draw(glow).ellipse([-200, H * 0.55, W + 200, H * 1.25], fill=(120, 40, 10))
        img = Image.blend(img, glow.filter(ImageFilter.GaussianBlur(160)), 0.9)
    d = ImageDraw.Draw(img)
    y = int(H * 0.58)
    f1 = font(fonts, 44)
    d.text((W / 2, y), caps(top), font=f1, fill=LIT, anchor='mm')
    d.rectangle([W / 2 - 60, y + 40, W / 2 + 60, y + 46], fill=ORANGE)
    size = 118
    lines = textwrap.wrap(big, 14) or ['']
    while size > 60 and any(d.textlength(l, font=font(fonts, size)) > W - 120 for l in lines):
        size -= 6
    fb = font(fonts, size)
    yy = y + 90
    for l in lines[:3]:
        d.text((W / 2, yy + size / 2), l, font=fb, fill=(237, 237, 240), anchor='mm', stroke_width=3, stroke_fill=(0, 0, 0))
        yy += int(size * 1.08)
    if sub:
        fs = font(fonts, 40, bold=False)
        for l in textwrap.wrap(sub, 38)[:3]:
            d.text((W / 2, yy + 40), l, font=fs, fill=(190, 190, 198), anchor='mm')
            yy += 52
    if foot:
        ff = font(fonts, 26, bold=False)
        for i, l in enumerate(textwrap.wrap(foot, 52)[:2]):
            d.text((W / 2, H - 150 + i * 36), l, font=ff, fill=(150, 150, 158), anchor='mm')
    d.text((W / 2, 150), 'SALONICUP', font=font(fonts, 56), fill=LIT, anchor='mm')
    img.save(path, quality=92)
    return path


def _logo(fonts, path, size):
    if not path or not Path(path).exists():
        return None
    im = Image.open(path).convert('RGBA')
    im.thumbnail((size, size))
    return im


def stat_card(path: Path, fonts: Path, ov: dict):
    """Κάρτα βαθμολογίας ομάδας (broadcast-style): λογότυπο + ΠΡΑΓΜΑΤΙΚΑ νούμερα από τη βάση."""
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, H], fill=(8, 8, 11, 150))
    cy = int(H * 0.40)
    d.rounded_rectangle([90, cy - 330, W - 90, cy + 430], radius=36, fill=(14, 14, 18, 230), outline=ORANGE, width=4)
    lg = _logo(fonts, ov.get('logo'), 300)
    if lg:
        img.alpha_composite(lg, (W // 2 - lg.width // 2, cy - 290))
    if ov.get('position'):
        d.text((W / 2, cy + 60), caps(ov['position']), font=font(fonts, 46), fill=LIT, anchor='mm')
    d.text((W / 2, cy + 140), caps(ov.get('team', '')), font=font(fonts, 78), fill=(237, 237, 240), anchor='mm')
    stats = ov.get('stats') or []
    if stats:
        cw = (W - 260) // len(stats)
        for i, (k, v) in enumerate(stats):
            x = 130 + cw * i + cw // 2
            d.text((x, cy + 270), str(v), font=font(fonts, 72), fill=(255, 255, 255), anchor='mm')
            d.text((x, cy + 340), caps(k), font=font(fonts, 28, bold=False), fill=(160, 160, 168), anchor='mm')
    img.save(path)
    return path


def player_card(path: Path, fonts: Path, ov: dict):
    """Κάρτα παρουσίασης παίκτη (anime intro): πορτρέτο από το εγκεκριμένο sheet, όνομα, νούμερο, λογότυπο, πραγματικό στατιστικό."""
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    y0 = H - 700
    for y in range(y0 - 120, H):  # σκίαση κάτω μέρους
        a = int(min(220, max(0, (y - (y0 - 120)) / 300 * 220)))
        d.line([(0, y), (W, y)], fill=(0, 0, 0, a))
    d.polygon([(0, y0 + 40), (W * 0.72, y0 + 40), (W * 0.66, y0 + 112), (0, y0 + 112)], fill=ORANGE + (255,))
    if ov.get('portrait') and Path(ov['portrait']).exists():
        pt = Image.open(ov['portrait']).convert('RGB')
        w, h = pt.size  # sheet 16:9 — μπροστινή όψη στο αριστερό ~1/3
        face = pt.crop((int(w * 0.02), int(h * 0.02), int(w * 0.31), int(h * 0.02) + int(w * 0.29)))
        face = face.resize((300, 300))
        m = Image.new('L', (300, 300), 0); ImageDraw.Draw(m).ellipse([0, 0, 299, 299], fill=255)
        ring = Image.new('RGBA', (316, 316), (0, 0, 0, 0)); ImageDraw.Draw(ring).ellipse([0, 0, 315, 315], fill=ORANGE + (255,))
        img.alpha_composite(ring, (W - 380, y0 - 210))
        img.paste(face, (W - 372, y0 - 202), m)
    d.text((70, y0 + 76), caps(ov.get('team', '')), font=font(fonts, 40), fill=(255, 255, 255), anchor='lm')
    num = f"#{ov['number']}" if ov.get('number') else ''
    d.text((70, y0 + 200), caps(ov.get('name', '')), font=font(fonts, 92), fill=(255, 255, 255), anchor='lm', stroke_width=3, stroke_fill=(0, 0, 0))
    if num:
        d.text((70, y0 + 300), num, font=font(fonts, 64), fill=LIT, anchor='lm')
    if ov.get('stat'):
        d.text((70 + (190 if num else 0), y0 + 300), caps(ov['stat']), font=font(fonts, 44), fill=(220, 220, 228), anchor='lm')
    lg = _logo(fonts, ov.get('logo'), 130)
    if lg:
        img.alpha_composite(lg, (W - 70 - lg.width, y0 + 140))
    img.save(path)
    return path


def apply_overlay(src: Path, ov_png: Path, out: Path, dur: float, start=0.15, length=None):
    length = length or dur - 0.3
    fl = f"[1:v]format=rgba,fade=t=in:st={start}:d=0.25:alpha=1,fade=t=out:st={start+length-0.25}:d=0.25:alpha=1[o];[0:v][o]overlay=0:0:enable='between(t,{start},{start+length})'[v]"
    run(['ffmpeg', '-y', '-i', str(src), '-loop', '1', '-t', f'{dur}', '-i', str(ov_png), '-filter_complex', fl, '-map', '[v]', '-map', '0:a',
         '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-c:a', 'copy', str(out)])
    return out


def still_clip(img: Path, out: Path, dur: float, zoom=True):
    vf = (f"scale={W*2}:{H*2},zoompan=z='min(zoom+0.0006,1.06)':d={int(dur*FPS)}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={W}x{H}:fps={FPS},"
          if zoom else f'scale={W}:{H},') + f'fade=t=in:st=0:d=0.35,fade=t=out:st={dur-0.4}:d=0.4,format=yuv420p'
    run(['ffmpeg', '-y', '-loop', '1', '-i', str(img), '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
         '-t', f'{dur}', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-r', str(FPS),
         '-c:a', 'aac', '-b:a', '160k', '-shortest', str(out)])
    return out


def norm_clip(src: Path, out: Path, dur: float):
    """Κάθε clip → 1080x1920 (cover), 30fps, ακριβής διάρκεια, πάντα με κανάλι ήχου."""
    has_audio = bool(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', str(src)],
                                    capture_output=True, text=True).stdout.strip())
    inputs = ['-i', str(src)] + ([] if has_audio else ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'])
    amap = ['-map', '0:a:0'] if has_audio else ['-map', '1:a:0']
    vf = f'scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS},tpad=stop_mode=clone:stop_duration=3,format=yuv420p'
    run(['ffmpeg', '-y', *inputs, '-map', '0:v:0', *amap, '-t', f'{dur}', '-vf', vf, '-af', 'aresample=48000,apad',
         '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', str(out)])
    return out


def ass_time(t):
    h, r = divmod(t, 3600); m, s = divmod(r, 60)
    return f'{int(h)}:{int(m):02d}:{s:05.2f}'


def caps(t):
    """Ελληνικά κεφαλαία χωρίς τόνους (ΤΣΙΜΠΟΥΚΗΣ, όχι ΤΣΙΜΠΟΎΚΗΣ)."""
    return ''.join(c for c in unicodedata.normalize('NFD', t.upper()) if unicodedata.category(c) != 'Mn')


def esc(t):
    return t.replace('\\', '').replace('{', '(').replace('}', ')').replace('\n', '\\N')


def subtitles(path: Path, timeline):
    """Κινηματογραφικοί ΑΓΓΛΙΚΟΙ υπότιτλοι (η ομιλία είναι στα ιαπωνικά): διάλογος κάτω, αφήγηση/γεγονός πάνω."""
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Line,DejaVu Sans,58,&H00F0EDED,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,4,2,2,80,80,330,1
Style: Caption,DejaVu Sans,46,&H00FFFFFF,&H00FFFFFF,&H001F5BE0,&H00000000,-1,0,0,0,100,100,1,0,3,14,0,8,90,90,230,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    for t0, dur, sc in timeline:
        if sc.get('subtitle'):
            ev.append(f"Dialogue: 0,{ass_time(t0 + 0.2)},{ass_time(t0 + dur - 0.15)},Caption,,0,0,0,,{{\\fad(150,150)}}{esc(sc['subtitle'])}")
        lines = [l for l in (sc.get('dialogue') or []) if l.get('line_en') or l.get('line')]
        if lines:
            slot = (dur - 0.3) / len(lines)
            for i, l in enumerate(lines):
                a, b = t0 + 0.15 + i * slot, t0 + 0.15 + (i + 1) * slot - 0.08
                spk = esc(caps(l.get('speaker', '')))
                tag = f"{{\\fs38\\c&H2F7AFF&\\fsp2}}{spk}\\N{{\\r}}" if spk else ''
                # Όταν υπάρχει κάρτα παίκτη στο κάτω μέρος, ο υπότιτλος ανεβαίνει πάνω από αυτήν
                mv = 980 if (sc.get('overlay') or {}).get('type') == 'player' else 0
                ev.append(f"Dialogue: 1,{ass_time(a)},{ass_time(b)},Line,,0,0,{mv},,{{\\fad(120,80)}}{tag}{esc(l.get('line_en') or l['line'])}")
    path.write_text(head + '\n'.join(ev) + '\n', encoding='utf-8')
    return path


def concat(parts, out: Path, work: Path):
    lst = work / f'{out.stem}.txt'
    lst.write_text(''.join(f"file '{p.resolve()}'\n" for p in parts))
    run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', str(lst), '-c', 'copy', str(out)])
    return out


def finish(src: Path, out: Path, ass: Path | None, fonts: Path, music: Path | None, total: float):
    vf = f"subtitles='{ass}':fontsdir='{fonts}'" if ass else 'null'
    if music:
        af = (f'[1:a]volume=0.22,afade=t=in:d=1,afade=t=out:st={max(0, total-2.5)}:d=2.5[m];'
              f'[0:a][m]amix=inputs=2:duration=first:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11[a]')
        run(['ffmpeg', '-y', '-i', str(src), '-stream_loop', '-1', '-i', str(music), '-filter_complex', af, '-map', '0:v', '-map', '[a]',
             '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', f'{total}', str(out)])
    else:
        run(['ffmpeg', '-y', '-i', str(src), '-vf', vf, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19',
             '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(out)])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('episode')
    ap.add_argument('--out', default='build')
    ap.add_argument('--music')
    ap.add_argument('--fonts', default=str(Path(__file__).resolve().parents[2] / 'public' / 'fonts'))
    ap.add_argument('--next-title', default='')
    a = ap.parse_args()

    ep = json.loads(Path(a.episode).read_text(encoding='utf-8'))
    out = Path(a.out); work = out / 'work'; work.mkdir(parents=True, exist_ok=True)
    fonts = Path(a.fonts)
    scenes = sorted([s for s in ep['scenes'] if s.get('clip_url')], key=lambda s: s['idx'])
    missing = [s['idx'] for s in ep['scenes'] if not s.get('clip_url')]
    if missing:
        print(f'⚠ Λείπουν clips για τα πλάνα: {missing} — παραλείπονται')
    if not scenes:
        raise SystemExit('Κανένα clip για μοντάζ')
    n = ep['number']
    cliff = (ep.get('script') or {}).get('cliffhanger') or ''

    # Intro / outro
    intro_bg = work / 'intro_bg.jpg'
    if scenes[0].get('keyframe_url'):
        fetch(scenes[0]['keyframe_url'], intro_bg)
    intro = still_clip(card(work / 'intro.jpg', fonts, f'EPISODE {n}', ep['title'], foot=DISCLAIMER, bg=intro_bg if intro_bg.exists() else None), work / 'intro.mp4', 2.6)
    outro = still_clip(card(work / 'outro.jpg', fonts, 'TO BE CONTINUED…', f'EPISODE {n + 1}' if not a.next_title else a.next_title, sub=cliff), work / 'outro.mp4', 3.2, zoom=False)

    parts, timeline, t = [intro], [], 2.6
    for s in scenes:
        src = fetch(s['clip_url'], work / f"src_{s['idx']:02d}.mp4")
        dur = float(s.get('duration_s') or 5)
        clip = norm_clip(src, work / f"n_{s['idx']:02d}.mp4", dur)
        ov = s.get('overlay')
        if ov:
            png = work / f"ov_{s['idx']:02d}.png"
            (stat_card if ov.get('type') == 'stat' else player_card)(png, fonts, ov)
            clip = apply_overlay(clip, png, work / f"o_{s['idx']:02d}.mp4", dur,
                              length=None if ov.get('type') == 'stat' else min(dur - 0.3, 3.2))
        parts.append(clip)
        timeline.append((t, dur, s)); t += dur
    parts.append(outro); total = t + 3.2

    raw = concat(parts, work / 'raw.mp4', work)
    ass = subtitles(work / 'subs.ass', timeline)
    final = finish(raw, out / f'episode-{n:02d}.mp4', ass, fonts, Path(a.music) if a.music else None, total)

    # Teaser: cold open (~12″) + outro
    tparts, tt, tl = [], 0.0, []
    for s, p in zip(scenes, parts[1:-1]):
        if tt >= 12: break
        tparts.append(p); tl.append((tt, float(s.get('duration_s') or 5), s)); tt += float(s.get('duration_s') or 5)
    traw = concat(tparts + [outro], work / 'teaser_raw.mp4', work)
    finish(traw, out / f'teaser-{n:02d}.mp4', subtitles(work / 'teaser.ass', tl), fonts, Path(a.music) if a.music else None, tt + 3.2)

    # Poster από το keyframe της κορύφωσης
    climax = next((s for s in scenes if s.get('beat') == 'climax' and s.get('keyframe_url')), None) or next((s for s in scenes if s.get('keyframe_url')), None)
    pbg = fetch(climax['keyframe_url'], work / 'poster_bg.jpg') if climax else None
    card(out / f'poster-{n:02d}.jpg', fonts, f'EPISODE {n}', ep['title'], sub=ep.get('logline') or '', foot='SALONICUP ANIME SERIES', bg=pbg)

    print(json.dumps({'episode': str(final), 'teaser': str(out / f'teaser-{n:02d}.mp4'), 'poster': str(out / f'poster-{n:02d}.jpg'), 'duration': round(total, 1)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
