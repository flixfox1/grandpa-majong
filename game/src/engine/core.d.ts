import type { TileType, Uid } from './tiles.js';

export interface Rules {
  withFlowers: boolean; minFan: 0 | 1 | 3; maxFan: 8 | 10 | 13; payMode: 'full' | 'half'; basePts: number;
  winds: number; ironWall: number; allowBaoZimo: boolean; multiRon: boolean; streakOnDraw: boolean;
  flowerCountsForMinFan: boolean; allowRenhu: boolean;
}
export type MeldKind = 'chi' | 'pong' | 'kong' | 'ankan';
export interface Meld { kind: MeldKind; tile: TileType; uids: Uid[]; fromSeat: number | null; calledUid?: Uid; addedUid?: Uid }
export interface Player {
  seat: number; hand: Uid[]; melds: Meld[]; flowers: Uid[]; discards: { uid: Uid; claimed: boolean }[];
  missedWin: boolean; firstDrawDone: boolean; hasDrawnOrMelded: boolean;
}
export interface Claim { type: 'hu' | 'kong' | 'pong' | 'chi' | 'pass'; tileType?: TileType; useUids?: Uid[]; combo?: TileType[]; priority?: number }
export interface SelfAction { type: 'zimo' | 'ankan' | 'kakan'; tileType?: TileType; useUids?: Uid[]; useUid?: Uid }
export interface FanItem { key: string; fan: number; tile?: TileType; wind?: number; detail?: string }
export interface Winner {
  seat: number; isZimo: boolean; winUid: Uid; fan: number; rawFan: number; capped: boolean; items: FanItem[];
  decomp: unknown; baoSeat: number | null; baoReason: string | null;
}
export interface HandResult {
  type: 'zimo' | 'ron' | 'draw'; discarderSeat?: number | null; winners: Winner[]; deltas: number[];
  dealerSeat: number; nextDealerSeat: number; nextStreak: number; nextRoundWind: number; nextHandNumber: number;
}
export type LogEvent =
  | { type: 'deal'; dealerSeat: number; roundWind: number; streak: number; handNumber: number }
  | { type: 'flower'; seat: number; uid: Uid; source: 'opening' | 'deadWall' | 'draw' }
  | { type: 'draw' | 'replace' | 'discard'; seat: number; uid: Uid }
  | { type: 'chi' | 'pong' | 'kong'; seat: number; from: number; tileType: TileType; uids: Uid[]; called: Uid }
  | { type: 'ankan'; seat: number; tileType: TileType; uids: Uid[] }
  | { type: 'kakan'; seat: number; tileType: TileType; uid: Uid }
  | { type: 'zimo' | 'ron'; seat: number; from: number | null; uid: Uid; fan: number; baoSeat: number | null }
  | { type: 'draw_game'; streak: number };
export interface WallOpening { dice: number[]; side: number; skip: number; firstSeat: number; firstStack: number; offset: number }
export interface HandState {
  rules: Rules; seed: number; opening: WallOpening | null; roundWind: number; dealerSeat: number; initialDealerSeat: number;
  streak: number; handNumber: number; scores: number[]; wall: Uid[]; wallStart: number; wallEnd: number; players: Player[];
  currentTurn: number; turnPhase: 'discard' | 'claim' | 'ended'; phase: 'playing' | 'ended'; lastDrawnUid: Uid | null;
  lastDiscard: { seat: number; uid: Uid; isKakan: boolean } | null; pendingClaims: Record<number, Claim[]>;
  claimDeclarations: Record<number, Claim>; justDrewFromKong: boolean; isLastWallTile: boolean; isRiverBottom: boolean;
  turnCount: number; anyMeldMade: boolean; log: LogEvent[]; result: HandResult | null;
}
export interface ActionOpts { skipUndo?: boolean }
export interface ScoreContext {
  handTypes?: TileType[]; handCounts?: Int8Array; openMelds?: Partial<Meld>[]; flowers?: Uid[]; winTileType: TileType;
  isZimo: boolean; seat: number; dealerSeat: number; roundWind: number; rules: Partial<Rules>;
}
export const DEFAULT_RULES: Rules;
export function normalizeRules(r: Partial<Rules>): Rules;
export function createRng(seed: number): () => number;
export function countsFromUids(uids: Uid[]): Int8Array;
export function countsFromTypes(types: TileType[]): Int8Array;
export function cloneState(st: HandState): HandState;
export function canWinCounts(counts: Int8Array, openMelds: number): boolean;
export function getWaitsForCounts(counts: Int8Array, openMelds: number): TileType[];
export function scoreHand(ctx: ScoreContext): { valid: boolean; meetsMinFan: boolean; fan: number; rawFan: number; items: FanItem[] };
export function computePointDeltas(w: { seat: number; fan: number; isZimo: boolean; baoSeat?: number | null }[], discarder: number | null, rules: Partial<Rules>): number[];
export function getSelfActions(st: HandState, seat: number): SelfAction[];
export function getLegalClaimsForSeat(st: HandState, seat: number, uid: Uid, from: number, isKakan: boolean): Claim[];
export function createNewHand(o: {
  rules: Partial<Rules>; dealerSeat?: number; initialDealerSeat?: number; roundWind?: number; streak?: number; handNumber?: number;
  seed?: number; dice?: number[]; scores?: number[]; wall?: Uid[];
}): HandState;
export function applyDiscard(st: HandState, seat: number, uid: Uid, o?: ActionOpts): HandState;
export function applySelfAction(st: HandState, seat: number, a: SelfAction, o?: ActionOpts): HandState;
export function submitClaimDeclaration(st: HandState, seat: number, a: Claim, o?: ActionOpts): HandState;
export function exportRecordText(st: HandState): string;
export function importRecordText(text: string): HandState;
