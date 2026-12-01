export type Suit = 'S' | 'H' | 'D' | 'C';

export interface Card {
  id: string; // e.g. "AS", "10H"
  rank: number; // 1 (Ace) .. 13 (King)
  suit: Suit;
}

export interface RuleConfig {
  /** Max cards a player may put down in one play (1-4). */
  maxCardsPerPlay: number;
  /** How long others have to call LIAR after a play. */
  challengeWindowMs: number;
  /** Turn timer. 0 = no timer. On timeout one card is auto-played. */
  turnTimerMs: number;
  /** Who leads after a challenge: the seat after the accused, or whoever picked up the pile. */
  afterChallenge: 'nextSeat' | 'loserLeads';
  /** Who opens the game. First required rank is always Ace. */
  firstPlayer: 'aceOfSpades' | 'random' | 'host';
  /** surviveChallenge: empty hand wins only after the last play survives. immediate: wins on emptying hand. */
  winCondition: 'surviveChallenge' | 'immediate';
  /** How long a disconnected seat is held during a game. */
  disconnectGraceMs: number;
  /** How long the challenge reveal is shown before play resumes. */
  revealMs: number;
  /** Free claim: the player names any rank each turn instead of the rank rising by one. */
  freeClaim: boolean;
}

export const DEFAULT_RULES: RuleConfig = {
  maxCardsPerPlay: 4,
  challengeWindowMs: 8000,
  turnTimerMs: 45000,
  afterChallenge: 'nextSeat',
  firstPlayer: 'aceOfSpades',
  winCondition: 'surviveChallenge',
  disconnectGraceMs: 60000,
  revealMs: 5500,
  freeClaim: false,
};

export function sanitizeRules(input: Partial<RuleConfig> | undefined): RuleConfig {
  const r = { ...DEFAULT_RULES };
  if (!input) return r;
  const num = (v: unknown, lo: number, hi: number, d: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
  r.maxCardsPerPlay = num(input.maxCardsPerPlay, 1, 4, r.maxCardsPerPlay);
  r.challengeWindowMs = num(input.challengeWindowMs, 300, 30000, r.challengeWindowMs);
  r.turnTimerMs = input.turnTimerMs === 0 ? 0 : num(input.turnTimerMs, 500, 180000, r.turnTimerMs);
  r.disconnectGraceMs = num(input.disconnectGraceMs, 300, 600000, r.disconnectGraceMs);
  r.revealMs = num(input.revealMs, 50, 15000, r.revealMs);
  if (typeof input.freeClaim === 'boolean') r.freeClaim = input.freeClaim;
  if (input.afterChallenge === 'nextSeat' || input.afterChallenge === 'loserLeads') r.afterChallenge = input.afterChallenge;
  if (input.firstPlayer === 'aceOfSpades' || input.firstPlayer === 'random' || input.firstPlayer === 'host')
    r.firstPlayer = input.firstPlayer;
  if (input.winCondition === 'surviveChallenge' || input.winCondition === 'immediate') r.winCondition = input.winCondition;
  return r;
}

export type Phase = 'turn' | 'challenge' | 'reveal' | 'finished';

export interface RevealInfo {
  accusedId: string;
  challengerId: string;
  cards: Card[]; // the cards that were played, now public
  claimRank: number;
  truthful: boolean;
  collectorId: string; // who picks up the pile
  pileSize: number;
  winnerId: string | null;
}

export interface GameEventInfo {
  type: 'play' | 'challenge' | 'pass-through' | 'timeout' | 'removed' | 'start' | 'win';
  playerId?: string;
  detail?: string;
}

export interface GameView {
  seq: number;
  phase: Phase;
  order: string[]; // active seats, in turn order
  counts: Record<string, number>;
  pile: number;
  rank: number; // required rank for the current / pending play
  turn: string | null;
  lastPlay: { playerId: string; count: number; claimRank: number } | null;
  passes: string[];
  challenger: string | null; // the one player who may call LIAR right now
  hand: Card[] | null; // only the viewer's own cards
  reveal: RevealInfo | null;
  winner: string | null;
  endReason: 'emptied' | 'forfeit' | null;
  event: GameEventInfo | null;
  config: RuleConfig;
}

export interface PlayerPublic {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  out: boolean; // removed from the current game
}

export interface RoomView {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  hostId: string;
  you: string;
  config: RuleConfig;
  players: PlayerPublic[];
  game: GameView | null;
  deadlineIn: number | null; // ms until the current timer fires
  /** Latest table talk: a bot taunt (offline) or an emote (online). n changes with every new one. */
  say?: { from: string; text: string; n: number };
  /** Pass-and-play only: name of the person who must take the device before the table is shown. */
  cover?: string;
  serverNow: number;
}

export const RANK_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const RANK_NAMES = ['Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Jack', 'Queen', 'King'];
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '\u2660', H: '\u2665', D: '\u2666', C: '\u2663' };

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 5;

/** Table talk is preset-only: clients send an id, never free text. */
export const EMOTES: Record<string, string> = {
  nice: 'Nice one',
  hmm: 'Hmm...',
  liar: 'I see you',
  oops: 'Oops',
  gg: 'Good game',
  poker: 'Straight face',
};
export const EMOTE_IDS = Object.keys(EMOTES);
