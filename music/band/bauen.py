"""bauen.py [name ...]: baut Songs aus ihren Noten und legt sie als MP3 nach godot/ton. Ohne Namen kommen alle neun dran."""

import json, os, runpy, subprocess, sys

HIER = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HIER)
from werk import ARBEIT, SR, np, sf

# Wie in godot/sfx.gd: So viele Sekunden nach dem letzten Takt springt die Musik zurueck. Dahinter muss Stille sein, denn Godot
# mischt beim Sprung noch ein paar Millisekunden von dem dazu, was danach kaeme
HOP = 0.23

ALLE = 'insel konfetti torte wiese zelt hafen winter back neon'.split()
for name in sys.argv[1:] or ALLE:
    runpy.run_path(f'{HIER}/{name}.py', run_name='__main__')
    j = json.load(open(f'{ARBEIT}/{name}.json'))
    y, _ = sf.read(f'{ARBEIT}/{name}.wav', dtype='float32')
    y = y[: round((j['vor'] + j['n'] + j['ueber']) * j['bar'] * SR) + round(HOP * SR) + 3]
    sf.write(f'{ARBEIT}/{name}_spiel.wav', np.pad(y, ((0, SR // 10), (0, 0))), SR, subtype='FLOAT')
    mp3 = '-ar 44100 -c:a libmp3lame -q:a 5 -map_metadata -1'.split()
    ziel = os.path.normpath(f'{HIER}/../../godot/ton/{name}.mp3')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{ARBEIT}/{name}_spiel.wav', *mp3, ziel], check=True)
    f = 2 if j['takt'] == 72 else 1  # 3/4 und 6/8: zwei kurze Takte zaehlen im Spiel als einer
    print(f"   godot/sfx.gd: {name} = [{round(j['bar'] * f, 6)}, {j['vor'] // f}, {(j['vor'] + j['n']) // f}, 0.25]")
