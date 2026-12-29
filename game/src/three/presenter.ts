import * as THREE from 'three';
import type { HandState, LogEvent } from '../engine/core.js';
import { sortTiles } from '../engine/tiles.js';
import { FLAT_DOWN, OWN_Z, TD, layout, ownPose, type Pose, type VState } from './layout.js';
import type { Stage } from './stage.js';
import { Table } from './table.js';
import { Effects } from './effects.js';
import { Clock, ease, type Ease } from './tween.js';

export type StampKind = 'chi' | 'pong' | 'kong' | 'ankan' | 'kakan' | 'flower' | 'ron' | 'zimo' | 'robkong' | 'draw_game';
export type SfxName = 'shuffle' | 'wall' | 'dice' | 'deal' | 'sort' | 'pick' | 'draw' | 'discard' | 'lift' | 'chi' | 'pong' | 'kong' | 'ankan' | 'flower' | 'ron' | 'zimo' | 'robkong' | 'draw_game' | 'coin';

/** 动画过程中需要声音、字幕配合的时刻，由外部实现 */
export interface ShowHooks {
  /** pan：-1 左 … 1 右 */
  sfx(name: SfxName, pan?: number, gain?: number): void;
  /** 某家打出一张牌（报牌名） */
  discard(seat: number, uid: number): void;
  /** 吃碰杠胡补花的大字与人声 */
  stamp(kind: StampKind, seat: number): void;
  /** 桌面信息变化（剩牌、轮到谁） */
  table(v: VState): void;
}

const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
const PAN = [0, 0.7, 0, -0.7];
const hash = (n: number, k: number) => { const v = Math.sin(n * 91.7 + k * 47.3) * 24634.6345; return v - Math.floor(v); };

export class Presenter {
  readonly fx = new Effects();
  v: VState;
  /** 点一下屏幕可跳过洗牌发牌动画 */
  skippable = false;
  private readonly token = new Int32Array(144);
  private lastDiscard = -1;
  private salt = 1;

  constructor(readonly stage: Stage, readonly clock: Clock, private readonly hooks: ShowHooks) {
    stage.tableScene.add(this.fx.group);
    this.fx.onCoin = () => { if (Math.random() < 0.4) hooks.sfx('coin', (Math.random() - 0.5) * 0.6, 0.35); };
    this.v = { seats: [0, 1, 2, 3].map(() => ({ hand: [], drawn: null, melds: [], flowers: [], river: [], open: false })), wall: Array.from({ length: 144 }, (_, i) => i), front: 0, back: 0, dealer: 0, offset: 0, floating: null, lifted: null, upright: true };
    this.snap();
  }

  // —— 基本动作 ——
  private go(uid: number, end: Pose, dur: number, o: { arc?: number; delay?: number; ease?: Ease; via?: Pose; hold?: number } = {}): Promise<void> {
    const t = this.stage.tiles, cur = t.poses[uid], a = { p: cur.p.clone(), q: cur.q.clone(), s: cur.s }, id = ++this.token[uid];
    const put = (p: THREE.Vector3, q: THREE.Quaternion, s: number) => { if (this.token[uid] !== id) return; cur.p.copy(p); cur.q.copy(q); cur.s = s; t.dirty = t.moved = true; };
    const p = new THREE.Vector3(), q = new THREE.Quaternion(); cur.face = end.face;
    const via = o.via;
    if (!via) return this.clock.run(dur, (k) => { p.lerpVectors(a.p, end.p, k); p.y += Math.sin(Math.min(1, Math.max(0, k)) * Math.PI) * (o.arc ?? 0); q.slerpQuaternions(a.q, end.q, Math.min(1, k)); put(p, q, a.s + (end.s - a.s) * k); }, o.ease ?? ease.inOut, o.delay ?? 0);
    // 先举到眼前停一停，让人看清，再放到桌上
    const up = dur * 0.46, down = dur * 0.54;
    return this.clock.run(up, (k) => { p.lerpVectors(a.p, via.p, k); q.slerpQuaternions(a.q, via.q, k); put(p, q, a.s + (via.s - a.s) * k); }, ease.out, o.delay ?? 0)
      .then(() => this.clock.wait(o.hold ?? 0))
      .then(() => this.clock.run(down, (k) => { p.lerpVectors(via.p, end.p, k); q.slerpQuaternions(via.q, end.q, Math.min(1, k * 1.25)); put(p, q, via.s + (end.s - via.s) * k); }, ease.in));
  }

