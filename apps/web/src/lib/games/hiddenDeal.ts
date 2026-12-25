// Copyright 2026 Quantag IT Solutions GmbH
// SPDX-License-Identifier: Apache-2.0

import { ed25519, ristretto255, ristretto255_hasher, x25519 } from '@noble/curves/ed25519.js';
import { sha512 } from '@noble/hashes/sha2.js';

/**
 * Cards dealt by three devices with nobody who sees them (used by lib/games/preferansTable.ts). The deck is encrypted
 * with ElGamal over ristretto255 under a key that is split among the three players, so a card opens only with a share
 * from each of them. Every player encrypts the deck anew and shuffles it, and proves that it is still the same deck;
 * every share carries a proof too.
 *
 * Nothing here knows the rules of a game or what may be opened when. Every hash starts with the name of its use and
 * the context it was given (match, deal, seat), so no proof fits anywhere else. All parts are hashed with their length.
 */
export const CARDS = 32, SEATS = 3;
/** Rounds of the shuffle proof: a false deck passes once in 2^40, and every attempt is seen. Never read from a message. */
export const ROUNDS = 40;
const P = ristretto255.Point, Fn = P.Fn;
export const G = P.BASE;
type Point = InstanceType<typeof P>;
/** An encrypted card: r·G and r·X + card. */
export interface Cipher { a: Point; b: Point }
export type Deck = Cipher[];
export type Bytes = Uint8Array;

export class Bad extends Error {}
const need = (ok: unknown, what: string): void => { if (!ok) throw new Bad(what); };
const te = new TextEncoder();
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export function cat(...parts: Bytes[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export const same = (a: Bytes, b: Bytes): boolean => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
const u32 = (n: number): Bytes => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; };
/** 64 bytes over the name of the use and the parts, each with its length in front. */
export function digest(use: string, ...parts: (Bytes | string | number)[]): Bytes {
  const all: Bytes[] = [];
  for (const p of [`capetown-deal-v1 ${use}`, ...parts]) { const b = typeof p === 'string' ? te.encode(p) : typeof p === 'number' ? u32(p) : p; all.push(u32(b.length), b); }
  return sha512(cat(...all));
}
export const hash32 = (use: string, ...parts: (Bytes | string | number)[]): Bytes => digest(use, ...parts).slice(0, 32);

// ---- numbers and points ----
const big = (b: Bytes): bigint => { let n = 0n; for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]); return n; };
/** A number below the group's order from 64 bytes: the bias is far below anything that could be seen. */
const scalar = (b64: Bytes): bigint => Fn.create(big(b64));
const nonzero = (make: () => bigint): bigint => { for (;;) { const s = make(); if (s !== 0n) return s; } };
const numOut = (n: bigint): Bytes => Fn.toBytes(n);
function numIn(b: Bytes): bigint { need(b.length === 32, 'length of a number'); const n = big(b); need(n < Fn.ORDER, 'number too large'); return n; }
/** Only the one correct writing of a point is taken, and never the neutral one. */
function pointIn(b: Bytes): Point {
  need(b.length === 32, 'length of a point');
  let p: Point; try { p = P.fromBytes(b); } catch { throw new Bad('not a point'); }
  need(!p.is0(), 'neutral point');
  return p;
}
const mul = (p: Point, n: bigint): Point => (n === 0n ? P.ZERO : p.multiply(n));
/** The quicker way, whose time depends on the number: only for checking what everybody may know. */
const fast = (p: Point, n: bigint): Point => p.multiplyUnsafe(n);
/** A nonce for a proof: from the secret, the whole statement and fresh randomness, so that one weak source alone does no harm. */
const proofNonce = (secret: bigint, statement: Bytes): bigint => nonzero(() => scalar(digest('nonce', numOut(secret), statement, random(32))));

let faces: Point[] | undefined;
/** The 32 cards as points whose relation to each other nobody knows. */
export const cardPoints = (): Point[] => (faces ??= Array.from({ length: CARDS }, (_, c) => ristretto255_hasher.hashToCurve(te.encode(`card ${c}`), { DST: 'capetown-deal-v1 card' }) as Point));

// ---- the split key ----
export interface KeyPart { x: bigint; pub: Bytes; proof: Bytes }
/** A new share of the key for one deal, with a proof that its maker knows it (so nobody can choose theirs against the others). */
export function makeKey(ctx: Bytes): KeyPart {
  const x = nonzero(() => scalar(random(64))), pub = G.multiply(x).toBytes(), k = proofNonce(x, digest('key', ctx, pub)), t = G.multiply(k).toBytes();
  const e = scalar(digest('key', ctx, pub, t));
  return { x, pub, proof: cat(t, numOut(Fn.add(k, Fn.mul(e, x)))) };
}
export function checkKey(ctx: Bytes, pub: Bytes, proof: Bytes): void {
  need(proof.length === 64, 'length of a key proof');
  const X = pointIn(pub), t = pointIn(proof.slice(0, 32)), s = numIn(proof.slice(32));
  need(fast(G, s).equals(t.add(fast(X, scalar(digest('key', ctx, pub, t.toBytes()))))), 'key proof');
}
/** The common key: a card under it opens only with all parts. */
export function joinKeys(pubs: Bytes[]): Point {
  const X = pubs.map(pointIn).reduce((a, b) => a.add(b), P.ZERO);
  need(!X.is0(), 'neutral common key');
  return X;
}
export const warm = (X: Point): Point => { X.precompute(8, false); return X; };

