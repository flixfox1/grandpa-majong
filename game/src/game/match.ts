import * as AI from '../engine/ai.js';
import { applyDiscard, applySelfAction, cloneState, countsFromUids, getSelfActions, getWaitsForCounts, submitClaimDeclaration, type Claim, type HandResult, type HandState, type LogEvent, type SelfAction } from '../engine/core.js';
import { tileType } from '../engine/tiles.js';
import type { Style } from './cast.js';
import { chooseClaim, pickDiscard } from './style.js';

export class Aborted extends Error { constructor() { super('aborted'); } }

export type TurnChoice = { type: 'discard'; uid: number } | { type: 'self'; action: SelfAction } | { type: 'undo' } | { type: 'auto' };
export type ClaimChoice = { type: 'claim'; claim: Claim } | { type: 'undo' } | { type: 'auto' };

/** 玩家这一侧：界面实现它，返回玩家的决定（没有时间限制） */
export interface HumanPort {
  turn(h: HandState, actions: SelfAction[], canUndo: boolean): Promise<TurnChoice>;
  claim(h: HandState, claims: Claim[], canUndo: boolean): Promise<ClaimChoice>;
}
export interface MatchView {
  play(events: LogEvent[], h: HandState): Promise<void>;
  sync(h: HandState, animate: boolean): Promise<void>;
  /** 电脑思考；返回后才出牌 */
  think(seat: number, h: HandState): Promise<void>;
  turnChanged(seat: number, h: HandState): void;
}

const QUIET = { skipUndo: true } as const;

/** 一局牌的流程：轮流问玩家或电脑，把引擎产生的事件交给画面演出 */
export class Match {
  auto = false;
  undoLeft = 0;
  private stopped = false;
  private past: HandState[] = [];
  h!: HandState;

  constructor(private readonly human: HumanPort, private readonly view: MatchView, private readonly level: () => number, private readonly onState: (h: HandState, undoLeft: number) => void, private readonly style: (seat: number) => Style = () => 'free') {}

  stop(): void { this.stopped = true; }
  private check(): void { if (this.stopped) throw new Aborted(); }

  /** resume=false 从发牌开始演；true 直接摆好残局继续 */
  async run(h: HandState, resume: boolean, undoLeft: number): Promise<HandResult> {
    this.h = h; this.past = []; this.undoLeft = undoLeft; this.stopped = false; let shown = 0;
    this.onState(h, this.undoLeft);
    if (resume) { shown = h.log.length; await this.view.sync(h, false); this.check(); }
    for (;;) {
      h = this.h;
      if (h.log.length > shown) { const ev = h.log.slice(shown); shown = h.log.length; await this.view.play(ev, h); this.check(); }
      if (h.phase === 'ended') return h.result!;
      const undone = h.turnPhase === 'discard' ? await this.turn(h) : await this.claims(h);
      this.check();
      if (undone) { shown = this.h.log.length; await this.view.sync(this.h, true); this.check(); }
      this.onState(this.h, this.undoLeft);
    }
  }

  private remember(h: HandState): void { this.past.push(cloneState(h)); if (this.past.length > 12) this.past.shift(); }
  private get canUndo(): boolean { return this.undoLeft > 0 && this.past.length > 0; }
  private undo(): boolean { if (!this.canUndo) return false; this.h = this.past.pop()!; this.undoLeft--; return true; }

  private async turn(h: HandState): Promise<boolean> {
    const s = h.currentTurn, acts = getSelfActions(h, s); this.view.turnChanged(s, h);
    if (s === 0 && !this.auto) {
      const c = await this.human.turn(h, acts, this.canUndo); this.check();
      if (c.type === 'undo') return this.undo();
      if (c.type === 'discard') { this.remember(h); this.h = applyDiscard(h, 0, c.uid, QUIET); return false; }
      if (c.type === 'self') { this.remember(h); this.h = applySelfAction(h, 0, c.action, QUIET); return false; }
    }
    await this.view.think(s, h); this.check();
    const lv = s === 0 ? 5 : this.level(), pv = AI.makePublicView(h, s), a = acts.length ? AI.chooseSelfAction(pv, acts, lv) : null;
    this.h = a ? applySelfAction(h, s, a, QUIET) : applyDiscard(h, s, pickDiscard(pv, lv, s === 0 ? 'free' : this.style(s)), QUIET); return false;
  }

  private async claims(h: HandState): Promise<boolean> {
    // 先问玩家，没有时间限制；电脑的决定彼此独立，不参考玩家怎么选
    if (h.pendingClaims[0] && !h.claimDeclarations[0]) {
      let pick: Claim;
      if (this.auto) pick = AI.chooseClaim(AI.makePublicView(h, 0), h.pendingClaims[0], 5); else {
        const c = await this.human.claim(h, h.pendingClaims[0], this.canUndo); this.check();
        if (c.type === 'undo') return this.undo();
        pick = c.type === 'claim' ? c.claim : AI.chooseClaim(AI.makePublicView(h, 0), h.pendingClaims[0], 5);
        this.remember(h);
      }
      h = submitClaimDeclaration(h, 0, pick, QUIET);
    }
    while (h.turnPhase === 'claim' && h.phase === 'playing') {
      const s = Object.keys(h.pendingClaims).map(Number).find((x) => !h.claimDeclarations[x]); if (s === undefined) break;
      h = submitClaimDeclaration(h, s, chooseClaim(AI.makePublicView(h, s), h.pendingClaims[s], this.level(), this.style(s)), QUIET);
    }
    this.h = h; return false;
  }
}

/** 玩家看得见的牌里，每种牌已经出现几张（含自己手牌） */
export function seenCounts(h: HandState): Int8Array {
  const n = new Int8Array(42), add = (u: number) => { n[tileType(u)]++; };
  h.players.forEach((p, s) => { if (s === 0) p.hand.forEach(add); p.melds.forEach((m) => { if (m.kind !== 'ankan' || s === 0) m.uids.forEach(add); else n[m.tile] = 4; }); p.discards.forEach((d) => { if (!d.claimed) add(d.uid); }); });
  return n;
}

export interface Wait { type: number; left: number }
/** 打出 uid 之后（或现有 13 张）叫什么糊，各剩几张 */
export function waitsFor(h: HandState, uid: number | null): Wait[] {
  const p = h.players[0], hand = uid === null ? p.hand : p.hand.filter((u) => u !== uid); if (hand.length % 3 !== 1) return [];
  const seen = seenCounts(h); return getWaitsForCounts(countsFromUids(hand), p.melds.length).map((type) => ({ type, left: Math.max(0, 4 - seen[type]) }));
}

/** 提示：建议打哪张 */
export function hintDiscard(h: HandState): number { return AI.pickDiscard(AI.makePublicView(h, 0), 6, () => 0.5); }
export function hintClaim(h: HandState): Claim { return AI.chooseClaim(AI.makePublicView(h, 0), h.pendingClaims[0], 5, () => 0.5); }
