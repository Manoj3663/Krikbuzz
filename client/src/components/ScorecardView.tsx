import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { MatchScorecard } from '../types';
import { ballPillClass } from './ScoreboardHero';

interface ScorecardViewProps {
  match: MatchScorecard;
}

export function ScorecardView({ match }: ScorecardViewProps) {
  const [selectedInn, setSelectedInn] = useState<1 | 2>(match.currentInnings === 2 ? 2 : 1);
  const inn = match.innings[selectedInn];

  return (
    <div className="scorecard-wrap">
      <div className="segmented" role="tablist" aria-label="Select innings">
        <button
          type="button"
          role="tab"
          aria-selected={selectedInn === 1}
          className={selectedInn === 1 ? 'active' : ''}
          onClick={() => setSelectedInn(1)}
        >
          {match.team1.code} {match.innings[1].runs}/{match.innings[1].wickets} ({match.innings[1].overs})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={selectedInn === 2}
          className={selectedInn === 2 ? 'active' : ''}
          onClick={() => setSelectedInn(2)}
        >
          {match.team2.code} {match.innings[2].runs}/{match.innings[2].wickets} ({match.innings[2].overs})
        </button>
      </div>

      {match.summaries
        .filter((s) => s.innings === selectedInn)
        .map((s) => (
          <div className="summary-card" key={`${s.round}-${s.innings}`}>
            <div className="summary-card-head">
              <Sparkles size={15} />
              <strong>AI Innings {s.innings} Highlights</strong>
            </div>
            <p className="summary-text">{s.summary}</p>
            <ul className="summary-highlights">
              {s.highlights.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </div>
        ))}

      {/* Batting Card */}
      <div className="table-card">
        <div className="table-head-row">
          <h3>{inn.teamName} Batting</h3>
          <span className="muted small">
            {inn.runs}/{inn.wickets} ({inn.overs} ov • RR {inn.runRate})
          </span>
        </div>

        {inn.battingCard.length === 0 ? (
          <p className="muted small pad">This innings has not started yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Batter</th>
                  <th className="num">R</th>
                  <th className="num">B</th>
                  <th className="num">4s</th>
                  <th className="num">6s</th>
                  <th className="num">SR</th>
                </tr>
              </thead>
              <tbody>
                {inn.battingCard.map((b) => (
                  <tr key={b.name}>
                    <td>
                      <div className="batter-cell">
                        <span className={b.out ? '' : 'not-out-name'}>
                          {b.name}
                          {!b.out ? '*' : ''}
                        </span>
                        <span className="dismissal-text">{b.dismissal}</span>
                      </div>
                    </td>
                    <td className="num bold">{b.runs}</td>
                    <td className="num muted">{b.balls}</td>
                    <td className="num">{b.fours}</td>
                    <td className="num">{b.sixes}</td>
                    <td className="num muted">{b.strikeRate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="extras-footer">
          <span>
            Extras <strong>{inn.extras.total}</strong>{' '}
            <small className="muted">
              (wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes})
            </small>
          </span>
          <span>
            4s: <strong>{inn.fours}</strong> • 6s: <strong>{inn.sixes}</strong>
          </span>
        </div>
      </div>

      {/* Bowling Card */}
      <div className="table-card">
        <div className="table-head-row">
          <h3>Bowling</h3>
        </div>
        {inn.bowlingCard.length === 0 ? (
          <p className="muted small pad">No overs bowled yet.</p>
        ) : (
          <div className="table-scroll">
            <table className="stat-table">
              <thead>
                <tr>
                  <th>Bowler</th>
                  <th className="num">O</th>
                  <th className="num">R</th>
                  <th className="num">W</th>
                  <th className="num">Econ</th>
                </tr>
              </thead>
              <tbody>
                {inn.bowlingCard.map((bw) => (
                  <tr key={bw.name}>
                    <td>{bw.name}</td>
                    <td className="num">{bw.overs}</td>
                    <td className="num">{bw.runs}</td>
                    <td className="num bold">{bw.wickets}</td>
                    <td className="num muted">{bw.economy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Over-by-over breakdown */}
      {inn.oversSummary.length > 0 && (
        <div className="table-card">
          <div className="table-head-row">
            <h3>Over by Over</h3>
          </div>
          <div className="overs-breakdown">
            {inn.oversSummary.map((ov) => (
              <div className="over-row" key={ov.over}>
                <div className="over-row-meta">
                  <strong>Ov {ov.over}</strong>
                  <span className="bucket-tag">{ov.bucket}</span>
                </div>
                <div className="over-row-balls">
                  {ov.balls.map((b) => (
                    <span key={b.seq} className={ballPillClass(b.label, b.isWicket)}>
                      {b.label}
                    </span>
                  ))}
                </div>
                <span className="over-row-total">
                  {ov.runs}r {ov.wickets > 0 ? `/ ${ov.wickets}w` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fall of Wickets */}
      {inn.fallOfWickets.length > 0 && (
        <div className="table-card">
          <div className="table-head-row">
            <h3>Fall of Wickets</h3>
          </div>
          <div className="fow-list">
            {inn.fallOfWickets.map((f) => (
              <span className="fow-chip" key={f.wicketNumber}>
                <strong>
                  {f.runs}-{f.wicketNumber}
                </strong>{' '}
                {f.player} ({f.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
