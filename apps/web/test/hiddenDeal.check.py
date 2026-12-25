#!/usr/bin/env python3
# Copyright 2026 Quantag IT Solutions GmbH
# SPDX-License-Identifier: Apache-2.0
"""A second checker for the hidden deal, written from the design and the RFCs (9496 for ristretto255, 9380 for
hashing to it) and sharing no code with src/lib/games/hiddenDeal.ts. It checks the fixed example in
hiddenDeal.vector.json: the common key, one shuffle with its forty rounds, three shares and the card they open.
Slow and plain on purpose.   python3 test/hiddenDeal.check.py"""
import base64, hashlib, json, os, sys

p = 2**255 - 19
L = 2**252 + 27742317777372353535851937790883648493
d = -121665 * pow(121666, -1, p) % p
SQRT_M1 = pow(2, (p - 1) // 4, p)
neg = lambda x: x % p & 1
cabs = lambda x: (p - x) % p if neg(x) else x % p


def ratio(u, v):
    r = u * pow(v, 3, p) * pow(u * pow(v, 7, p), (p - 5) // 8, p) % p
    c = v * r * r % p
    ok, flip, flip_i = c == u % p, c == -u % p, c == -u * SQRT_M1 % p
    if flip or flip_i:
        r = r * SQRT_M1 % p
    return ok or flip, cabs(r)


INV_A_D = ratio(1, (-1 - d) % p)[1]
SQRT_AD = 25063068953384623474111414158702152701244531502492656460079210482610430750235  # RFC 9496, the odd root
assert SQRT_AD * SQRT_AD % p == (-d - 1) % p
ZERO = (0, 1, 1, 0)


def add(a, b):
    A, B = (a[1] - a[0]) * (b[1] - b[0]) % p, (a[1] + a[0]) * (b[1] + b[0]) % p
    C, D = 2 * a[3] * b[3] * d % p, 2 * a[2] * b[2] % p
    E, F, G, H = B - A, D - C, D + C, B + A
    return (E * F % p, G * H % p, F * G % p, E * H % p)


def mul(n, a):
    r = ZERO
    while n:
        if n & 1:
            r = add(r, a)
        a = add(a, a)
        n >>= 1
    return r


minus = lambda a: (-a[0] % p, a[1], a[2], -a[3] % p)
equal = lambda a, b: (a[0] * b[1] - a[1] * b[0]) % p == 0 or (a[1] * b[1] - a[0] * b[0]) % p == 0


def decode(b):
    s = int.from_bytes(b, 'little')
    assert len(b) == 32 and s < p and not neg(s), 'encoding'
    ss = s * s % p
    u1, u2 = (1 - ss) % p, (1 + ss) % p
    u2s = u2 * u2 % p
    v = (-(d * u1 * u1) - u2s) % p
    ok, i = ratio(1, v * u2s % p)
    dx = i * u2 % p
    dy = i * dx * v % p
    x = cabs(2 * s * dx % p)
    y = u1 * dy % p
    t = x * y % p
    assert ok and not neg(t) and y, 'not a point'
    return (x, y, 1, t)


def encode(P):
    x0, y0, z0, t0 = P
    u1, u2 = (z0 + y0) * (z0 - y0) % p, x0 * y0 % p
    i = ratio(1, u1 * u2 * u2 % p)[1]
    d1, d2 = i * u1 % p, i * u2 % p
    zi = d1 * d2 * t0 % p
    if neg(t0 * zi % p):
        x, y, di = y0 * SQRT_M1 % p, x0 * SQRT_M1 % p, d1 * INV_A_D % p
    else:
        x, y, di = x0, y0, d2
    if neg(x * zi % p):
        y = -y % p
    return cabs(di * (z0 - y) % p).to_bytes(32, 'little')


def elligator(t):
    r = SQRT_M1 * t * t % p
    u = (r + 1) * (1 - d * d) % p
    v = (-1 - r * d) * (r + d) % p
    ok, s = ratio(u, v)
    c = -1
    if not ok:
        s, c = -cabs(s * t % p) % p, r
    N = (c * (r - 1) * (d - 1) ** 2 - v) % p
    w0, w1, w2, w3 = 2 * s * v % p, N * SQRT_AD % p, (1 - s * s) % p, (1 + s * s) % p
    return (w0 * w3 % p, w2 * w1 % p, w1 * w3 % p, w0 * w2 % p)


def to_group(msg, dst):
    dst += bytes([len(dst)])
    b0 = hashlib.sha512(bytes(128) + msg + b'\x00\x40\x00' + dst).digest()
    u = hashlib.sha512(b0 + b'\x01' + dst).digest()
    f = lambda b: (int.from_bytes(b, 'little') & (2**255 - 1)) % p
    return add(elligator(f(u[:32])), elligator(f(u[32:])))


def digest(use, *parts):
    out = b''
    for x in (f'capetown-deal-v1 {use}', *parts):
        x = x.encode() if isinstance(x, str) else x.to_bytes(4, 'big') if isinstance(x, int) else x
        out += len(x).to_bytes(4, 'big') + x
    return hashlib.sha512(out).digest()


num = lambda b: int.from_bytes(b, 'little')
scalar = lambda b: num(b) % L
G = decode(bytes.fromhex('e2f2ae0a6abc4e71a884a961c500515f58e30b6aa582dd8db6a65945e08d2d76'))
CARDS = [to_group(f'card {c}'.encode(), b'capetown-deal-v1 card') for c in range(32)]


def mix(seed):
    perm, block, at, n = list(range(32)), b'', 0, 0
    for i in range(31, 0, -1):
        while True:
            if at == len(block):
                block, at, n = digest('order', seed, n), 0, n + 1
            v = block[at]
            at += 1
            if v < 256 - 256 % (i + 1):
                break
        j = v % (i + 1)
        perm[i], perm[j] = perm[j], perm[i]
    return perm, [scalar(digest('mask', seed, i)) for i in range(32)]


def table(P):  # the powers of two of a point used often
    out = [P]
    for _ in range(252):
        out.append(add(out[-1], out[-1]))
    return out


def tmul(n, T):
    r, i = ZERO, 0
    while n:
        if n & 1:
            r = add(r, T[i])
        n >>= 1
        i += 1
    return r


def main():
    v = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'hiddenDeal.vector.json')))
    un = lambda s: base64.b64decode(s)
    ctx, said, ans, deck_id = un(v['ctx']), un(v['said']), un(v['answer']), un(v['deckId'])
    pubs = [un(x) for x in v['pubs']]
    for pub, proof in zip(pubs, map(un, v['proofs'])):
        e = scalar(digest('key', ctx, pub, proof[:32]))
        assert num(proof[32:]) < L and equal(mul(num(proof[32:]), G), add(decode(proof[:32]), mul(e, decode(pub)))), 'key proof'
    X = add(add(decode(pubs[0]), decode(pubs[1])), decode(pubs[2]))
    TG, TX = table(G), table(X)
    read = lambda b: [(decode(b[i * 64:i * 64 + 32]), decode(b[i * 64 + 32:i * 64 + 64])) for i in range(32)]
    write = lambda k: b''.join(encode(a) + encode(b) for a, b in k)
    mixed = lambda k, perm, r: [(add(k[q][0], tmul(r[i], TG)), add(k[q][1], tmul(r[i], TX))) for i, q in enumerate(perm)]
    start, out = [(ZERO, c) for c in CARDS], read(said[:2048])
    h = digest('challenge', ctx, write(start), said, *map(un, v['commits']), *map(un, v['nonces']))
    o = 0
    for k in range(40):
        if h[k >> 3] >> (k & 7) & 1:
            perm, r = list(ans[o:o + 32]), [num(ans[o + 32 + i * 32:o + 64 + i * 32]) for i in range(32)]
            assert sorted(perm) == list(range(32)) and max(r) < L
            o, rnd = o + 1056, mixed(out, perm, r)
        else:
            rnd, o = mixed(start, *mix(ans[o:o + 32])), o + 32
        assert digest('round', ctx, k, write(rnd))[:32] == said[2048 + k * 32:2080 + k * 32], f'round {k}'
    assert o == len(ans)
    at, (a, b) = v['at'], out[v['at']]
    for pub, s in zip(pubs, map(un, v['shares'])):
        D, e, z = decode(s[:32]), num(s[32:64]), num(s[64:])
        t1, t2 = add(mul(z, G), minus(mul(e, decode(pub)))), add(mul(z, a), minus(mul(e, D)))
        assert e < L and z < L and e == scalar(digest('share', ctx, pub, deck_id, at, encode(G), encode(a), s[:32], encode(t1), encode(t2))), 'share proof'
        b = add(b, minus(D))
    assert [c for c in range(32) if equal(b, CARDS[c])] == [v['card']], 'card'
    print('the example holds')


if __name__ == '__main__':
    sys.exit(main())
