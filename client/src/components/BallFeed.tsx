import { Sparkles } from 'lucide-react';
import type { BallEvent, InningsSummary } from '../types';
import { ballPillClass } from './ScoreboardHero';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummary[];
}

export function BallFeed({ balls, summaries }: BallFeedProps) {
  if (balls.length === 0) {
    return (
      <div className="empty-state">
        <p>Waiting for the first delivery of this match…</p>
        <span className="muted small">Live updates stream over WebSocket automatically.</span>
      </div>
    );
  }

  return (
    <div className="feed-stack">
      {summaries.map((s) => (
        <article className="summary-card" key={`sum-${s.round}-${s.innings}`}>
          <div className="summary-card-head">
            <Sparkles size={16} />
            <strong>
              Innings {s.innings} Summary — {s.battingTeam} {s.runs}/{s.wickets} ({s.overs} ov)
            </strong>
          </div>
          <p className="summary-text">{s.summary}</p>
          <ul className="summary-highlights">
            {s.highlights.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </article>
      ))}

      <div className="ball-list" role="feed" aria-label="Ball by ball commentary feed">
        {balls.map((ball, idx) => (
          <article
            key={ball.seq}
            className={`ball-card ${idx === 0 ? 'newest' : ''} ${ball.isWicket ? 'is-wicket' : ''}`}
          >
            <div className="ball-card-left">
              <span className="ball-ov">
                {ball.over - 1}.{ball.ballInOver}
              </span>
              <span className={ballPillClass(ball.label, ball.isWicket)}>{ball.label}</span>
            </div>

            <div className="ball-card-body">
              <div className="ball-card-top">
                <span className="ball-matchup">
                  <strong>{ball.bowler}</strong> to <strong>{ball.batsman}</strong>
                </span>
                <span className="ball-seq">
                  Inn {ball.innings} • #{ball.seq}
                </span>
              </div>
              <p className="ball-commentary">
                {ball.commentary ? (
                  ball.commentary
                ) : (
                  <span className="muted italic">
                    {ball.isWicket
                      ? `Wicket! ${ball.dismissedBatsman || ball.batsman} dismissed (${ball.wicketType || 'out'}).`
                      : `${ball.totalRuns} run${ball.totalRuns !== 1 ? 's' : ''}${ball.extraType ? ` (${ball.extraType})` : ''}.`}{' '}
                    <span className="comm-pending">AI commentary arriving…</span>
                  </span>
                )}
              </p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
