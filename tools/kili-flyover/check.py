"""Checks a bake's out/<NAME>.frames.json: camera smoothness, terrain clearance, label stability, HUD end values.
Usage: python3 check.py out/v2l.frames.json"""
import json, sys, math
d = json.load(open(sys.argv[1])); F = d['frames']; W, H, fps = d['W'], d['H'], d['FPS']
bad = []
def series(key, wrap=False):
    v = [f['got'][key] for f in F]
    if wrap:
        for i in range(1, len(v)):
            while v[i] - v[i-1] > 180: v[i] -= 360
            while v[i] - v[i-1] < -180: v[i] += 360
    return v
print(f"{len(F)} frames, {len(F)/fps:.1f} s, {W}x{H}")
# camera: applied == requested, per-frame step and jerk
for key, wrap, unit in (('p', 0, 'deg'), ('b', 1, 'deg'), ('roll', 0, 'deg'), ('eyeAlt', 0, 'm'), ('lng', 0, 'deg'), ('lat', 0, 'deg')):
    v = series(key, wrap); d1 = [v[i+1] - v[i] for i in range(len(v)-1)]; d2 = [d1[i+1] - d1[i] for i in range(len(d1)-1)]
    i1 = max(range(len(d1)), key=lambda i: abs(d1[i])); i2 = max(range(len(d2)), key=lambda i: abs(d2[i]))
    scale = 111000 if key in ('lng', 'lat') else 1; u = 'm' if key in ('lng', 'lat') else unit
    print(f"  {key:7s} max step {abs(d1[i1])*scale:9.3f} {u}/frame @t={F[i1]['t']:.2f}   max accel {abs(d2[i2])*scale:8.4f} @t={F[i2]['t']:.2f}")
mis = max(F, key=lambda f: abs(f['req']['eyeAlt'] - f['got']['eyeAlt'])); print(f"  eye altitude requested vs applied: max diff {abs(mis['req']['eyeAlt']-mis['got']['eyeAlt']):.1f} m @t={mis['t']:.2f}")
mp = max(F, key=lambda f: abs(f['req']['p'] - f['got']['p'])); print(f"  pitch requested vs applied: max diff {abs(mp['req']['p']-mp['got']['p']):.2f} deg")
if abs(mis['req']['eyeAlt'] - mis['got']['eyeAlt']) > 30: bad.append('camera was clamped (eye altitude)')
cl = min((f for f in F if f['ground'] is not None), key=lambda f: f['got']['eyeAlt'] - f['ground']); print(f"  min clearance above terrain: {cl['got']['eyeAlt']-cl['ground']:.0f} m @t={cl['t']:.2f}")
if cl['got']['eyeAlt'] - cl['ground'] < 300: bad.append('camera close to terrain')
hx = [f['hiker'] for f in F]; off = [f['t'] for f in F if not (0 <= f['hiker'][0] <= W and 0 <= f['hiker'][1] <= H)]
print(f"  hiker x range {min(h[0] for h in hx):.0f}..{max(h[0] for h in hx):.0f}, y range {min(h[1] for h in hx):.0f}..{max(h[1] for h in hx):.0f}; off-screen frames: {len(off)}")
if off: bad.append(f'hiker off screen at t={off[0]:.2f}')
# labels: glued to their spot (constant offset to the projected point), on screen while arriving
names = sorted({l['n'] for f in F for l in f['labels']})
for n in names:
    rows = [(f['t'], l) for f in F for l in f['labels'] if l['n'] == n]
    offs = [((l['x'] + l['w']/2) - l['px'], (l['y'] + l['h']) - l['py']) for _, l in rows]
    dx = max(o[0] for o in offs) - min(o[0] for o in offs); dy = max(o[1] for o in offs) - min(o[1] for o in offs)
    onscreen = [(t, l) for t, l in rows if l['o'] > 0.5 and l['x'] >= 0 and l['x'] + l['w'] <= W and l['y'] >= 0 and l['y'] + l['h'] <= H]
    jump = 0; prev = None
    for t, l in rows:
        if prev and abs(t - prev[0]) < 1.5 / fps and 0 <= l['px'] <= W and 0 <= l['py'] <= H: jump = max(jump, math.hypot(l['px'] - prev[1]['px'], l['py'] - prev[1]['py']))
        prev = (t, l)
    first = rows[0][0]; clipped = [t for t, l in rows if t < first + 1.5 and l['o'] > 0.3 and (l['x'] < 0 or l['x'] + l['w'] > W or l['y'] < 0)]
    print(f"  label {n:16s} shown t={first:5.2f}..{rows[-1][0]:5.2f}  fully on screen {len(onscreen)/fps:4.1f} s  anchor drift {dx:.1f},{dy:.1f} px  max move {jump:5.1f} px/frame  clipped on arrival: {len(clipped)} frames")
    if dx > 1.5 or dy > 1.5: bad.append(f'label {n} not glued to its spot')
    if jump > 40: bad.append(f'label {n} jumps {jump:.0f} px')
    if clipped: bad.append(f'label {n} clipped on arrival')
    if len(onscreen) / fps < 1.0: bad.append(f'label {n} readable for under 1 s')
last = F[-1]; print(f"  last frame: {last['kmShown']} km, {last['alt']} m, day {last['day']};  max alt shown {max(int(f['alt']) for f in F)}")
if last['kmShown'] != '63.0' or last['alt'] != '1640' or max(int(f['alt']) for f in F) != 5895: bad.append('HUD end values wrong')
if any(f.get('tileErrors') for f in F): bad.append('tile errors')
print('PROBLEMS: ' + '; '.join(bad) if bad else 'OK')