// ---- the deck ----
export const openDeck = (): Deck => cardPoints().map((m) => ({ a: P.ZERO, b: m }));
export const deckOut = (d: Deck): Bytes => cat(...d.flatMap((c) => [c.a.toBytes(), c.b.toBytes()]));
export const DECK_BYTES = CARDS * 64;
export function deckIn(b: Bytes): Deck {
  need(b.length === DECK_BYTES, 'length of a deck');
  return Array.from({ length: CARDS }, (_, i) => ({ a: pointIn(b.slice(i * 64, i * 64 + 32)), b: pointIn(b.slice(i * 64 + 32, i * 64 + 64)) }));
}
interface Mix { perm: number[]; r: bigint[] }
/** An order of the cards and 32 numbers out of a seed. No order is likelier than another: numbers that would favour some are thrown away. */
export function mixFrom(seed: Bytes): Mix {
  need(seed.length === 32, 'length of a seed');
  let block = new Uint8Array(0) as Bytes, at = 0, n = 0;
  const byte = () => { if (at === block.length) { block = digest('order', seed, n++); at = 0; } return block[at++]; };
  const perm = Array.from({ length: CARDS }, (_, i) => i);
  for (let i = CARDS - 1; i > 0; i--) { const m = i + 1, top = 256 - (256 % m); let v = byte(); while (v >= top) v = byte(); const j = v % m; [perm[i], perm[j]] = [perm[j], perm[i]]; }
  return { perm, r: Array.from({ length: CARDS }, (_, i) => scalar(digest('mask', seed, i))) };
}
/** Card i of the new deck is card perm[i] of the old one, encrypted anew. */
const mixed = (d: Deck, m: Mix, X: Point, by = mul): Deck => m.perm.map((p, i) => ({ a: d[p].a.add(by(G, m.r[i])), b: d[p].b.add(by(X, m.r[i])) }));

/** What a shuffler keeps to itself until its proof is given. */
export interface ShuffleSecret { seed: Bytes; rounds: Bytes[] }
export const newShuffle = (): ShuffleSecret => ({ seed: random(32), rounds: Array.from({ length: ROUNDS }, () => random(32)) });
const roundHash = (ctx: Bytes, k: number, d: Deck): Bytes => hash32('round', ctx, k, deckOut(d));
export const SHUFFLE_BYTES = DECK_BYTES + ROUNDS * 32;
/** The shuffled deck and the hashes of 40 other shuffles of the same input. */
export function shuffle(ctx: Bytes, input: Deck, X: Point, sec: ShuffleSecret): Bytes {
  need(sec.rounds.length === ROUNDS, 'rounds');
  return cat(deckOut(mixed(input, mixFrom(sec.seed), X)), ...sec.rounds.map((s, k) => roundHash(ctx, k, mixed(input, mixFrom(s), X))));
}
export const deckOfShuffle = (b: Bytes): Deck => { need(b.length === SHUFFLE_BYTES, 'length of a shuffle'); return deckIn(b.slice(0, DECK_BYTES)); };
/** Which side of each round has to be opened. It covers everything that was fixed before: both decks, all rounds, and what the players threw in. */
export function challenge(ctx: Bytes, input: Deck, said: Bytes, commits: Bytes[], nonces: Bytes[]): boolean[] {
  const h = digest('challenge', ctx, deckOut(input), said, ...commits, ...nonces);
  return Array.from({ length: ROUNDS }, (_, k) => ((h[k >> 3] >> (k & 7)) & 1) === 1);
}
const SIDE = CARDS + CARDS * 32;
/** For a 0 the way from the input to the round, for a 1 the way from the output to it; never both, which would tell the order of the cards. */
export function answer(sec: ShuffleSecret, bits: boolean[]): Bytes {
  const m = mixFrom(sec.seed), back: number[] = []; m.perm.forEach((p, i) => { back[p] = i; });
  return cat(...bits.map((bit, k) => {
    if (!bit) return sec.rounds[k];
    const t = mixFrom(sec.rounds[k]), q = t.perm.map((p) => back[p]);
    return cat(Uint8Array.from(q), ...t.r.map((r, i) => numOut(Fn.sub(r, m.r[q[i]]))));
  }));
}
export const answerBytes = (bits: boolean[]): number => bits.reduce((n, b) => n + (b ? SIDE : 32), 0);
/** Checks a shuffle by making every round again. */
export function checkShuffle(ctx: Bytes, input: Deck, said: Bytes, bits: boolean[], ans: Bytes, X: Point): void {
  const out = deckOfShuffle(said);
  need(bits.length === ROUNDS && ans.length === answerBytes(bits), 'length of an answer');
  let o = 0;
  bits.forEach((bit, k) => {
    let round: Deck;
    if (!bit) { round = mixed(input, mixFrom(ans.slice(o, o + 32)), X, fast); o += 32; }
    else {
      const perm = [...ans.slice(o, o + CARDS)], r: bigint[] = [];
      need(new Set(perm).size === CARDS && perm.every((p) => p < CARDS), 'not an order');
      for (let i = 0; i < CARDS; i++) r.push(numIn(ans.slice(o + CARDS + i * 32, o + CARDS + i * 32 + 32)));
      round = mixed(out, { perm, r }, X, fast); o += SIDE;
    }
    need(same(roundHash(ctx, k, round), said.slice(DECK_BYTES + k * 32, DECK_BYTES + k * 32 + 32)), 'shuffle proof');
  });
}

