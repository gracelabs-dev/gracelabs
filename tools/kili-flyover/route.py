# Build a graph from OSM relation way geometries and route through the Machame itinerary.
# Usage: python3 route.py data/relations.json data/track.json
import json, math, sys, heapq
r = json.load(open(sys.argv[1]))
def dist(a, b):
    k = 111320; return math.hypot((a[0]-b[0])*k*math.cos(math.radians(a[1])), (a[1]-b[1])*k)
G = {}
for rel in r['elements']:
    for m in rel['members']:
        if m['type'] != 'way': continue
        pts = [(round(p['lon'], 7), round(p['lat'], 7)) for p in m['geometry']]
        for a, b in zip(pts, pts[1:]):
            w = dist(a, b); G.setdefault(a, {})[b] = w; G.setdefault(b, {})[a] = w
nodes = list(G)
# join near-touching ends (<40 m) so small mapping gaps don't break the graph
deg1 = [n for n in nodes if len(G[n]) == 1]
for i, a in enumerate(deg1):
    for b in nodes:
        if a != b and b not in G[a] and dist(a, b) < 40:
            G[a][b] = G[b][a] = dist(a, b)
WAY = [  # (name, lon, lat, altitude per organiser deck, day ends here?)
    ('Machame Gate', 37.2392, -3.1735, 1800, 0),
    ('Machame Camp', 37.2664, -3.0955, 2835, 1),
    ('Shira Cave Camp', 37.2763, -3.0668, 3840, 2),
    ('Lava Tower', 37.3266, -3.0684, 4630, 0),
    ('Barranco Camp', 37.3296, -3.0952, 3960, 3),
    ('Karanga Camp', 37.3550, -3.1127, 4035, 4),
    ('Barafu Camp', 37.3786, -3.0999, 4640, 5),
    ('Stella Point', 37.3626, -3.0782, 5745, 0),
    ('Uhuru Peak', 37.3540, -3.0764, 5895, 6),
    ('Barafu Camp', 37.3786, -3.0999, 4640, 0),
    ('Millennium Camp', 37.3721, -3.1324, 3810, 0),
    ('Mweka Camp', 37.3671, -3.1569, 3100, 6),
    ('Mweka Gate', 37.3416, -3.2195, 1640, 7),
]
def snap(lon, lat):
    n = min(nodes, key=lambda n: dist(n, (lon, lat))); return n, dist(n, (lon, lat))
def sp(s, t):
    D = {s: 0}; P = {}; q = [(0, s)]
    while q:
        c, u = heapq.heappop(q)
        if u == t: break
        if c > D[u]: continue
        for v, w in G[u].items():
            if c + w < D.get(v, 1e18): D[v] = c + w; P[v] = u; heapq.heappush(q, (c + w, v))
    if t not in D: return None
    path = [t]
    while path[-1] != s: path.append(P[path[-1]])
    return path[::-1]
track, stops = [], []
prev = None
for name, lon, lat, alt, day in WAY:
    n, off = snap(lon, lat); print(f'{name:16} snap {off:6.0f} m', file=sys.stderr)
    if prev is not None:
        p = sp(prev, n)
        if p is None: print('  NO PATH to', name, file=sys.stderr); p = [prev, n]
        track += p[1:]
    else: track = [n]
    stops.append({'name': name, 'alt': alt, 'day': day, 'i': len(track) - 1, 'lon': n[0], 'lat': n[1]})
    prev = n
km = [0]
for a, b in zip(track, track[1:]): km.append(km[-1] + dist(a, b) / 1000)
for s in stops: s['km'] = round(km[s['i']], 2)
print('total km', round(km[-1], 1), 'points', len(track), file=sys.stderr)
for s in stops: print(f"  {s['name']:16} km {s['km']:5.1f}", file=sys.stderr)
json.dump({'track': track, 'km': [round(k, 3) for k in km], 'stops': stops}, open(sys.argv[2], 'w'))
