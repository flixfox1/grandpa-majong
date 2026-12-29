import type { Claim, HandState, Meld, Rules, SelfAction } from './core.js';
import type { TileType, Uid } from './tiles.js';

export interface PublicPlayer { seat: number; melds: Meld[]; discards: { uid: Uid }[] }
export interface PublicView { seat: number; myHand: Uid[]; players: PublicPlayer[]; rules: Rules; [k: string]: unknown }
export interface Candidate {
  tileType: TileType; sampleUid: Uid; shanten: number; ukeireCount: number; waits: { tileType: TileType; remaining: number }[];
  riskLevel: 'safe' | 'low' | 'mid' | 'high'; riskScore: number; projectedFan: number; ev: number;
}
export function makePublicView(st: HandState, seat: number): PublicView;
export function getVisibleCounts(view: PublicView): Int8Array;
export function calculateShanten(counts: Int8Array, openMelds: number): number;
export function evaluateDiscards(view: PublicView, level: number): { shanten: number; candidates: Candidate[] };
export function pickDiscard(view: PublicView, level: number, rng?: () => number): Uid;
export function chooseSelfAction(view: PublicView, actions: SelfAction[], level: number, rng?: () => number): SelfAction | null;
export function chooseClaim(view: PublicView, claims: Claim[], level: number, rng?: () => number): Claim;
