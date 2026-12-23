"""height.png read by a decoder that shares nothing with the planner. Python 3, standard library only.

    node tools/export.mjs --out /tmp/above-ambient/rb --samples /tmp/above-ambient/rb/samples.json
    python3 tests/readback.py /tmp/above-ambient/rb /tmp/above-ambient/rb/samples.json

The folder defaults to world/export/. Exit code 1 if anything fails.
"""
import json, os, struct, sys, zlib


def decode(path):
    """-> (width, height, bit depth, colour type, list of rows of 16-bit values)"""
    data = open(path, 'rb').read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    at, head, packed = 8, None, b''
    while at < len(data):
        size, name = struct.unpack('>I4s', data[at:at + 8])
        body = data[at + 8:at + 8 + size]
        assert zlib.crc32(name + body) == struct.unpack('>I', data[at + 8 + size:at + 12 + size])[0], f'bad CRC in {name}'
        if name == b'IHDR': head = struct.unpack('>IIBBBBB', body)
        if name == b'IDAT': packed += body
        at += 12 + size
    width, height, depth, colour, _, _, interlace = head
    assert (depth, colour, interlace) == (16, 0, 0), f'{depth}-bit, colour type {colour}, interlace {interlace}: not plain 16-bit grey'
    raw, line = zlib.decompress(packed), width * 2
    assert len(raw) == (line + 1) * height, 'wrong amount of pixel data'
    rows, up = [], bytes(line)
    for y in range(height):
        kind, row = raw[y * (line + 1)], bytearray(raw[y * (line + 1) + 1:(y + 1) * (line + 1)])
        if kind == 1:
            for i in range(2, line): row[i] = (row[i] + row[i - 2]) & 255
        elif kind == 2:
            for i in range(line): row[i] = (row[i] + up[i]) & 255
        elif kind == 3:
            for i in range(line): row[i] = (row[i] + ((row[i - 2] if i > 1 else 0) + up[i]) // 2) & 255
        elif kind == 4:
            for i in range(line):
                a, b, c = (row[i - 2], up[i], up[i - 2]) if i > 1 else (0, up[i], 0)
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                row[i] = (row[i] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        else: assert kind == 0, f'filter {kind}'
        rows.append(struct.unpack(f'>{width}H', row))
        up = row
    return width, height, depth, colour, rows


def inside(polygon, x, y):
    odd = False
    for (x1, y1), (x2, y2) in zip(polygon, polygon[1:] + polygon[:1]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1): odd = not odd
    return odd


failed = 0
def check(ok, text):
    global failed
    failed += not ok
    print('ok  ' if ok else 'FAIL', text)


folder = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'world', 'export')
world = json.load(open(os.path.join(folder, 'world.json'), encoding='utf-8'))
width, height, depth, colour, rows = decode(os.path.join(folder, world['height']['file']))
check((width, height) == (2017, 2017), f'{width} x {height}, {depth}-bit grey')
metres = lambda column, row: rows[row][column] / 65535 * 1500 - 60
# first row north, first column west
ground = lambda x, y: metres(round((x + 4032) / 4), round((4032 - y) / 4))

for s in world['sites']:
    check(abs(ground(s['x'], s['y']) - s['z']) < 0.03, f"site {s['id']}: {ground(s['x'], s['y']):.2f} m, world.json says {s['z']}")
for w in world['water']:
    if w['kind'] not in ('lake', 'sea'): continue
    xs, ys = [p[0] for p in w['polygon']], [p[1] for p in w['polygon']]
    spots = [(x, y) for x in range(-4032, 4033, 32) for y in range(-4032, 4033, 32) if min(xs) < x < max(xs) and min(ys) < y < max(ys) and inside(w['polygon'], x, y)]
    under = sum(ground(x, y) < w['surface_m'] for x, y in spots)
    # islands and stacks may stand out of the water
    check(under > 0.9 * len(spots) > 0, f"{w['kind']} {w['id']}: bed below its surface at {under} of {len(spots)} points, deepest {w['surface_m'] - min(ground(x, y) for x, y in spots):.1f} m")
seas = [w['polygon'] for w in world['water'] if w['kind'] == 'sea']
if seas:                                                  # along every edge the ground lies below the sea where world.json draws sea, and only there
    edges = {'north': lambda i: (i, 0), 'east': lambda i: (2016, i), 'south': lambda i: (i, 2016), 'west': lambda i: (0, i)}
    drawn, agree = {}, {}
    for side, at in edges.items():
        spots = [at(i) for i in range(0, 2017, 8)]; sea = [any(inside(p, max(-4031, min(4031, c * 4 - 4032)), max(-4031, min(4031, 4032 - r * 4))) for p in seas) for c, r in spots]
        drawn[side] = sum(sea) / len(sea); agree[side] = sum((metres(c, r) < 0) == s for (c, r), s in zip(spots, sea)) / len(sea)
    check(min(agree.values()) > 0.95, 'sea along the edges, drawn and by height: ' + ', '.join(f'{s} {drawn[s]:.0%} ({agree[s]:.0%} agree)' for s in edges))

if len(sys.argv) > 2:
    points = json.load(open(sys.argv[2], encoding='utf-8'))['points']
    worst = max(abs(metres(c, r) - z) for c, r, z in points)
    check(worst < 0.03, f'{len(points)} heights against the generator: worst difference {worst * 100:.3f} cm (3 cm allowed)')
    turned = {'upside down': lambda c, r: (c, 2016 - r), 'mirrored': lambda c, r: (2016 - c, r), 'rows as columns': lambda c, r: (r, c)}
    for how, f in turned.items():
        off = sum(abs(metres(*f(c, r)) - z) for c, r, z in points) / len(points)
        check(off > 10, f'read {how}, the same points would be {off:.0f} m off on average')
else: print('note no sample file given: heights not compared with the generator')
print('PASS' if not failed else f'FAIL: {failed}')
sys.exit(1 if failed else 0)
