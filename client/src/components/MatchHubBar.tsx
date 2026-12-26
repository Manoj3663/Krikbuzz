import { useState } from 'react';
import { Calendar, CheckCircle2, Radio, Clock } from 'lucide-react';
import type { MatchScorecard } from '../types';

type MatchFilter = 'all' | 'live' | 'today' | 'yesterday' | 'upcoming';

interface MatchHubBarProps {
  matches: MatchScorecard[];
  selectedMatchId: string;
  onSelectMatch: (matchId: string) => void;
}

function formatSchedule(ts: number) {
  const d = new Date(ts);
  const diffMs = ts - Date.now();
  if (diffMs > 0) {
    const hrs = Math.round(diffMs / (60 * 60 * 1000));
    if (hrs < 24) return `Starts in ~${Math.max(1, hrs)}h • ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    return `Tomorrow • ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  const agoHrs = Math.round(Math.abs(diffMs) / (60 * 60 * 1000));
  if (agoHrs < 18) return `Ended ${Math.max(1, agoHrs)}h ago`;
  return `Yesterday • ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function MatchHubBar({ matches, selectedMatchId, onSelectMatch }: MatchHubBarProps) {
  const [filter, setFilter] = useState<MatchFilter>('all');

  const counts = {
    all: matches.length,
    live: matches.filter((m) => m.dayGroup === 'live' || m.status === 'live').length,
    today: matches.filter((m) => m.dayGroup === 'today').length,
    yesterday: matches.filter((m) => m.dayGroup === 'yesterday').length,
    upcoming: matches.filter((m) => m.dayGroup === 'upcoming' || m.status === 'upcoming').length,
  };

  const visible = matches.filter((m) => {
    if (filter === 'all') return true;
    if (filter === 'live') return m.dayGroup === 'live' || m.status === 'live';
    if (filter === 'upcoming') return m.dayGroup === 'upcoming' || m.status === 'upcoming';
    return m.dayGroup === filter;
  });

  const filters: Array<{ id: MatchFilter; label: string }> = [
    { id: 'all', label: `All (${counts.all})` },
    { id: 'live', label: `Live (${counts.live})` },
    { id: 'today', label: `Today (${counts.today})` },
    { id: 'yesterday', label: `Yesterday (${counts.yesterday})` },
    { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
  ];

  return (
    <section className="match-hub" aria-label="All matches schedule and scores">
      <div className="match-filter-row" role="tablist" aria-label="Filter matches">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`filter-pill ${filter === f.id ? 'active' : ''} ${f.id === 'live' ? 'is-live' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.id === 'live' && <span className="filter-dot" />}
            {f.label}
          </button>
        ))}
      </div>

      <div className="match-strip" role="list" aria-label="Matches">
        {visible.length === 0 ? (
          <p className="muted small pad">No matches in this category.</p>
        ) : (
          visible.map((m) => {
            const isSelected = m.id === selectedMatchId;
            const isLive = m.status === 'live' || m.dayGroup === 'live';
            const isUpcoming = m.status === 'upcoming';
            const inn1 = m.innings[1];
            const inn2 = m.innings[2];

            return (
              <button
                key={m.id}
                type="button"
                role="listitem"
                onClick={() => onSelectMatch(m.id)}
                className={`hub-match-card ${isSelected ? 'selected' : ''} ${isLive ? 'live-card' : ''}`}
                aria-pressed={isSelected}
              >
                <div className="hub-card-top">
                  <span className={`hub-status ${isLive ? 'live' : isUpcoming ? 'upcoming' : 'done'}`}>
                    {isLive ? (
                      <>
                        <Radio size={10} /> LIVE
                      </>
                    ) : isUpcoming ? (
                      <>
                        <Calendar size={10} /> UPCOMING
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={10} /> {m.dayGroup === 'yesterday' ? 'YESTERDAY' : 'TODAY'}
                      </>
                    )}
                  </span>
                  <span className="hub-series">{m.series}</span>
                </div>

                <div className="hub-team-row">
                  <span className="hub-team-code">{m.team1.code}</span>
                  <span className="hub-team-score">
                    {isUpcoming ? (
                      <span className="muted tiny">—</span>
                    ) : (
                      <>
                        {inn1.runs}/{inn1.wickets} <small>({inn1.overs})</small>
                      </>
                    )}
                  </span>
                </div>

                <div className="hub-team-row">
                  <span className="hub-team-code">{m.team2.code}</span>
                  <span className="hub-team-score">
                    {isUpcoming ? (
                      <span className="muted tiny">—</span>
                    ) : inn2.legalBalls > 0 || inn2.runs > 0 || m.currentInnings === 2 ? (
                      <>
                        {inn2.runs}/{inn2.wickets} <small>({inn2.overs})</small>
                      </>
                    ) : (
                      <span className="muted tiny">Yet to bat</span>
                    )}
                  </span>
                </div>

                <div className="hub-card-foot">
                  {isUpcoming ? (
                    <span className="hub-foot-text muted">
                      <Clock size={10} /> {formatSchedule(m.scheduledAt)}
                    </span>
                  ) : m.result ? (
                    <span className="hub-foot-text result">{m.result}</span>
                  ) : m.score.target && m.score.runsNeeded !== null ? (
                    <span className="hub-foot-text chase">
                      Need {m.score.runsNeeded} off {m.score.ballsRemaining}b
                    </span>
                  ) : (
                    <span className="hub-foot-text muted">{m.venue}</span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
}
