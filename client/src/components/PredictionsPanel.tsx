import { useState } from 'react';
import { Trophy, Target, Lock, CheckCircle2, AlertCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import type { LeaderboardEntry, MatchScorecard, PredictionRecord, User } from '../types';

interface PredictionsPanelProps {
  match: MatchScorecard;
  user: User | null;
  myPredictions: PredictionRecord[];
  leaderboard: LeaderboardEntry[];
  onRequireAuth: () => void;
  onPredicted: (pred: PredictionRecord) => void;
}

const BUCKET_META: Array<{ id: '0-5' | '6-10' | '11+'; title: string; subtitle: string }> = [
  { id: '0-5', title: '0–5', subtitle: 'Tight over' },
  { id: '6-10', title: '6–10', subtitle: 'Balanced' },
  { id: '11+', title: '11+', subtitle: 'Big over!' },
];

export function PredictionsPanel({
  match,
  user,
  myPredictions,
  leaderboard,
  onRequireAuth,
  onPredicted,
}: PredictionsPanelProps) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const win = match.predictionWindow;
  const existingForWindow = win
    ? myPredictions.find(
        (p) => p.round === match.currentRound && p.innings === win.innings && p.over === win.over
      )
    : null;

  async function submitBucket(bucket: '0-5' | '6-10' | '11+') {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (!win) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.placePrediction(match.id, {
        innings: win.innings,
        over: win.over,
        bucket,
      });
      onPredicted(res.prediction);
      setFeedback({
        type: 'ok',
        text: `Locked in "${bucket}" for Innings ${win.innings}, Over ${win.over}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not place prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="panel-stack">
      {/* Prediction Card */}
      <section className="card-block" aria-label="Over predictions">
        <div className="card-head">
          <div className="card-title-row">
            <Target size={16} className="accent-icon" />
            <h3>Predict Next Over</h3>
          </div>
          <span className="muted tiny">10 pts exact • 3 pts next</span>
        </div>

        {!win ? (
          <div className="inline-alert">
            <Lock size={15} />
            <span>No upcoming overs left in this round. Next round opens shortly!</span>
          </div>
        ) : (
          <>
            <div className="pred-window-meta">
              <span className="pred-target">
                Innings <strong>{win.innings}</strong> • Over <strong>{win.over}</strong>
              </span>
              <span className="muted tiny">{win.lockReason}</span>
            </div>

            {existingForWindow ? (
              <div className="pred-locked-box">
                <CheckCircle2 size={16} />
                <div>
                  <strong>Your pick: {existingForWindow.bucket} runs</strong>
                  <span className="muted tiny block">
                    {existingForWindow.status === 'scored'
                      ? `Scored: ${existingForWindow.points} pts (actual ${existingForWindow.actualRuns} runs)`
                      : 'Waiting for over to finish…'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="bucket-grid">
                {BUCKET_META.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="bucket-btn"
                    disabled={submitting}
                    onClick={() => submitBucket(b.id)}
                  >
                    <span className="bucket-val">{b.title}</span>
                    <span className="bucket-sub">{b.subtitle}</span>
                  </button>
                ))}
              </div>
            )}

            {!user && (
              <p className="muted tiny center">
                <button type="button" className="text-link" onClick={onRequireAuth}>
                  Sign in
                </button>{' '}
                to save your pick and earn leaderboard points.
              </p>
            )}
          </>
        )}

        {feedback && (
          <div className={`inline-alert ${feedback.type === 'err' ? 'error' : 'success'}`} role="status">
            {feedback.type === 'err' ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {user && myPredictions.length > 0 && (
          <div className="my-preds">
            <span className="muted tiny uppercase">Your recent picks</span>
            <div className="my-pred-list">
              {myPredictions.slice(0, 4).map((p) => (
                <div className="my-pred-row" key={p.id}>
                  <span>
                    R{p.round} • I{p.innings} Ov{p.over} → <strong>{p.bucket}</strong>
                  </span>
                  {p.status === 'scored' ? (
                    <span className={`pts-pill ${p.points === 10 ? 'exact' : p.points === 3 ? 'close' : 'miss'}`}>
                      {p.points > 0 ? `+${p.points}` : '0'} pts ({p.actualRuns}r)
                    </span>
                  ) : (
                    <span className="pts-pill pending">Pending</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Leaderboard */}
      <section className="card-block" aria-label="Prediction leaderboard">
        <div className="card-head">
          <div className="card-title-row">
            <Trophy size={16} className="gold-icon" />
            <h3>Live Leaderboard</h3>
          </div>
          <span className="muted tiny">{leaderboard.length} fans</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="muted small pad-v">
            No predictions scored yet. Predict the next over to claim #1!
          </p>
        ) : (
          <ol className="lb-list">
            {leaderboard.slice(0, 10).map((entry) => (
              <li
                key={entry.userId}
                className={`lb-row ${user?.id === entry.userId ? 'me' : ''}`}
              >
                <span className={`lb-rank rank-${entry.rank}`}>{entry.rank}</span>
                <div className="lb-info">
                  <span className="lb-name">
                    {entry.name}
                    {user?.id === entry.userId ? ' (you)' : ''}
                  </span>
                  <span className="muted tiny">
                    {entry.exactHits} exact • {entry.closeHits} close • {entry.totalPredictions} picks
                  </span>
                </div>
                <span className="lb-pts">{entry.points}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