  /** 其余的牌平滑归位 */
  private settle(dur = 0.26, skip?: ReadonlySet<number>, arc = 0): Promise<unknown> {
    const jobs: Promise<void>[] = [], poses = this.stage.tiles.poses;
    for (const [uid, p] of layout(this.v)) {
      if (skip?.has(uid)) continue;
      const c = poses[uid]; if (c.p.distanceToSquared(p.p) < 1e-6 && Math.abs(c.q.dot(p.q)) > 0.99999 && Math.abs(c.s - p.s) < 1e-4) continue;
      jobs.push(this.go(uid, p, dur, { arc, ease: ease.out }));
    }
    return Promise.all(jobs);
  }

  /** 立即把所有牌放到应在的位置 */
  snap(): void {
    for (const [uid, p] of layout(this.v)) { this.token[uid]++; this.stage.tiles.setPose(uid, p); }
  }

  private look(uid: number, k: 'glow' | 'match' | 'dim', to: number): void { const l = this.stage.tiles.looks[uid]; if (l[k] !== to) { l[k] = to; this.stage.tiles.dirty = true; } }
  clearLooks(): void { for (let u = 0; u < 144; u++) { this.look(u, 'glow', 0); this.look(u, 'match', 0); this.look(u, 'dim', 0); } }
  setGlow(uid: number, k: number): void { this.look(uid, 'glow', k); }
  /** 桌面上看得见的同类牌亮起蓝边，提醒「这张外面已经出了几张」 */
  setMatch(type: number | null): void {
    const vis = new Set<number>(); for (const s of this.v.seats) { s.river.forEach((u) => vis.add(u)); s.melds.forEach((m) => m.uids.forEach((u) => vis.add(u))); }
    for (let u = 0; u < 136; u++) this.look(u, 'match', type !== null && vis.has(u) && Math.floor(u / 4) === type ? 1 : 0);
  }

  /** 从引擎状态直接重建画面（续局、悔棋） */
  async sync(h: HandState, animate: boolean): Promise<void> {
    this.salt = h.seed % 977;
    const v = this.v; v.wall = [...h.wall]; v.front = h.wallStart; v.back = h.wall.length - h.wallEnd; v.dealer = h.dealerSeat; v.offset = h.opening?.offset ?? 0; v.lifted = v.floating = null;
    h.players.forEach((p, s) => {
      const st = v.seats[s], turn = h.phase === 'playing' && h.turnPhase === 'discard' && h.currentTurn === s;
      st.drawn = turn && h.lastDrawnUid !== null && p.hand.includes(h.lastDrawnUid) ? h.lastDrawnUid : null;
      const rest = p.hand.filter((u) => u !== st.drawn); st.hand = s === 0 ? sortTiles(rest) : rest.sort((a, b) => hash(a, this.salt) - hash(b, this.salt));
      st.melds = p.melds.map((m) => ({ kind: m.kind, uids: [...m.uids] })); st.flowers = [...p.flowers]; st.river = p.discards.filter((d) => !d.claimed).map((d) => d.uid); st.open = false;
    });
    this.clearLooks(); this.fx.clear(); this.lastDiscard = -1; if (h.lastDiscard && !h.lastDiscard.isKakan) this.markLast(h.lastDiscard.uid);
    this.refreshPlate(h.roundWind);
    if (animate) { this.hooks.sfx('sort'); await this.settle(0.45, undefined, 0.6); } else this.snap();
    this.hooks.table(v);
  }

