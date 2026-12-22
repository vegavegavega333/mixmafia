#!/usr/bin/env python3
"""Genera src/midi-presets.js: tabelle MIDI di base (note/CC) per console note.
Uso: python3 tools/gen_midi.py <cartella con i file .midi.xml di riferimento>
Le tabelle contengono solo numeri di messaggio MIDI (status, nota/CC) e l'azione MixMafia corrispondente.
"""
import sys, os, re, json, xml.etree.ElementTree as ET

WANT = re.compile(r'pioneer|denon|numark|hercules|reloop|roland|behringer|allen and heath|xone|american audio|gemini|ion|korg-kaoss|mixvibes|stanton|vestax|akai.*(amx|afx|mpk)|rane|traktor|native instruments|dj-tech|mixman|soundswitch|stanton|mixars|kontrol dj|m-audio|evolution|electrix|faderfox|midi fighter|novation.*(twitch|dicer)', re.I)

def deck_of(group):
    m = re.search(r'\[Channel(\d)\]', group or '')
    if not m: return None
    n = int(m.group(1)); return 'A' if n % 2 == 1 else 'B'

def action(group, key):
    a, d = action0(group, key)
    if d and '.rightdeck.' in (key or '').lower(): d = 'B' # P32: il gruppo nel file è sempre Channel1
    if a and re.search(r'lsb$', (key or '').lower()) and not a.endswith('Lsb'): a += 'Lsb'
    return a, d

def action0(group, key):
    g = group or ''
    parts = (key or '').split('.')
    if len(parts) > 1 and parts[-1].lower() in ('input', 'inputmsb', 'inputlsb'): parts = parts[:-1]
    k = parts[-1]; idx = None
    m = re.fullmatch(r'(.*)\[(\d+)\]', k)
    if m: k, idx = m.group(1), int(m.group(2))
    k = re.sub(r'(MSB|LSB)$', '', k)
    kl = k.lower()
    d = deck_of(g)
    if d and kl in ('eqknob',) and idx in (1, 2, 3): return ({1: 'low', 2: 'mid', 3: 'hi'}[idx], d)
    if d and kl in ('treble', 'high', 'hi'): return ('hi', d)
    if d and kl in ('bass', 'low'): return ('low', d)
    if d and kl == 'mid' and 'Equalizer' in g: return ('mid', d)
    if d and kl in ('hotcuebuttons', 'hotcuebutton') and idx and idx <= 4: return ('hot%d' % idx, d)
    if d and re.fullmatch(r'(quickeffectknob|filter|filterknob)', kl): return ('filter', d)
    if d and re.fullmatch(r'(deckfader|volume|channelfader|fader)', kl): return ('fader', d)
    if d and re.fullmatch(r'(gainknob|gain|pregain|trim)', kl): return ('trim', d)
    if d and re.fullmatch(r'(tempofader|pitch|tempo|rate|pitchfader|temposlider)', kl): return ('rate', d)
    if d and re.fullmatch(r'(playbutton|play)', kl): return ('play', d)
    if d and re.fullmatch(r'(cuebutton|cue)', kl): return ('cue', d)
    if d and re.fullmatch(r'(syncbutton|sync)', kl): return ('sync', d)
    if d and re.fullmatch(r'(loadbutton)', kl): return ('load', d)
    if d and re.search(r'(jog|wheel|platter)', kl) and re.search(r'(turn|spin|tick|wheel$|jog$)', kl) and not re.search(r'touch|shift|search|led|mode|button', kl): return ('jog', d)
    k = kl
    if g == '[Master]' and kl == 'crossfader': return ('xf', None)
    if 'EqualizerRack1' in g and d:
        return ({'parameter1': 'low', 'parameter2': 'mid', 'parameter3': 'hi'}.get(kl), d)
    if 'QuickEffectRack1' in g and d and kl == 'super1': return ('filter', d)
    if re.fullmatch(r'headmix', kl): return ('hpmix', None)
    if re.fullmatch(r'(headvolume|headgain)', kl): return ('hpvol', None)
    if d and re.fullmatch(r'((on)?pfl[12]?(btn|button)?|headphone(cue)?button)', kl): return ('pfl', d)
    if not d: return (None, None)
    if g.startswith('[Channel'):
        if kl in ('filterlow', 'filterlowkill'): return ('low' if kl == 'filterlow' else None, d)
        if kl == 'filtermid': return ('mid', d)
        if kl == 'filterhigh': return ('hi', d)
        if kl == 'volume' or re.fullmatch(r'(channel)?(volume|fader)(msb)?', kl) or kl in ('volumemsb', 'channelfader'): return ('fader', d)
        if kl == 'pregain' or kl in ('gain', 'trim'): return ('trim', d)
        if kl == 'rate' or (re.search(r'tempo|pitch|rate', kl) and not re.search(r'pad|range|bend|reset|temp_|perm|lsb|shift|led|nudge|up|down|key', kl)): return ('rate', d)
        if re.search(r'(tempo|pitch|rate).*lsb', kl): return ('rateLsb', d)
        if kl in ('play', 'play_indicator', 'playbutton', 'playpause') or re.fullmatch(r'play(button|pressed|pause)?', kl): return ('play', d)
        if kl in ('cue_default', 'cue_gotoandplay', 'cue', 'cuebutton', 'cue_default_button') or re.fullmatch(r'cue(button|pressed)?', kl): return ('cue', d)
        if re.fullmatch(r'(beatsync|sync_enabled|syncpressed|sync|syncbutton|sync_button)', kl): return ('sync', d)
        m = re.fullmatch(r'hotcue_?([1-4])_activate', kl)
        if m: return ('hot' + m.group(1), d)
        if re.search(r'jog|wheel', kl) and not re.search(r'touch|search|led|mode|shift|button', kl): return ('jog', d)
        if kl == 'jog': return ('jog', d)
        if kl == 'loadselectedtrack': return ('load', d)
        if kl in ('beatloop_4_toggle', 'beatloop_4_activate', 'beatloop_activate'): return ('loop', d)
    return (None, None)

