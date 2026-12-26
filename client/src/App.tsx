import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  BellOff,
  ClipboardList,
  LogOut,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  User as UserIcon,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  api,
  clearAuth,
  getStoredUser,
  loadCachedScorecard,
  saveAuth,
  saveCachedScorecard,
} from './api';
import { useMatchSocket } from './hooks/useMatchSocket';
import { AuthGate } from './components/AuthGate';
import { AuthModal } from './components/AuthModal';
import { MatchHubBar } from './components/MatchHubBar';
import { ScoreboardHero } from './components/ScoreboardHero';
import { LiveAnalysisPanel } from './components/LiveAnalysisPanel';
import { ScorecardView } from './components/ScorecardView';
import { PredictionsPanel } from './components/PredictionsPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { Stadium3D } from './components/Stadium3D';
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchScorecard,
  PredictionRecord,
  User,
} from './types';

type TabId = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

const DEFAULT_MATCH_ID = 'demo';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [matches, setMatches] = useState<MatchScorecard[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(DEFAULT_MATCH_ID);
  const [match, setMatch] = useState<MatchScorecard | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usingCache, setUsingCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('feed');
  const [flashLabel, setFlashLabel] = useState<string | null>(null);
  const [nextBall, setNextBall] = useState<{ nextBallAt: number | null; reason: string } | null>(null);
  const [adminBusy, setAdminBusy] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('krikbuzz_wicket_alerts') === 'true';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState<string | null>(null);

  const refreshTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const seenSeqRef = useRef<Set<number>>(new Set());
  const alertsRef = useRef(alertsEnabled);
  alertsRef.current = alertsEnabled;

  useEffect(() => {
    const canTilt =
      window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!canTilt) return;

    const selector =
      '.hero-card, .card-block, .table-card, .hub-match-card, .bucket-btn, .ball-card, .lb-row, .chat-bubble, .ask-bubble, .gate-card';
    let activeCard: HTMLElement | null = null;

    function resetTilt() {
      if (!activeCard) return;
      activeCard.style.removeProperty('--tilt-x');
      activeCard.style.removeProperty('--tilt-y');
      activeCard.classList.remove('tilt-active');
      activeCard = null;
    }

    function handlePointerMove(event: PointerEvent) {
      const card =
        event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null;
      if (activeCard !== card) resetTilt();
      if (!card) return;

      const bounds = card.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      activeCard = card;
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      card.style.setProperty('--tilt-x', `${-y * 5}deg`);
      card.style.setProperty('--tilt-y', `${x * 6}deg`);
      card.classList.add('tilt-active');
    }

    function handlePointerOut(event: PointerEvent) {
      if (!(event.target instanceof Node) || !activeCard?.contains(event.target)) return;
      if (event.relatedTarget instanceof Node && activeCard.contains(event.relatedTarget)) return;
      resetTilt();
    }

    document.addEventListener('pointermove', handlePointerMove);
    document.addEventListener('pointerout', handlePointerOut);
    return () => {
      document.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerout', handlePointerOut);
      resetTilt();
    };
  }, []);

  function showToast(msg: string) {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }

  function triggerFlash(text: string) {
    setFlashLabel(text);
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlashLabel(null), 3000);
  }

  function sendWicketNotification(ball: BallEvent) {
    if (!alertsRef.current || !('Notification' in window) || Notification.permission !== 'granted') {
      return;
    }
    const title = `WICKET! ${ball.dismissedBatsman || ball.batsman} out`;
    const body = `${ball.bowler} strikes (${ball.wicketType || 'out'}) • ${ball.over - 1}.${ball.ballInOver} (${ball.battingTeam})`;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) => {
          reg.showNotification(title, {
            body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: `wicket-${ball.seq}`,
          });
        })
        .catch(() => {
          new Notification(title, { body, icon: '/icon.svg' });
        });
    } else {
      new Notification(title, { body, icon: '/icon.svg' });
    }
  }

  const refreshScorecard = useCallback(async () => {
    try {
      const res = await api.getMatch(selectedMatchId);
      setMatch(res.match);
      setMatches((prev) => prev.map((m) => (m.id === res.match.id ? res.match : m)));
      if (selectedMatchId === DEFAULT_MATCH_ID) saveCachedScorecard(res.match);
      setUsingCache(false);
    } catch {
      // Keep current/cached scorecard on transient failure
    }
  }, [selectedMatchId]);

  const scheduleScorecardRefresh = useCallback(() => {
    if (refreshTimerRef.current) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      refreshScorecard();
    }, 120);
  }, [refreshScorecard]);

  const refreshAllMatches = useCallback(async () => {
    try {
      const listRes = await api.getMatches();
      setMatches(listRes.matches);
    } catch {
      // Ignore transient failure
    }
  }, []);

  const loadInitialData = useCallback(async (matchId: string) => {
    setLoading(true);
    setError(null);
    setNextBall(null);
    try {
      const [listRes, matchRes, lbRes, chatRes] = await Promise.all([
        api.getMatches(),
        api.getMatch(matchId),
        api.getLeaderboard(matchId),
        api.getChatHistory(matchId, 60),
      ]);
      setMatches(listRes.matches);
      setMatch(matchRes.match);
      setNextBall(matchRes.match.nextBall || null);
      setBalls(matchRes.match.recentBalls);
      seenSeqRef.current = new Set(matchRes.match.recentBalls.map((b) => b.seq));
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      if (matchId === DEFAULT_MATCH_ID) saveCachedScorecard(matchRes.match);
      setUsingCache(false);

      // Load authenticated user's predictions
      try {
        const predRes = await api.getMyPredictions(matchId);
        setMyPredictions(predRes.predictions);
      } catch {
        // Non-fatal if offline or predictions unavailable
      }
    } catch (err) {
      const cached = loadCachedScorecard();
      if (cached) {
        setMatch(cached.match);
        setMatches([cached.match]);
        setBalls(cached.match.recentBalls);
        seenSeqRef.current = new Set(cached.match.recentBalls.map((b) => b.seq));
        setUsingCache(true);
        setCachedAt(cached.savedAt);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : 'Could not connect to live match server.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Verify existing session token on mount before opening the match room
  useEffect(() => {
    let active = true;
    async function checkSession() {
      const storedUser = getStoredUser();
      if (!storedUser) {
        if (active) setAuthChecking(false);
        return;
      }
      try {
        const meRes = await api.me();
        if (active) setUser(meRes.user);
      } catch {
        clearAuth();
        if (active) setUser(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    checkSession();
    return () => {
      active = false;
    };
  }, []);

  // Load selected match data only after the user is authenticated
  const userId = user?.id || null;
  useEffect(() => {
    if (!userId) {
      setMatch(null);
      setMatches([]);
      setBalls([]);
      setChatMessages([]);
      setMyPredictions([]);
      setLoading(false);
      return;
    }
    loadInitialData(selectedMatchId);
  }, [userId, selectedMatchId, loadInitialData]);

  // Periodically refresh hub match scores so secondary live cards stay fresh
  useEffect(() => {
    if (!userId) return;
    const id = window.setInterval(refreshAllMatches, 12_000);
    return () => window.clearInterval(id);
  }, [userId, refreshAllMatches]);

  // Refresh user predictions when logging in
  const handleAuthSuccess = useCallback(
    async (token: string, loggedInUser: User) => {
      saveAuth(token, loggedInUser);
      setUser(loggedInUser);
      showToast(`Welcome, ${loggedInUser.name}!`);
      try {
        const predRes = await api.getMyPredictions(selectedMatchId);
        setMyPredictions(predRes.predictions);
      } catch {
        // Ignore
      }
    },
    [selectedMatchId]
  );

  const handleCloseAuth = useCallback(() => setAuthOpen(false), []);

  const handleLogout = useCallback(() => {
    clearAuth();
    setUser(null);
    setMyPredictions([]);
    showToast('Signed out.');
  }, []);

  // Realtime WebSocket with catch-up replay-before-live (opens only after sign-in)
  const ws = useMatchSocket({
    matchId: selectedMatchId,
    initialSeq: match?.lastSeq || 0,
    enabled: Boolean(user) && !loading && Boolean(match) && match?.status === 'live',
    onBall: useCallback(
      (ball: BallEvent) => {
        if (seenSeqRef.current.has(ball.seq)) return;
        seenSeqRef.current.add(ball.seq);

        setBalls((prev) => {
          const next = [ball, ...prev.filter((b) => b.seq !== ball.seq)];
          next.sort((a, b) => b.seq - a.seq);
          return next.slice(0, 40);
        });

        if (ball.isWicket) {
          triggerFlash(`WICKET! ${ball.dismissedBatsman || ball.batsman} (${ball.wicketType || 'out'})`);
          sendWicketNotification(ball);
        } else if (ball.runsBat === 6) {
          triggerFlash(`SIX! ${ball.batsman} smashes it!`);
        } else if (ball.runsBat === 4) {
          triggerFlash(`FOUR! Crisp boundary by ${ball.batsman}`);
        }

        scheduleScorecardRefresh();
      },
      [scheduleScorecardRefresh]
    ),
    onCommentary: useCallback((seq: number, commentary: string) => {
      setBalls((prev) => prev.map((b) => (b.seq === seq ? { ...b, commentary } : b)));
    }, []),
    onChat: useCallback((msg: ChatMessage) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev.slice(-100), msg];
      });
    }, []),
    onInningsSummary: useCallback((summary: InningsSummary) => {
      setMatch((prev) => {
        if (!prev || prev.currentRound !== summary.round) return prev;
        const nextSummaries = [
          ...prev.summaries.filter((s) => s.innings !== summary.innings),
          summary,
        ].sort((a, b) => a.innings - b.innings);
        const updated = { ...prev, summaries: nextSummaries };
        saveCachedScorecard(updated);
        return updated;
      });
      showToast(`Innings ${summary.innings} AI summary ready!`);
    }, []),
    onPredictionScored: useCallback(
      (payload) => {
        setLeaderboard(payload.leaderboard);
        if (user) {
          api
            .getMyPredictions(selectedMatchId)
            .then((res) => setMyPredictions(res.predictions))
            .catch(() => {});
        }
        showToast(`Over ${payload.over} scored (${payload.actualRuns} runs)! Leaderboard updated.`);
      },
      [user, selectedMatchId]
    ),
    onRoundStarted: useCallback(
      (round: number) => {
        showToast(`New demo match round #${round} started!`);
        scheduleScorecardRefresh();
      },
      [scheduleScorecardRefresh]
    ),
    onSimulatorState: useCallback((paused: boolean) => {
      setMatch((prev) => (prev ? { ...prev, simulatorPaused: paused } : prev));
    }, []),
    onNextBallIn: useCallback((payload: { nextBallAt: number; delayMs: number; reason: string }) => {
      setNextBall({ nextBallAt: payload.nextBallAt, reason: payload.reason });
    }, []),
  });

  // Toggle wicket push notifications
  async function toggleAlerts() {
    if (!('Notification' in window)) {
      showToast('Browser notifications are not supported on this device.');
      return;
    }
    if (alertsEnabled) {
      setAlertsEnabled(false);
      localStorage.setItem('krikbuzz_wicket_alerts', 'false');
      showToast('Wicket alerts turned off.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      setAlertsEnabled(true);
      localStorage.setItem('krikbuzz_wicket_alerts', 'true');
      showToast('Wicket push alerts enabled!');
    } else {
      showToast('Notification permission denied by browser.');
    }
  }

  // Admin simulator controls
  async function handleAdminAction(
    action: 'ball' | 'pause' | 'resume' | 'reset',
    outcome?: Record<string, any>
  ) {
    setAdminBusy(true);
    try {
      const res = await api.simulate(selectedMatchId, { action, outcome });
      if (res.scorecard) {
        setMatch(res.scorecard);
        if (selectedMatchId === DEFAULT_MATCH_ID) saveCachedScorecard(res.scorecard);
      }
      if (action === 'pause') showToast('Simulator paused.');
      if (action === 'resume') showToast('Simulator resumed.');
      if (action === 'reset') showToast('Started new match round!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Admin action failed.');
    } finally {
      setAdminBusy(false);
    }
  }

  const connectionLabel =
    ws.status === 'live'
      ? `LIVE • #${ws.lastSeq}`
      : ws.status === 'replaying'
      ? 'Catching up…'
      : ws.status === 'reconnecting'
      ? 'Reconnecting…'
      : ws.status === 'offline' || usingCache
      ? 'Offline (Cached)'
      : 'Connecting…';

  if (authChecking) {
    return (
      <div className="auth-gate">
        <div className="muted small">Checking session…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate onSuccess={handleAuthSuccess} />;
  }

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to match centre
      </a>

      {/* Header */}
      <header className="top-header">
        <div className="header-inner">
          <div className="brand">
            <img src="/icon.svg" alt="" className="brand-icon" />
            <div>
              <span className="brand-name">Krikbuzz</span>
              <span className="brand-live">LIVE</span>
            </div>
          </div>

          <div className="header-right">
            <span
              className={`conn-pill ${ws.status}`}
              role="status"
              aria-live="polite"
              title="Real-time WebSocket stream status"
            >
              {ws.status === 'offline' || usingCache ? <WifiOff size={12} /> : <Wifi size={12} />}
              <span>{connectionLabel}</span>
            </span>

            <button
              type="button"
              className={`icon-btn ${alertsEnabled ? 'active-bell' : ''}`}
              onClick={toggleAlerts}
              aria-label={alertsEnabled ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
              title={alertsEnabled ? 'Wicket alerts ON' : 'Turn on wicket alerts'}
            >
              {alertsEnabled ? <Bell size={17} /> : <BellOff size={17} />}
            </button>

            {user ? (
              <div className="user-menu">
                <span className="user-chip" title={`${user.email} (${user.role})`}>
                  <UserIcon size={13} />
                  <span className="user-chip-name">{user.name.split(' ')[0]}</span>
                  {user.role === 'admin' && <span className="role-tag">ADMIN</span>}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button type="button" className="btn-primary sm" onClick={() => setAuthOpen(true)}>
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Replay / Toast notification */}
      {ws.replayedCount > 0 && (
        <div className="catchup-banner" role="status">
          Caught up {ws.replayedCount} missed ball{ws.replayedCount === 1 ? '' : 's'} with zero gaps!
        </div>
      )}
      {usingCache && (
        <div className="offline-banner" role="status">
          <WifiOff size={14} />
          <span>
            You are offline — showing cached scorecard
            {cachedAt ? ` from ${new Date(cachedAt).toLocaleTimeString()}` : ''}. Live stream will resume automatically.
          </span>
        </div>
      )}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main id="main-content" className="main-container">
        {matches.length > 0 && (
          <MatchHubBar
            matches={matches}
            selectedMatchId={selectedMatchId}
            onSelectMatch={(id) => {
              if (id === selectedMatchId) return;
              setSelectedMatchId(id);
              setActiveTab('feed');
            }}
          />
        )}

        {loading ? (
          <div className="skeleton-layout" aria-busy="true" aria-label="Loading live match">
            <div className="skeleton hero-skel" />
            <div className="skeleton card-skel" />
            <div className="skeleton card-skel" />
          </div>
        ) : error || !match ? (
          <div className="error-state" role="alert">
            <h2>Unable to load Krikbuzz Live</h2>
            <p className="muted">{error || 'Match data is unavailable right now.'}</p>
            <button type="button" className="btn-primary" onClick={() => loadInitialData(selectedMatchId)}>
              <RefreshCw size={15} /> Retry Connection
            </button>
          </div>
        ) : (
          <div className="dashboard-grid">
            {/* Primary Left Column */}
            <div className="primary-col">
              <ScoreboardHero
                match={match}
                latestBall={balls[0] || match.recentBalls[0] || null}
                flashLabel={flashLabel}
                nextBall={nextBall}
                user={user}
                onAdminAction={handleAdminAction}
                adminBusy={adminBusy}
              />

              <Stadium3D
                match={match}
                latestBall={balls[0] || match.recentBalls[0] || null}
              />

              {/* Desktop primary tabs */}
              <nav className="desktop-tabs" role="tablist" aria-label="Match sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'feed'}
                  className={activeTab === 'feed' ? 'active' : ''}
                  onClick={() => setActiveTab('feed')}
                >
                  <Activity size={15} /> Live Analysis
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'scorecard'}
                  className={activeTab === 'scorecard' ? 'active' : ''}
                  onClick={() => setActiveTab('scorecard')}
                >
                  <ClipboardList size={15} /> Scorecard
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'ask'}
                  className={activeTab === 'ask' ? 'active' : ''}
                  onClick={() => setActiveTab('ask')}
                >
                  <Sparkles size={15} /> Ask the Match
                </button>
              </nav>

              {/* Tab Content (on mobile, also shows Predict & Chat!) */}
              <div className="tab-stage">
                {activeTab === 'feed' && (
                  <LiveAnalysisPanel
                    match={match}
                    balls={balls.filter((b) => b.round === match.currentRound)}
                    summaries={match.summaries}
                  />
                )}
                {activeTab === 'scorecard' && <ScorecardView match={match} />}
                {activeTab === 'ask' && <AskMatchPanel matchId={selectedMatchId} />}
                <div className={activeTab === 'predict' ? 'mobile-only-show' : 'mobile-only-hide'}>
                  <PredictionsPanel
                    match={match}
                    user={user}
                    myPredictions={myPredictions}
                    leaderboard={leaderboard}
                    onRequireAuth={() => setAuthOpen(true)}
                    onPredicted={(pred) => setMyPredictions((prev) => [pred, ...prev])}
                  />
                </div>
                <div className={activeTab === 'chat' ? 'mobile-only-show' : 'mobile-only-hide'}>
                  <ChatPanel
                    matchId={selectedMatchId}
                    messages={chatMessages}
                    user={user}
                    onRequireAuth={() => setAuthOpen(true)}
                    onSent={(msg) =>
                      setChatMessages((prev) =>
                        prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-100), msg]
                      )
                    }
                  />
                </div>
              </div>
            </div>

            {/* Desktop Persistent Right Rail: Predictions + Leaderboard + Fan Chat */}
            <aside className="side-col" aria-label="Predictions, leaderboard, and fan chat">
              <PredictionsPanel
                match={match}
                user={user}
                myPredictions={myPredictions}
                leaderboard={leaderboard}
                onRequireAuth={() => setAuthOpen(true)}
                onPredicted={(pred) => setMyPredictions((prev) => [pred, ...prev])}
              />
              <ChatPanel
                matchId={selectedMatchId}
                messages={chatMessages}
                user={user}
                onRequireAuth={() => setAuthOpen(true)}
                onSent={(msg) =>
                  setChatMessages((prev) =>
                    prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-100), msg]
                  )
                }
              />
            </aside>
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={activeTab === 'feed' ? 'active' : ''}
          onClick={() => setActiveTab('feed')}
          aria-current={activeTab === 'feed' ? 'page' : undefined}
        >
          <Activity size={18} />
          <span>Analysis</span>
        </button>
        <button
          type="button"
          className={activeTab === 'scorecard' ? 'active' : ''}
          onClick={() => setActiveTab('scorecard')}
          aria-current={activeTab === 'scorecard' ? 'page' : undefined}
        >
          <ClipboardList size={18} />
          <span>Card</span>
        </button>
        <button
          type="button"
          className={activeTab === 'predict' ? 'active' : ''}
          onClick={() => setActiveTab('predict')}
          aria-current={activeTab === 'predict' ? 'page' : undefined}
        >
          <Target size={18} />
          <span>Predict</span>
        </button>
        <button
          type="button"
          className={activeTab === 'chat' ? 'active' : ''}
          onClick={() => setActiveTab('chat')}
          aria-current={activeTab === 'chat' ? 'page' : undefined}
        >
          <MessageSquare size={18} />
          <span>Chat</span>
        </button>
        <button
          type="button"
          className={activeTab === 'ask' ? 'active' : ''}
          onClick={() => setActiveTab('ask')}
          aria-current={activeTab === 'ask' ? 'page' : undefined}
        >
          <Sparkles size={18} />
          <span>Ask AI</span>
        </button>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={handleCloseAuth}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