  private round = 0; trad = false;
  refreshPlate(round = this.round): void { this.round = round; this.stage.table.plate.draw(this.v.dealer, round, this.v.wall.length - this.v.front - this.v.back, this.trad); }
  private markLast(uid: number | null): void { if (this.lastDiscard >= 0) this.look(this.lastDiscard, 'glow', 0); this.lastDiscard = uid ?? -1; if (uid !== null) this.look(uid, 'glow', 1); }

  private removeFromHand(seat: number, uids: number[]): void {
    const st = this.v.seats[seat];
    st.hand = st.hand.filter((u) => !uids.includes(u)); if (st.drawn !== null && uids.includes(st.drawn)) st.drawn = null;
  }
  /** 把刚摸的牌插进手牌 */
  private absorb(seat: number): void {
    const st = this.v.seats[seat]; if (st.drawn === null) return;
    if (seat === 0) st.hand = sortTiles([...st.hand, st.drawn]); else st.hand.splice(Math.floor(hash(st.drawn, this.salt + st.river.length) * (st.hand.length + 1)), 0, st.drawn);
    st.drawn = null;
  }

  // —— 按引擎日志逐条演出 ——
  async play(events: LogEvent[], h: HandState): Promise<void> {
    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      switch (e.type) {
        case 'deal': {
          const flowers: LogEvent[] = []; let j = i + 1; while (j < events.length && (events[j].type === 'flower' || events[j].type === 'replace')) flowers.push(events[j++]);
          i = j - 1; await this.deal(h, flowers); break;
        }
        case 'draw': await this.draw(e.seat, e.uid, false); break;
        case 'replace': await this.draw(e.seat, e.uid, true); break;
        case 'flower': await this.flower(e.seat, e.uid, e.source); break;
        case 'discard': await this.discard(e.seat, e.uid); break;
        case 'chi': case 'pong': case 'kong': await this.claim(e.type, e.seat, e.from, e.uids, e.called); break;
        case 'ankan': await this.ankan(e.seat, e.uids); break;
        case 'kakan': await this.kakan(e.seat, e.uid); break;
        case 'zimo': case 'ron': { const all = events.slice(i).filter((x): x is Extract<LogEvent, { type: 'zimo' | 'ron' }> => x.type === 'zimo' || x.type === 'ron'); i += all.length - 1; await this.win(all); break; }
        case 'draw_game': this.hooks.sfx('draw_game'); this.hooks.stamp('draw_game', 0); await this.clock.wait(1.5); break;
      }
      this.hooks.table(this.v);
    }
  }

  private tablePos(seat: number, d: number, y = 0): THREE.Vector3 { return new THREE.Vector3(0, y, d).applyAxisAngle(Y, (seat * Math.PI) / 2); }

  async shuffle(h: HandState): Promise<void> {
    // 洗牌：144 张牌扣在桌上打转，再码成四面牌墙
    const v = this.v; this.salt = h.seed % 977; this.clearLooks(); this.lastDiscard = -1; this.fx.clear();
    v.seats.forEach((s) => { s.hand = []; s.drawn = null; s.melds = []; s.flowers = []; s.river = []; s.open = false; });
    v.wall = [...h.wall]; v.front = v.back = 0; v.dealer = h.dealerSeat; v.offset = h.opening?.offset ?? 0; v.lifted = v.floating = null; this.refreshPlate(h.roundWind); this.hooks.table(v);
    const t = this.stage.tiles, base = Array.from({ length: 144 }, (_, u) => { const r = 4.3 + Math.sqrt(hash(u, 3 + this.salt)) * 5.2, a = hash(u, 5 + this.salt) * 6.283; return { r, a, spin: hash(u, 7) * 6.283, w: 0.7 + hash(u, 9) * 0.9, y: TD / 2 + (hash(u, 11) < 0.3 ? TD : 0) }; });
    const at = (u: number, k: number): Pose => { const b = base[u], a = b.a + k * 2.6 * b.w, r = b.r + Math.sin(k * 9 + b.spin) * 0.7; return { p: new THREE.Vector3(Math.cos(a) * r, b.y, Math.sin(a) * r), q: new THREE.Quaternion().setFromAxisAngle(Y, b.spin + k * 3 * b.w).multiply(FLAT_DOWN), s: 1, face: false }; };
    this.hooks.sfx('shuffle');
    await Promise.all(base.map((_, u) => this.go(u, at(u, 0), 0.4, { arc: 0.8, delay: hash(u, 2) * 0.12 })));
    const ids = base.map((_, u) => ++this.token[u]);
    await this.clock.run(1.25, (k) => { for (let u = 0; u < 144; u++) if (this.token[u] === ids[u]) t.setPose(u, at(u, k)); }, ease.linear);
    this.hooks.sfx('wall');
    const target = layout(v); await Promise.all(v.wall.map((u, i) => this.go(u, target.get(u)!, 0.42, { arc: 0.9, delay: ((i + v.offset) % 36) * 0.009, ease: ease.out })));
  }

  async rollDice(n: number[]): Promise<void> {
    this.hooks.sfx('dice');
    const D = this.stage.table.dice, a0 = Math.random() * 6;
    await Promise.all(D.map((d, i) => {
      const end = Table.diceQuat(n[i], 0.4 + i * 1.3), ex = (i - 1) * 1.25, ez = [0.35, -0.4, 0.3][i], ax = new THREE.Vector3(Math.cos(a0 + i), 0.3, Math.sin(a0 + i)).normalize(), q = new THREE.Quaternion(); d.visible = true;
      return this.clock.run(0.95, (k) => { const h = Math.abs(Math.cos(k * Math.PI * 2.5)) * (1 - k) * 3.4; d.position.set(ex + (1 - k) * 5.5, 0.64 + h, ez + (1 - k) * 4.5); d.quaternion.copy(end).premultiply(q.setFromAxisAngle(ax, (1 - k) * 15)); }, ease.out, i * 0.05);
    }));
    await this.clock.wait(0.55);
  }

  private async deal(h: HandState, extra: LogEvent[]): Promise<void> {
    this.skippable = true;
    await this.shuffle(h); if (h.opening) await this.rollDice(h.opening.dice);
    const v = this.v, start = h.dealerSeat; let taken = 0;
    while (taken < 13) {
      const n = Math.min(4, 13 - taken); let last: Promise<unknown> = Promise.resolve();
      for (let o = 0; o < 4; o++) {
        const seat = (start + o) % 4, uids = v.wall.slice(v.front, v.front + n); v.front += n; v.seats[seat].hand.push(...uids);
        const pose = layout(v); this.hooks.sfx('deal', PAN[seat], seat === 0 ? 1 : 0.6);
        last = Promise.all(uids.map((u, i) => this.go(u, pose.get(u)!, 0.3, { arc: 1.8, delay: i * 0.02, ease: ease.out }))); this.settle(0.2, new Set(uids)); await this.clock.wait(0.085); this.refreshPlate();
      }
      await last; taken += n;
    }
    const x = v.wall[v.front++]; v.seats[start].drawn = x; await this.go(x, layout(v).get(x)!, 0.26, { arc: 1.6 });
    for (const d of this.stage.table.dice) d.visible = false;
    v.seats[0].hand = sortTiles(v.seats[0].hand); this.hooks.sfx('sort'); await this.settle(0.34, undefined, 0.35);
    // 开局补花：一家一家亮出来
    for (const e of extra) {
      if (e.type === 'flower') { if (e.source === 'opening') { this.removeFromHand(e.seat, [e.uid]); } else v.back++; v.seats[e.seat].flowers.push(e.uid); this.hooks.sfx('flower', PAN[e.seat], 0.7); await this.go(e.uid, layout(v).get(e.uid)!, 0.26, { arc: 1.4 }); } else if (e.type === 'replace') {
        v.back++; const st = v.seats[e.seat]; st.hand.push(e.uid); if (e.seat === 0) st.hand = sortTiles(st.hand);
        this.hooks.sfx('deal', PAN[e.seat], 0.5); void this.settle(0.24, new Set([e.uid])); await this.go(e.uid, layout(v).get(e.uid)!, 0.24, { arc: 1.4 });
      }
    }
    // 庄家的第 14 张：与引擎保持一致
    const d = v.seats[start], drawn = h.log.length === extra.length + 1 ? h.lastDrawnUid : null;
    if (d.drawn === null && drawn !== null && d.hand.includes(drawn)) { d.hand = d.hand.filter((u) => u !== drawn); d.drawn = drawn; }
    this.refreshPlate(); await this.settle(0.24); this.skippable = false;
  }

  private async draw(seat: number, uid: number, back: boolean): Promise<void> {
    const v = this.v, st = v.seats[seat]; if (st.drawn !== null) this.absorb(seat);
    if (back) v.back++; else v.front++;
    st.drawn = uid; this.refreshPlate(); this.hooks.sfx('draw', PAN[seat], seat === 0 ? 1 : 0.5);
    void this.settle(0.2, new Set([uid]));
    await this.go(uid, layout(v).get(uid)!, seat === 0 ? 0.4 : 0.26, { arc: seat === 0 ? 2.4 : 1.5, ease: ease.inOut });
    if (seat === 0) this.hooks.sfx('pick');
  }

  private async flower(seat: number, uid: number, source: 'opening' | 'deadWall' | 'draw'): Promise<void> {
    const v = this.v; if (source === 'deadWall') v.back++; else this.removeFromHand(seat, [uid]);
    v.seats[seat].flowers.push(uid); this.hooks.stamp('flower', seat); this.hooks.sfx('flower', PAN[seat]);
    const end = layout(v).get(uid)!; await this.go(uid, end, 0.5, { via: this.showcase(seat, 1.7), hold: 0.18 }); this.fx.burst(end.p, 14, 4); this.refreshPlate();
  }

  /** 举牌示众的位置：在该家牌河上方，正对镜头 */
  private showcase(seat: number, s: number): Pose {
    const p = this.tablePos(seat, seat === 0 ? 6.2 : 5.6, 3.1), tilt = this.stage.camT.position.y / Math.max(1, this.stage.camT.position.length());
    return { p, q: new THREE.Quaternion().setFromAxisAngle(X, -Math.asin(Math.min(0.95, tilt))), s, face: true };
  }

  private async discard(seat: number, uid: number): Promise<void> {
    const v = this.v, st = v.seats[seat]; v.lifted = null; this.setMatch(null);
    this.removeFromHand(seat, [uid]); this.absorb(seat); st.river.push(uid); this.markLast(uid); this.hooks.discard(seat, uid);
    const end = layout(v).get(uid)!, me = seat === 0;
    const main = this.go(uid, end, me ? 0.36 : 0.5, { via: this.showcase(seat, me ? 1.7 : 2.1), hold: me ? 0.04 : 0.3 }).then(() => { this.hooks.sfx('discard', PAN[seat]); this.stage.tiles.dirty = true; });
    await this.clock.wait(0.1); void this.settle(0.28, new Set([uid]));
    await main;
  }

  private async claim(kind: 'chi' | 'pong' | 'kong', seat: number, from: number, uids: number[], called: number): Promise<void> {
    const v = this.v; this.markLast(null); this.setMatch(null); this.hooks.stamp(kind, seat); if (v.seats[seat].drawn !== null) this.absorb(seat);
    const r = v.seats[from].river; if (r.at(-1) === called) r.pop(); else v.seats[from].river = r.filter((u) => u !== called);
    this.removeFromHand(seat, uids); v.seats[seat].melds.push({ kind, uids: [...uids] });
    const pose = layout(v), c = new THREE.Vector3(); for (const u of uids) c.add(pose.get(u)!.p); c.multiplyScalar(1 / uids.length);
    // 叫来的牌先跳起，手里的牌再推过去「啪」地合拢
    await Promise.all([...uids.map((u) => this.go(u, pose.get(u)!, 0.46, { arc: u === called ? 3.4 : 1.6, delay: u === called ? 0 : 0.12, ease: ease.inOut })), this.settle(0.32, new Set(uids))]);
    this.hooks.sfx(kind, PAN[seat]); this.fx.ring(c, kind === 'kong' ? 6 : 4.2); this.fx.burst(c.setY(0.6), kind === 'kong' ? 40 : 18, kind === 'kong' ? 8 : 5); if (kind === 'kong') void this.shake(0.5);
    await this.clock.wait(0.12);
  }

  private async ankan(seat: number, uids: number[]): Promise<void> {
    const v = this.v; this.hooks.stamp('ankan', seat); this.removeFromHand(seat, uids); if (v.seats[seat].drawn !== null) this.absorb(seat); v.seats[seat].melds.push({ kind: 'ankan', uids: [...uids] });
    const pose = layout(v), c = pose.get(uids[1])!.p.clone();
    await Promise.all([...uids.map((u, i) => this.go(u, pose.get(u)!, 0.5, { arc: 2.6, delay: i * 0.07 })), this.settle(0.32, new Set(uids))]);
    this.hooks.sfx('ankan', PAN[seat]); this.fx.ring(c, 6); this.fx.burst(c.setY(0.6), 40, 8); void this.shake(0.5);
  }

  private async kakan(seat: number, uid: number): Promise<void> {
    const v = this.v; this.hooks.stamp('kakan', seat); this.removeFromHand(seat, [uid]); this.absorb(seat);
    const m = v.seats[seat].melds.find((x) => x.kind === 'pong' && Math.floor(x.uids[0] / 4) === Math.floor(uid / 4)); if (m) { m.kind = 'kong'; m.uids.push(uid); }
    const end = layout(v).get(uid)!; void this.settle(0.32, new Set([uid])); await this.go(uid, end, 0.5, { arc: 2.6 });
    this.hooks.sfx('kong', PAN[seat]); this.fx.ring(end.p, 6); this.fx.burst(end.p.clone().setY(0.8), 36, 8); void this.shake(0.4);
  }

  private async win(all: Extract<LogEvent, { type: 'zimo' | 'ron' }>[]): Promise<void> {
    const v = this.v, first = all[0]; this.setMatch(null);
    const inMeld = first.from !== null && v.seats[first.from].melds.some((m) => m.uids.includes(first.uid));
    this.hooks.sfx(first.type === 'zimo' ? 'zimo' : inMeld ? 'robkong' : 'ron', PAN[first.seat]);
    this.hooks.stamp(inMeld ? 'robkong' : first.type, first.seat); this.fx.glowSeat(first.seat);
    if (first.type === 'ron' && first.from !== null) {
      // 点炮的牌飞到赢家面前
      const f = v.seats[first.from]; f.river = f.river.filter((u) => u !== first.uid);
      for (const m of f.melds) if (m.uids.includes(first.uid)) { m.uids = m.uids.filter((u) => u !== first.uid); m.kind = 'pong'; }
      const w = v.seats[first.seat]; if (w.drawn !== null) this.absorb(first.seat); w.drawn = first.uid;
    }
    for (const e of all) { const s = v.seats[e.seat]; s.hand = sortTiles(s.hand); s.open = true; }
    this.markLast(null); this.look(first.uid, 'glow', 1);
    const pose = layout(v), hero = pose.get(first.uid)!;
    if (first.seat === 0) {
      // 自己胡牌：整副牌一张张跳起亮相
      await this.go(first.uid, hero, 0.5, { arc: 3, ease: ease.inOut }); this.fx.burst(hero.p, 50, 9); void this.shake(0.7);
      const own = [...v.seats[0].hand, first.uid]; const row = layout(v);
      own.forEach((u, i) => { const p = row.get(u)!; void this.go(u, { ...p, p: p.p.clone().add(new THREE.Vector3(0, 1.1, -0.5)) }, 0.2, { delay: i * 0.045, ease: ease.out }).then(() => this.go(u, p, 0.26, { ease: ease.outBounce })); });
      await this.clock.wait(0.5 + own.length * 0.045);
    } else {
      await Promise.all([this.go(first.uid, hero, 0.7, { arc: 2 }), ...all.flatMap((e) => v.seats[e.seat].hand.map((u, i) => this.go(u, pose.get(u)!, 0.55, { delay: i * 0.035, arc: 1.2, ease: ease.out })))]);
      this.fx.burst(hero.p, 36, 6); await this.clock.wait(1.1);
    }
    await this.settle(0.3);
    void this.clock.run(0.7, (k) => { this.stage.nudge.dolly = 0.05 * k; }, ease.inOut, 0, true);
    await this.clock.wait(0.5);
  }

  /** 赢钱：铜钱从输家那边飞到自己面前 */
  celebrate(from: number[], big: boolean): void {
    this.fx.coinShower(from.map((s) => this.tablePos(s, 9.5)), new THREE.Vector3(0, 0, 8.4), big ? 70 : 36); this.fx.confetti(big ? 180 : 110);
  }
  endCelebrate(): void { this.fx.clear(); void this.clock.run(0.5, (k) => { this.stage.nudge.dolly = 0.05 * (1 - k); }, ease.inOut, 0, true); }

  private async shake(power: number): Promise<void> {
    await this.clock.run(0.32, (k) => { this.stage.nudge.lift = Math.sin(k * 26) * (1 - k) * 0.14 * power; }, ease.linear, 0, true); this.stage.nudge.lift = 0;
  }

  // —— 自己的手牌：点起、拖动 ——
  lift(uid: number | null): void {
    if (this.v.lifted === uid) return; this.v.lifted = uid;
    if (uid !== null) this.hooks.sfx('lift'); this.setMatch(uid === null ? null : Math.floor(uid / 4));
    for (const u of this.ownTiles()) { const p = layout(this.v).get(u)!; if (this.stage.tiles.poses[u].p.distanceToSquared(p.p) > 1e-6) void this.go(u, p, 0.16, { ease: ease.outBack }); }
  }
  drag(uid: number, dy: number): void { const row = layout(this.v).get(uid)!; this.token[uid]++; const up = ownPose(row.p.x, Math.max(0, dy)); this.stage.tiles.setPose(uid, up); }
  release(): void { void this.settle(0.2); }
  ownTiles(): number[] { const s = this.v.seats[0]; return s.drawn === null ? [...s.hand] : [...s.hand, s.drawn]; }

  /** 屏幕坐标命中哪张手牌；触控范围向上下放宽，手指按得不准也没关系 */
  pick(x: number, y: number): number | null {
    const st = this.stage, own = this.ownTiles(); let best: number | null = null, bd = Infinity;
    const base = st.project(new THREE.Vector3(0, 0.2, OWN_Z + 0.6)).y, top = st.project(new THREE.Vector3(0, 2.9, OWN_Z - 1.4)).y;
    if (y < top - 26 || y > base + 60) return null;
    for (const u of own) { const p = st.tiles.poses[u], a = st.project(p.p.clone().add(new THREE.Vector3(-0.5 * p.s, 0, 0))).x, b = st.project(p.p.clone().add(new THREE.Vector3(0.5 * p.s, 0, 0))).x, d = x < a ? a - x : x > b ? x - b : 0; if (d < bd) { bd = d; best = u; } }
    return bd < 26 ? best : null;
  }
}