// ---- opening a card ----
export const SHARE_BYTES = 96;
const shareSays = (ctx: Bytes, pub: Bytes, deck: Bytes, pos: number, c: Cipher, d: Bytes, t1: Bytes, t2: Bytes) => digest('share', ctx, pub, deck, pos, G.toBytes(), c.a.toBytes(), d, t1, t2);
/** This player's part of the card at `pos`, with the proof that it was made with the key named at the start. `deck` is the hash of the final deck. */
export function makeShare(ctx: Bytes, key: KeyPart, deck: Bytes, pos: number, c: Cipher): Bytes {
  const d = mul(c.a, key.x).toBytes(), k = proofNonce(key.x, digest('share', ctx, key.pub, deck, pos, c.a.toBytes(), d)), t1 = mul(G, k).toBytes(), t2 = mul(c.a, k).toBytes();
  const e = scalar(shareSays(ctx, key.pub, deck, pos, c, d, t1, t2));
  return cat(d, numOut(e), numOut(Fn.add(k, Fn.mul(e, key.x))));
}
export function checkShare(ctx: Bytes, pub: Bytes, deck: Bytes, pos: number, c: Cipher, share: Bytes): void {
  need(share.length === SHARE_BYTES, 'length of a share');
  const X = pointIn(pub), d = pointIn(share.slice(0, 32)), e = numIn(share.slice(32, 64)), s = numIn(share.slice(64));
  const t1 = fast(G, s).subtract(fast(X, e)), t2 = fast(c.a, s).subtract(fast(d, e));
  need(scalar(shareSays(ctx, pub, deck, pos, c, d.toBytes(), t1.toBytes(), t2.toBytes())) === e, 'share proof');
}
/** The card, from the checked shares of all three. */
export function openCard(c: Cipher, shares: Bytes[]): number {
  need(shares.length === SEATS, 'shares');
  const m = shares.reduce((p, s) => p.subtract(pointIn(s.slice(0, 32))), c.b), i = cardPoints().findIndex((q) => q.equals(m));
  need(i >= 0, 'no such card');
  return i;
}

// ---- the players' keys for a match ----
export interface MatchKeys { sign: Bytes; box: Bytes }
export const newMatchKeys = (): MatchKeys => ({ sign: random(32), box: random(32) });
/** The public half, 64 bytes: to sign with, to seal to. */
export const matchPub = (k: MatchKeys): Bytes => cat(ed25519.getPublicKey(k.sign), x25519.getPublicKey(k.box));
export const signed = (k: MatchKeys, what: Bytes): Bytes => ed25519.sign(what, k.sign);
export const signatureOk = (pub: Bytes, what: Bytes, sig: Bytes): boolean => { try { return ed25519.verify(sig, what, pub.slice(0, 32), { zip215: false }); } catch { return false; } };

/** Seals something to one player. The key is made for this one message: `ctx` holds match, deal, step, sender and receiver. */
async function boxKey(mine: Bytes, theirs: Bytes, ctx: Bytes, from: Bytes, to: Bytes): Promise<CryptoKey> {
  let z: Bytes; try { z = x25519.getSharedSecret(mine, theirs); } catch { throw new Bad('sealing key'); }
  need(z.some((b) => b !== 0), 'sealing key');
  const base = await crypto.subtle.importKey('raw', z as Uint8Array<ArrayBuffer>, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: digest('seal', ctx, from, to) as Uint8Array<ArrayBuffer> }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function sealTo(k: MatchKeys, pub: Bytes, ctx: Bytes, data: Bytes): Promise<Bytes> {
  const key = await boxKey(k.box, pub.slice(32), ctx, x25519.getPublicKey(k.box), pub.slice(32)), iv = random(12);
  return cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as Uint8Array<ArrayBuffer>, additionalData: digest('seal head', ctx) as Uint8Array<ArrayBuffer> }, key, data as Uint8Array<ArrayBuffer>)));
}
export async function unseal(k: MatchKeys, pub: Bytes, ctx: Bytes, box: Bytes): Promise<Bytes> {
  const key = await boxKey(k.box, pub.slice(32), ctx, pub.slice(32), x25519.getPublicKey(k.box));
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.slice(0, 12) as Uint8Array<ArrayBuffer>, additionalData: digest('seal head', ctx) as Uint8Array<ArrayBuffer> }, key, box.slice(12) as Uint8Array<ArrayBuffer>)); } catch { throw new Bad('sealed part'); }
}
