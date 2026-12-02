# Sample terrarium DEM tiles (AWS open data) along the track -> adds 'ele' per point.
import json, math, sys, os, io, urllib.request
from PIL import Image
Z = 13
T = json.load(open(sys.argv[1]))
cache = {}
def tile(x, y):
    if (x, y) not in cache:
        p = f'data/dem/{Z}_{x}_{y}.png'
        if not os.path.exists(p):
            os.makedirs('data/dem', exist_ok=True)
            u = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'
            open(p, 'wb').write(urllib.request.urlopen(u, timeout=30).read())
        cache[(x, y)] = Image.open(p).convert('RGB')
    return cache[(x, y)]
def ele(lon, lat):
    n = 2 ** Z
    fx = (lon + 180) / 360 * n
    fy = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2 * n
    x, y = int(fx), int(fy); px, py = int((fx - x) * 256), int((fy - y) * 256)
    r, g, b = tile(x, y).getpixel((px, py))
    return r * 256 + g + b / 256 - 32768
T['ele'] = [round(ele(lon, lat)) for lon, lat in T['track']]
json.dump(T, open(sys.argv[1], 'w'))
for s in T['stops']: print(f"{s['name']:16} deck {s['alt']:5}  dem {T['ele'][s['i']]:5}")
print('max', max(T['ele']), 'min', min(T['ele']))
