export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface BallEvent {
  type: 'ball';
  matchId: string;
  seq: number;
  round: number;
  innings: number;
  over: number;
  ballInOver: number;
  isLegal: boolean;
  battingTeam: string;
  bowlingTeam: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runsBat: number;
  extras: number;
  extraType: string | null;
  totalRuns: number;
  isWicket: boolean;
  wicketType: string | null;
  dismissedBatsman: string | null;
  label: string;
  commentary: string | null;
  createdAt: number;
}

export interface BattingEntry {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: string;
  out: boolean;
  dismissal: string;
}

export interface BowlingEntry {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: string;
}

export interface OverSummary {
  over: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  completed: boolean;
  bucket: '0-5' | '6-10' | '11+';
  balls: Array<{
    seq: number;
    label: string;
    totalRuns: number;
    isWicket: boolean;
    isLegal: boolean;
    extraType: string | null;
  }>;
}

export interface InningsState {
  teamCode: string;
  teamName: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: string;
  fours: number;
  sixes: number;
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  completed: boolean;
  battingCard: BattingEntry[];
  bowlingCard: BowlingEntry[];
  oversSummary: OverSummary[];
  fallOfWickets: Array<{
    wicketNumber: number;
    runs: number;
    overs: string;
    player: string;
    dismissal: string;
  }>;
}

export interface InningsSummary {
  matchId: string;
  round: number;
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  summary: string;
  highlights: string[];
  createdAt: number;
}

export interface LiveAnalysis {
  projectedScore: number;
  dotBallPct: number;
  boundaryRunsPct: number;
  boundaryRuns: number;
  currentPartnership: { runs: number; balls: number };
  last6Balls: { runs: number; wickets: number; boundaries: number; dots: number };
  pressureIndex: number;
  pressureLabel: 'Low' | 'Moderate' | 'High' | 'Extreme';
  momentum: {
    team1Code: string;
    team1Pct: number;
    team2Code: string;
    team2Pct: number;
  };
  cumulativeOvers: {
    1: Array<{ over: number; runs: number; wickets: number }>;
    2: Array<{ over: number; runs: number; wickets: number }>;
  };
  tacticalNote: string;
}

export interface MatchScorecard {
  id: string;
  title: string;
  shortTitle: string;
  series: string;
  venue: string;
  team1: { code: string; name: string };
  team2: { code: string; name: string };
  maxOvers: number;
  status: 'live' | 'completed' | 'upcoming';
  dayGroup: 'live' | 'today' | 'yesterday' | 'upcoming';
  scheduledAt: number;
  currentRound: number;
  lastSeq: number;
  simulatorPaused: boolean;
  currentInnings: number;
  battingTeam: string;
  battingTeamName: string;
  bowlingTeam: string;
  bowlingTeamName: string;
  score: {
    runs: number;
    wickets: number;
    legalBalls: number;
    overs: string;
    runRate: string;
    target: number | null;
    runsNeeded: number | null;
    ballsRemaining: number | null;
    requiredRate: string | null;
  };
  currentOver: OverSummary;
  activeBatters: BattingEntry[];
  currentBowler: BowlingEntry | null;
  innings: { 1: InningsState; 2: InningsState };
  summaries: InningsSummary[];
  result: string | null;
  predictionWindow: {
    innings: number;
    over: number;
    isOpen: boolean;
    lockReason: string;
    buckets: Array<'0-5' | '6-10' | '11+'>;
  } | null;
  analysis: LiveAnalysis;
  nextBall?: { nextBallAt: number | null; reason: string } | null;
  recentBalls: BallEvent[];
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  round: number;
  innings: number;
  over: number;
  bucket: '0-5' | '6-10' | '11+';
  status: 'pending' | 'scored';
  actualRuns?: number | null;
  actualBucket?: string | null;
  points: number;
  createdAt: number;
  scoredAt?: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
  scoredPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: string;
  text: string;
  createdAt: number;
}

export interface AskMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  grounded?: boolean;
  refused?: boolean;
  asOfSeq?: number;
  provider?: string;
}

export type WsStatus = 'connecting' | 'replaying' | 'live' | 'reconnecting' | 'offline';
