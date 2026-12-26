import { TrendingUp, Gauge, Flame, Zap, Target } from 'lucide-react';
import type { BallEvent, InningsSummary, MatchScorecard } from '../types';
import { BallFeed } from './BallFeed';

interface LiveAnalysisPanelProps {
  match: MatchScorecard;
  balls: BallEvent[];
  summaries: InningsSummary[];
}

export function LiveAnalysisPanel({ match, balls, summaries }: LiveAnalysisPanelProps) {
  const a = match.analysis;
  const maxOvers = match.maxOvers;
  const inn1Overs = match.innings[1].oversSummary;
  const inn2Overs = match.innings[2].oversSummary;

  const maxOverRuns = Math.max(
    12,
    ...inn1Overs.map((o) => o.runs),
    ...inn2Overs.map((o) => o.runs)
  );

  // Run Worm SVG coordinates
  const chartW = 340;
  const chartH = 128;
  const padL = 28;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const worm1 = a.cumulativeOvers[1] || [{ over: 0, runs: 0, wickets: 0 }];
  const worm2 = a.cumulativeOvers[2] || [{ over: 0, runs: 0, wickets: 0 }];
  const maxWormRuns = Math.max(
    20,
    ...worm1.map((p) => p.runs),
    ...worm2.map((p) => p.runs),
    match.score.target || 0
  );

  const toX = (over: number) => padL + (over / maxOvers) * plotW;
  const toY = (runs: number) => padT + plotH - (runs / maxWormRuns) * plotH;

  const buildPath = (pts: Array<{ over: number; runs: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.over).toFixed(1)} ${toY(p.runs).toFixed(1)}`).join(' ');

  const pressureClass =
    a.pressureLabel === 'Extreme'
      ? 'extreme'
      : a.pressureLabel === 'High'
      ? 'high'
      : a.pressureLabel === 'Moderate'
      ? 'moderate'
      : 'low';

  return (
    <div className="analysis-stack">
      {/* Live Tactical Insight Banner */}
      <section className="card-block analysis-card" aria-label="Real-time cricket analysis">
        <div className="card-head">
          <div className="card-title-row">
            <TrendingUp size={16} className="accent-icon" />
            <h3>Real-Time Match Analysis</h3>
          </div>
          <span className={`pressure-pill ${pressureClass}`}>
            <Gauge size={12} /> Pressure: {a.pressureLabel} ({a.pressureIndex})
          </span>
        </div>

        <p className="tactical-note" aria-live="polite">
          {a.tacticalNote}
        </p>

        {/* Live Win / Advantage Momentum Bar */}
        <div className="momentum-wrap" aria-label="Live momentum indicator">
          <div className="momentum-labels">
            <span className="mom-team">
              <strong className="ind-text">{a.momentum.team1Code}</strong> {a.momentum.team1Pct}%
            </span>
            <span className="muted tiny uppercase">Live Momentum</span>
            <span className="mom-team">
              {a.momentum.team2Pct}% <strong className="aus-text">{a.momentum.team2Code}</strong>
            </span>
          </div>
          <div className="momentum-bar" role="img" aria-label={`${a.momentum.team1Code} ${a.momentum.team1Pct} percent, ${a.momentum.team2Code} ${a.momentum.team2Pct} percent`}>
            <div className="mom-fill team1" style={{ width: `${a.momentum.team1Pct}%` }} />
            <div className="mom-fill team2" style={{ width: `${a.momentum.team2Pct}%` }} />
          </div>
        </div>

        {/* 4 Key Tactical KPI Cards */}
        <div className="kpi-grid">
          <div className="kpi-box">
            <span className="kpi-label">
              <Target size={12} /> Projected
            </span>
            <span className="kpi-val">{a.projectedScore > 0 ? a.projectedScore : '—'}</span>
            <span className="kpi-sub">
              {match.score.target ? `Target ${match.score.target}` : `At ${match.score.runRate} RPO`}
            </span>
          </div>

          <div className="kpi-box">
            <span className="kpi-label">
              <Flame size={12} /> Boundary %
            </span>
            <span className="kpi-val">{a.boundaryRunsPct}%</span>
            <span className="kpi-sub">{a.boundaryRuns} of {match.score.runs} runs</span>
          </div>

          <div className="kpi-box">
            <span className="kpi-label">
              <Zap size={12} /> Dot Ball %
            </span>
            <span className="kpi-val">{a.dotBallPct}%</span>
            <span className="kpi-sub">Last 6: {a.last6Balls.dots} dots</span>
          </div>

          <div className="kpi-box">
            <span className="kpi-label">Partnership</span>
            <span className="kpi-val">
              {a.currentPartnership.runs}
              <small> ({a.currentPartnership.balls})</small>
            </span>
            <span className="kpi-sub">Last 6: {a.last6Balls.runs}r / {a.last6Balls.wickets}w</span>
          </div>
        </div>
      </section>

      {/* Charts Grid: Run Worm + Over-by-Over Manhattan */}
      <div className="charts-grid">
        {/* Run Worm SVG */}
        <section className="card-block chart-card" aria-label="Cumulative run worm chart">
          <div className="card-head compact">
            <h4>Run Worm</h4>
            <div className="legend-row">
              <span className="legend-item">
                <i className="leg-dot t1" /> {match.team1.code}
              </span>
              <span className="legend-item">
                <i className="leg-dot t2" /> {match.team2.code}
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="worm-svg" role="img" aria-label="Cumulative runs comparison by over">
            {[0, 0.5, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = Math.round(maxWormRuns * frac);
              return (
                <g key={frac}>
                  <line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <text x={padL - 5} y={y + 3} textAnchor="end" fill="#6e8d80" fontSize="9">
                    {val}
                  </text>
                </g>
              );
            })}
            {Array.from({ length: maxOvers + 1 }, (_, i) => (
              <text key={i} x={toX(i)} y={chartH - 5} textAnchor="middle" fill="#6e8d80" fontSize="9">
                {i}
              </text>
            ))}

            {/* Target reference line */}
            {match.score.target && (
              <line
                x1={padL}
                y1={toY(match.score.target)}
                x2={chartW - padR}
                y2={toY(match.score.target)}
                stroke="rgba(245,158,11,0.45)"
                strokeDasharray="4 4"
              />
            )}

            {/* Team 1 curve */}
            {worm1.length > 1 && (
              <>
                <path d={buildPath(worm1)} fill="none" stroke="#38bdf8" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                {worm1.slice(1).map((p) => (
                  <g key={`w1-${p.over}`}>
                    <circle cx={toX(p.over)} cy={toY(p.runs)} r={p.wickets > 0 ? 4.2 : 2.8} fill={p.wickets > 0 ? '#ef4444' : '#38bdf8'} />
                  </g>
                ))}
              </>
            )}

            {/* Team 2 curve */}
            {worm2.length > 1 && (
              <>
                <path d={buildPath(worm2)} fill="none" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                {worm2.slice(1).map((p) => (
                  <g key={`w2-${p.over}`}>
                    <circle cx={toX(p.over)} cy={toY(p.runs)} r={p.wickets > 0 ? 4.2 : 2.8} fill={p.wickets > 0 ? '#ef4444' : '#f59e0b'} />
                  </g>
                ))}
              </>
            )}
          </svg>
        </section>

        {/* Over-by-Over Manhattan Bars */}
        <section className="card-block chart-card" aria-label="Over by over runs chart">
          <div className="card-head compact">
            <h4>Over-by-Over Runs</h4>
            <span className="muted tiny">Red dot = wicket</span>
          </div>

          <div className="manhattan-bars">
            {Array.from({ length: maxOvers }, (_, idx) => {
              const ovNum = idx + 1;
              const o1 = inn1Overs.find((o) => o.over === ovNum);
              const o2 = inn2Overs.find((o) => o.over === ovNum);
              const h1 = o1 ? Math.max(8, Math.round((o1.runs / maxOverRuns) * 100)) : 0;
              const h2 = o2 ? Math.max(8, Math.round((o2.runs / maxOverRuns) * 100)) : 0;
              return (
                <div className="man-col" key={ovNum}>
                  <div className="man-pair">
                    <div className="man-bar-wrap" title={o1 ? `${match.team1.code} Ov ${ovNum}: ${o1.runs}r, ${o1.wickets}w` : 'Not bowled'}>
                      {o1 && <span className="man-val">{o1.runs}</span>}
                      <div className="man-bar t1" style={{ height: `${h1}%` }}>
                        {o1 && o1.wickets > 0 && <span className="man-wkt" aria-label={`${o1.wickets} wicket`} />}
                      </div>
                    </div>
                    <div className="man-bar-wrap" title={o2 ? `${match.team2.code} Ov ${ovNum}: ${o2.runs}r, ${o2.wickets}w` : 'Not bowled'}>
                      {o2 && <span className="man-val">{o2.runs}</span>}
                      <div className="man-bar t2" style={{ height: `${h2}%` }}>
                        {o2 && o2.wickets > 0 && <span className="man-wkt" aria-label={`${o2.wickets} wicket`} />}
                      </div>
                    </div>
                  </div>
                  <span className="man-label">Ov {ovNum}</span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Live Commentary & Ball-by-Ball Breakdown */}
      <div className="analysis-feed-header">
        <h4>Ball-by-Ball Commentary</h4>
        <span className="muted tiny">Updates every ~3s with AI insight</span>
      </div>
      <BallFeed balls={balls} summaries={summaries} />
    </div>
  );
}
