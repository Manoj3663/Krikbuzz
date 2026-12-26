import type {
  BallEvent,
  ChatMessage,
  LeaderboardEntry,
  MatchScorecard,
  PredictionRecord,
  User,
} from './types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const CACHE_SCORECARD_KEY = 'krikbuzz_cached_scorecard_demo';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuth(token: string, user: User): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage quota issues
  }
}

export function clearAuth(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore
  }
}

export function saveCachedScorecard(match: MatchScorecard): void {
  try {
    localStorage.setItem(CACHE_SCORECARD_KEY, JSON.stringify({ match, savedAt: Date.now() }));
  } catch {
    // Ignore
  }
}

export function loadCachedScorecard(): { match: MatchScorecard; savedAt: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_SCORECARD_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || data?.reason || `Request failed (${res.status})`, data);
  }
  return data as T;
}

export const api = {
  health: () => request<{ status: string; aiProvider: string; pubsubMode: string }>('/api/health'),

  signup: (payload: { email: string; password: string; name: string }) =>
    request<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  me: () => request<{ user: User }>('/api/auth/me'),

  getMatches: () => request<{ matches: MatchScorecard[] }>('/api/matches'),

  getMatch: (id = 'demo') => request<{ match: MatchScorecard }>(`/api/matches/${encodeURIComponent(id)}`),

  getBallsSince: (id = 'demo', since = 0) =>
    request<{ balls: BallEvent[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${encodeURIComponent(String(since))}`
    ),

  placePrediction: (id: string, payload: { innings: number; over: number; bucket: '0-5' | '6-10' | '11+' }) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyPredictions: (id = 'demo') =>
    request<{ predictions: PredictionRecord[]; currentRound: number }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/me`
    ),

  getLeaderboard: (id = 'demo') =>
    request<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${encodeURIComponent(id)}/leaderboard`),

  getChatHistory: (id = 'demo', limit = 60) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat?limit=${limit}`),

  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage; remainingInWindow: number }>(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (id: string, question: string) =>
    request<{ answer: string; grounded: boolean; refused: boolean; asOfSeq: number; provider: string }>(
      `/api/matches/${encodeURIComponent(id)}/ask`,
      {
        method: 'POST',
        body: JSON.stringify({ question }),
      }
    ),

  simulate: (
    id: string,
    payload: { action?: 'ball' | 'pause' | 'resume' | 'reset' | 'over'; outcome?: Record<string, any> } = {}
  ) =>
    request<{ ok: boolean; ball?: BallEvent; scorecard?: MatchScorecard; paused?: boolean }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
};