def parse(path):
    try: r = ET.parse(path).getroot()
    except Exception: return None
    name = (r.findtext('.//info/name') or os.path.basename(path).replace('.midi.xml', '')).strip()
    seen, out = set(), []
    for c in r.iter('control'):
        st, no = c.findtext('status'), c.findtext('midino')
        if not st or not no: continue
        try: st, no = int(st, 16), int(no, 16)
        except ValueError: continue
        a, d = action(c.findtext('group'), c.findtext('key'))
        if not a: continue
        if (st, no) in seen: continue
        seen.add((st, no)); out.append([st, no, a, d] if d else [st, no, a])
    # coppia MSB/LSB a 14 bit: il controllo con numero +0x20 sullo stesso status è il byte basso
    cc = {(x[0], x[1]): x for x in out if 0xB0 <= x[0] <= 0xBF}
    for (st, no), x in list(cc.items()):
        lo = cc.get((st, no + 0x20))
        if lo and lo[2] == x[2] and no < 0x20: lo[2] = x[2] + 'Lsb' if not x[2].endswith('Lsb') else x[2]
    acts = {x[2] for x in out}
    if not ({'play', 'cue'} & acts) or len(out) < 6: return None
    toks = re.sub(r'[^a-z0-9]+', ' ', re.sub(r'\s+v\d.*$', '', name.lower())).split()
    brand = {'pioneer', 'denon', 'numark', 'hercules', 'reloop', 'roland', 'behringer', 'dj', 'controller', 'djcontrol', 'mk2', 'mk3'}
    match = [t for t in toks if t not in brand] or toks
    return {'name': name, 'match': match, 'map': out}

# --solo hpmix,hpvol,pfl: aggiunge solo questi comandi alle tabelle che ci sono già, senza toccare il resto
OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'midi-presets.js')
def add_only(src, acts):
    head, body = open(OUT).read().split('const MIDI_PRESETS = ', 1)
    presets, new, n = json.loads(body.strip().rstrip(';')), {}, 0
    for f in sorted(os.listdir(src)):
        if f.endswith('.midi.xml') and WANT.search(f):
            p = parse(os.path.join(src, f))
            if p: new[p['name']] = p
    for p in presets:
        used = {(x[0], x[1]) for x in p['map']}
        for x in new.get(p['name'], {'map': []})['map']:
            if re.sub('Lsb$', '', x[2]) in acts and (x[0], x[1]) not in used: p['map'].append(x); n += 1
    open(OUT, 'w').write(head + 'const MIDI_PRESETS = ' + json.dumps(presets, separators=(',', ':')) + ';\n')
    for a in acts: print(a, sum(any(x[2] == a for x in p['map']) for p in presets), 'console su', len(presets))
    print(n, 'comandi aggiunti')

src = sys.argv[1]
if len(sys.argv) > 3 and sys.argv[2] == '--solo': add_only(src, sys.argv[3].split(',')); sys.exit()
presets = []
for f in sorted(os.listdir(src)):
    if not f.endswith('.midi.xml') or not WANT.search(f): continue
    p = parse(os.path.join(src, f))
    if p: presets.append(p)
js = '// generato da tools/gen_midi.py: numeri dei messaggi MIDI delle console più diffuse\nconst MIDI_PRESETS = ' + json.dumps(presets, separators=(',', ':')) + ';\n'
open(os.path.join(os.path.dirname(__file__), '..', 'src', 'midi-presets.js'), 'w').write(js)
print(len(presets), 'preset;', len(js), 'byte')
for p in presets: print(' ', p['name'], '|', ' '.join(p['match']), '|', sorted({x[2] for x in p['map']}))
