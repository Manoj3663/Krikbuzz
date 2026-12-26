import { useEffect, useState } from 'react';
import { Play, Pause, RotateCcw, Zap, Flame, Trophy, Clock } from 'lucide-react';
import type { BallEvent, MatchScorecard, User } from '../types';

interface ScoreboardHeroProps {
  match: MatchScorecard;
  latestBall: BallEvent | null;
  flashLabel: string | null;
  nextBall: { nextBallAt: number | null; reason: string } | null;
  user: User | null;
  onAdminAction: (action: 'ball' | 'pause' | 'resume' | 'reset', outcome?: Record<string, any>) => void;
  adminBusy: boolean;
}

export function ballPillClass(label: string, isWicket?: boolean) {
  if (isWicket || label === 'W') return 'ball-pill wicket';
  if (label === '6') return 'ball-pill six';
  if (label === '4') return 'ball-pill four';
  if (label.toLowerCase().includes('wd') || label.toLowerCase().includes('nb')) return 'ball-pill extra';
  if (label === '0') return 'ball-pill dot';
  return 'ball-pill run';
}

export function ScoreboardHero({
  match,
  latestBall,
  flashLabel,
  nextBall,
  user,
  onAdminAction,
  adminBusy,
}: ScoreboardHeroProps) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    const targetAt = nextBall?.nextBallAt;
    if (!targetAt || match.simulatorPaused) {
      setSecondsLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((targetAt - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [nextBall?.nextBallAt, match.simulatorPaused]);

  const inn1 = match.innings[1];
  const inn2 = match.innings[2];
  const currentOverBalls = match.currentOver?.balls || [];
  const isBoundaryBreak = nextBall?.reason === 'four' || nextBall?.reason === 'six';
  const isWicketBreak = nextBall?.reason === 'wicket';
  const runReasonText =
    nextBall?.reason === 'one_run'
      ? '1 run'
      : nextBall?.reason === 'two_runs'
      ? '2 runs'
      : nextBall?.reason === 'three_runs'
      ? '3 runs'
      : null;
  const countdownText =
    match.simulatorPaused
      ? 'Paused'
      : secondsLeft !== null && secondsLeft > 0
      ? isWicketBreak
        ? `WICKET! New batter in • Next ball in ${secondsLeft}s`
        : isBoundaryBreak
        ? `${nextBall?.reason === 'six' ? 'SIX!' : 'FOUR!'} Replay break • Next ball in ${secondsLeft}s`
        : nextBall?.reason === 'innings_break'
        ? `Innings break • Next in ${secondsLeft}s`
        : nextBall?.reason === 'match_break'
        ? `Next round in ${secondsLeft}s`
        : runReasonText
        ? `${runReasonText} • Next ball in ${secondsLeft}s`
        : `Next ball in ${secondsLeft}s`
      : null;

  return (
    <section className="hero-card" aria-label="Live scoreboard">
      {flashLabel && (
        <div
          className={`event-flash ${
            flashLabel.includes('WICKET') ? 'wicket' : flashLabel.includes('SIX') ? 'six' : 'four'
          }`}
          role="status"
          aria-live="assertive"
        >
          <Flame size={16} />
          <span>{flashLabel}</span>
        </div>
      )}

      <div className="hero-meta-row">
        <div className="hero-series">
          <span className="series-name">{match.series}</span>
          <span className="meta-dot">•</span>
          <span>{match.venue}</span>
        </div>
        <span className="round-pill">Round #{match.currentRound} • {match.maxOvers}ov</span>
      </div>

      <div className="hero-teams-grid" aria-live="polite">
        <div className="team-score-main">
          <div className="batting-badge-row">
            <span className={`team-flag ${match.battingTeam.toLowerCase()}`}>{match.battingTeam}</span>
            <span className="team-name-lg">
              {match.status === 'upcoming' ? `${match.team1.name} vs ${match.team2.name}` : match.battingTeamName}
            </span>
            {match.status === 'live' && <span className="live-dot-badge">BAT</span>}
            {match.status === 'upcoming' && <span className="upcoming-dot-badge">UPCOMING</span>}
            {match.status === 'completed' && <span className="done-dot-badge">FINAL</span>}
          </div>

          {match.status === 'upcoming' ? (
            <div className="upcoming-hero-info">
              <p className="upcoming-time">
                Starts {new Date(match.scheduledAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
              </p>
              <p className="muted small">Pre-match over predictions &amp; fan chat are open!</p>
            </div>
          ) : (
            <div className="big-score-line">
              <span className="big-score">
                {match.score.runs}/{match.score.wickets}
              </span>
              <span className="big-overs">({match.score.overs} ov)</span>
            </div>
          )}

          <div className="rate-strip">
            <span>
              CRR <strong>{match.score.runRate}</strong>
            </span>
            {match.score.target !== null && match.status !== 'completed' && (
              <>
                <span className="meta-dot">•</span>
                <span>
                  Target <strong>{match.score.target}</strong>
                </span>
                <span className="meta-dot">•</span>
                <span className="chase-highlight">
                  Need <strong>{match.score.runsNeeded}</strong> off <strong>{match.score.ballsRemaining}</strong>b (RRR{' '}
                  {match.score.requiredRate})
                </span>
              </>
            )}
          </div>
        </div>

        <div className="innings-mini-col">
          <div className={`mini-inn-row ${match.currentInnings === 1 ? 'active' : ''}`}>
            <span className="mini-code">{match.team1.code}</span>
            <span className="mini-val">
              {inn1.runs}/{inn1.wickets} <small>({inn1.overs})</small>
            </span>
          </div>
          <div className={`mini-inn-row ${match.currentInnings === 2 ? 'active' : ''}`}>
            <span className="mini-code">{match.team2.code}</span>
            <span className="mini-val">
              {inn2.legalBalls > 0 || inn2.runs > 0 || match.currentInnings === 2 ? (
                <>
                  {inn2.runs}/{inn2.wickets} <small>({inn2.overs})</small>
                </>
              ) : (
                <small className="muted">Yet to bat</small>
              )}
            </span>
          </div>
          {match.result && (
            <div className="result-banner">
              <Trophy size={13} />
              <span>{match.result}</span>
            </div>
          )}
        </div>
      </div>

      {/* Active crease strip */}
      <div className="crease-grid">
        <div className="crease-box">
          <span className="crease-label">At the crease</span>
          <div className="crease-batters">
            {match.activeBatters.length === 0 ? (
              <span className="muted small">Waiting for opening pair…</span>
            ) : (
              match.activeBatters.map((b, idx) => (
                <div className="crease-row" key={b.name}>
                  <span className="player-name">
                    {b.name}
                    {idx === 0 || latestBall?.batsman === b.name ? <span className="striker-star">*</span> : null}
                  </span>
                  <span className="player-stat">
                    <strong>{b.runs}</strong>
                    <small>({b.balls})</small>
                    <span className="sr-mini">SR {b.strikeRate}</span>
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="crease-box">
          <span className="crease-label">Bowling</span>
          {match.currentBowler ? (
            <div className="crease-row single">
              <span className="player-name">{match.currentBowler.name}</span>
              <span className="player-stat">
                <strong>
                  {match.currentBowler.wickets}-{match.currentBowler.runs}
                </strong>
                <small>({match.currentBowler.overs})</small>
                <span className="sr-mini">Eco {match.currentBowler.economy}</span>
              </span>
            </div>
          ) : (
            <span className="muted small">Opening over coming up…</span>
          )}
        </div>
      </div>

      {/* Current over ball-by-ball pills */}
      <div className="over-strip">
        <span className="over-strip-label">Over {match.currentOver?.over || 1}:</span>
        <div className="over-pills" role="list" aria-label="Deliveries in current over">
          {currentOverBalls.length === 0 ? (
            <span className="muted tiny">New over ready…</span>
          ) : (
            currentOverBalls.map((b) => (
              <span key={b.seq} role="listitem" className={ballPillClass(b.label, b.isWicket)}>
                {b.label}
              </span>
            ))
          )}
        </div>
        <span className="over-runs-badge">{match.currentOver?.runs || 0} runs</span>
        {countdownText && (
          <span className={`next-ball-pill ${isBoundaryBreak ? 'boundary' : ''}`} aria-live="off">
            <Clock size={12} /> {countdownText}
          </span>
        )}
      </div>

      {/* Latest AI commentary ticker */}
      {latestBall && (
        <div className="live-comm-bar" aria-live="polite">
          <span className="comm-tag">AI</span>
          <span className="comm-text">
            {latestBall.commentary ||
              `${latestBall.over - 1}.${latestBall.ballInOver} ${latestBall.bowler} to ${latestBall.batsman}: ${latestBall.label} — generating commentary…`}
          </span>
        </div>
      )}

      {/* Admin Controls (strictly shown to role === 'admin' on live matches) */}
      {user?.role === 'admin' && match.status === 'live' && (
        <div className="admin-bar" role="region" aria-label="Admin simulator controls">
          <span className="admin-badge">ADMIN SIMULATOR</span>
          <div className="admin-actions">
            <button
              type="button"
              className="chip-btn"
              disabled={adminBusy}
              onClick={() => onAdminAction('ball')}
            >
              <Zap size={13} /> Next Ball
            </button>
            <button
              type="button"
              className="chip-btn"
              disabled={adminBusy}
              onClick={() => onAdminAction('ball', { runsBat: 6 })}
            >
              + Six
            </button>
            <button
              type="button"
              className="chip-btn danger"
              disabled={adminBusy}
              onClick={() => onAdminAction('ball', { isWicket: true, wicketType: 'bowled' })}
            >
              + Wicket
            </button>
            <button
              type="button"
              className="chip-btn"
              disabled={adminBusy}
              onClick={() => onAdminAction(match.simulatorPaused ? 'resume' : 'pause')}
            >
              {match.simulatorPaused ? <Play size={13} /> : <Pause size={13} />}
              {match.simulatorPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              className="chip-btn"
              disabled={adminBusy}
              onClick={() => onAdminAction('reset')}
            >
              <RotateCcw size={13} /> New Round
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
