import { TEAMS } from './teams.js';
import {
  buildMatchScorecard,
  scorePredictionBucket,
  serializeBall,
} from './cricket.js';
import { generateBallCommentary, generateInningsSummary } from './ai.js';
import { config } from './config.js';

export function getDeliveryTiming(ball, timingConfig) {
  if (ball?.isWicket) {
    return { delayMs: timingConfig.wicketDelayMs, reason: 'wicket' };
  }
  if (ball?.runsBat === 4 || ball?.runsBat === 6) {
    return { delayMs: timingConfig.boundaryDelayMs, reason: ball.runsBat === 6 ? 'six' : 'four' };
  }
  if (ball?.runsBat === 3) {
    return { delayMs: timingConfig.threeRunDelayMs, reason: 'three_runs' };
  }
  if (ball?.runsBat === 2) {
    return { delayMs: timingConfig.twoRunDelayMs, reason: 'two_runs' };
  }
  if (ball?.runsBat === 1) {
    return { delayMs: timingConfig.oneRunDelayMs, reason: 'one_run' };
  }
  return { delayMs: timingConfig.oneRunDelayMs, reason: 'normal' };
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateDeliveryOutcome(override = null) {
  if (override && typeof override === 'object') {
    const runsBat = Number(override.runsBat ?? override.runs ?? 0);
    const extraType = override.extraType || null;
    const extras = Number(override.extras ?? (extraType === 'wide' || extraType === 'noball' ? 1 : 0));
    const isLegal = extraType !== 'wide' && extraType !== 'noball';
    const isWicket = Boolean(override.isWicket);
    const wicketType = isWicket ? override.wicketType || 'caught' : null;
    const totalRuns = runsBat + extras;
    const label = isWicket
      ? 'W'
      : extraType === 'wide'
      ? extras > 1 ? `${extras}wd` : 'WD'
      : extraType === 'noball'
      ? runsBat > 0 ? `${totalRuns}nb` : 'NB'
      : extraType === 'bye'
      ? `${extras}b`
      : extraType === 'legbye'
      ? `${extras}lb`
      : String(runsBat);
    return { runsBat, extras, extraType, isLegal, isWicket, wicketType, totalRuns, label };
  }

  // Realistic high-energy T5 cricket distribution
  const r = Math.random();
  if (r < 0.23) {
    return { runsBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 0, label: '0' };
  }
  if (r < 0.50) {
    return { runsBat: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 1, label: '1' };
  }
  if (r < 0.62) {
    return { runsBat: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 2, label: '2' };
  }
  if (r < 0.65) {
    return { runsBat: 3, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 3, label: '3' };
  }
  if (r < 0.78) {
    return { runsBat: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 4, label: '4' };
  }
  if (r < 0.87) {
    return { runsBat: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, totalRuns: 6, label: '6' };
  }
  if (r < 0.91) {
    return { runsBat: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, totalRuns: 1, label: 'WD' };
  }
  if (r < 0.935) {
    const batOnNb = Math.random() < 0.5 ? 1 : Math.random() < 0.6 ? 4 : 0;
    const total = 1 + batOnNb;
    return {
      runsBat: batOnNb,
      extras: 1,
      extraType: 'noball',
      isLegal: false,
      isWicket: false,
      wicketType: null,
      totalRuns: total,
      label: batOnNb > 0 ? `${total}nb` : 'NB',
    };
  }
  if (r < 0.95) {
    return { runsBat: 0, extras: 1, extraType: 'legbye', isLegal: true, isWicket: false, wicketType: null, totalRuns: 1, label: '1lb' };
  }
  const wicketType = pickRandom(['caught', 'bowled', 'lbw', 'caught', 'run out']);
  return { runsBat: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType, totalRuns: 0, label: 'W' };
}

/**
 * Reconstructs striker, non-striker, next batsman index, current over & bowler
 * directly from persisted balls so restarts never corrupt match continuity!
 */
function deriveNextBallContext(match, rawRoundBalls) {
  const maxOvers = Number(match.max_overs || 5);
  const inn1Balls = rawRoundBalls.filter((b) => b.innings === 1);
  const inn2Balls = rawRoundBalls.filter((b) => b.innings === 2);

  const inn1Legal = inn1Balls.filter((b) => b.is_legal).length;
  const inn1Wickets = inn1Balls.filter((b) => b.is_wicket).length;
  const inn1Runs = inn1Balls.reduce((s, b) => s + Number(b.total_runs), 0);
  const inn1Done = inn1Legal >= maxOvers * 6 || inn1Wickets >= 10;

  const inn2Legal = inn2Balls.filter((b) => b.is_legal).length;
  const inn2Wickets = inn2Balls.filter((b) => b.is_wicket).length;
  const inn2Runs = inn2Balls.reduce((s, b) => s + Number(b.total_runs), 0);
  const inn2Done = inn1Done && (inn2Legal >= maxOvers * 6 || inn2Wickets >= 10 || inn2Runs >= inn1Runs + 1);

  if (inn2Done) {
    return { roundCompleted: true };
  }

  const innings = inn1Done ? 2 : 1;
  const battingCode = innings === 1 ? match.team1_code : match.team2_code;
  const bowlingCode = innings === 1 ? match.team2_code : match.team1_code;
  const battingTeam = TEAMS[battingCode] || TEAMS.IND;
  const bowlingTeam = TEAMS[bowlingCode] || TEAMS.AUS;
  const innBalls = innings === 1 ? inn1Balls : inn2Balls;

  // Replay batting order & strike rotation cleanly
  let striker = battingTeam.players[0];
  let nonStriker = battingTeam.players[1];
  let nextBatIdx = 2;
  let legalInInnings = 0;

  for (const b of innBalls) {
    striker = b.batsman;
    nonStriker = b.non_striker;

    if (b.is_wicket) {
      const dismissed = b.dismissed_batsman || striker;
      const incoming = battingTeam.players[nextBatIdx] || battingTeam.players[battingTeam.players.length - 1];
      nextBatIdx += 1;
      if (dismissed === striker) striker = incoming;
      else nonStriker = incoming;
    } else {
      // Rotate strike on odd runs scored off bat or byes/legbyes
      const rotRuns = b.extra_type === 'bye' || b.extra_type === 'legbye' ? Number(b.extras) : Number(b.runs_bat);
      if (rotRuns % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }

    if (b.is_legal) {
      legalInInnings += 1;
      if (legalInInnings % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }
  }

  const overNum = Math.floor(legalInInnings / 6) + 1;
  const ballInOver = (legalInInnings % 6) + 1;
  const bowler = bowlingTeam.bowlers[(overNum - 1) % bowlingTeam.bowlers.length];

  return {
    roundCompleted: false,
    innings,
    overNum,
    ballInOver,
    battingCode,
    bowlingCode,
    striker,
    nonStriker,
    bowler,
  };
}

export function createMatchSimulator({
  store,
  pubsub,
  matchId = 'demo',
  enabled = config.simulatorEnabled,
  intervalMs = config.simulatorIntervalMs,
  boundaryDelayMs = config.simulatorBoundaryDelayMs,
  wicketDelayMs = config.simulatorWicketDelayMs,
  oneRunDelayMs = config.simulatorOneRunDelayMs,
  twoRunDelayMs = config.simulatorTwoRunDelayMs,
  threeRunDelayMs = config.simulatorThreeRunDelayMs,
}) {
  let timer = null;
  let running = false;
  let isProcessing = false;
  let nextBallAt = null;
  let nextReason = 'normal';

  function broadcastSchedule(delayMs, reason) {
    nextBallAt = Date.now() + delayMs;
    nextReason = reason;
    pubsub.publish(matchId, {
      type: 'next_ball_in',
      matchId,
      delayMs,
      nextBallAt,
      reason,
    });
  }

  function clearScheduledTick() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function scheduleNextTick(delayMs = intervalMs, reason = 'normal') {
    clearScheduledTick();
    if (!running) return;
    broadcastSchedule(delayMs, reason);
    timer = setTimeout(() => { void tick(); }, delayMs);
    timer.unref?.();
  }

  function getDelayForBall(ball, activeInnState, scorecard) {
    const deliveryTiming = getDeliveryTiming(ball, {
      boundaryDelayMs,
      wicketDelayMs,
      oneRunDelayMs,
      twoRunDelayMs,
      threeRunDelayMs,
    });
    if (deliveryTiming.reason === 'wicket') {
      return deliveryTiming;
    }
    if (scorecard.status === 'completed') {
      return { delayMs: boundaryDelayMs, reason: 'match_break' };
    }
    if (activeInnState.completed) {
      return { delayMs: boundaryDelayMs, reason: 'innings_break' };
    }
    return deliveryTiming;
  }

  async function scorePredictionsForOver(round, innings, overNum) {
    const pending = await store.getPendingPredictionsForOver(matchId, round, innings, overNum);
    if (pending.length === 0) return [];
    const overBalls = await store.getOverBalls(matchId, round, innings, overNum);
    const actualRuns = overBalls.reduce((s, b) => s + Number(b.total_runs), 0);

    const results = [];
    for (const p of pending) {
      const { actualBucket, points, outcome } = scorePredictionBucket(p.bucket, actualRuns);
      await store.scorePrediction(p.id, actualRuns, actualBucket, points);
      results.push({
        predictionId: p.id,
        userId: p.user_id,
        userName: p.user_name,
        innings,
        over: overNum,
        predictedBucket: p.bucket,
        actualRuns,
        actualBucket,
        points,
        outcome,
      });
    }

    const leaderboard = await store.getLeaderboard(matchId);
    pubsub.publish(matchId, {
      type: 'prediction_scored',
      matchId,
      round,
      innings,
      over: overNum,
      actualRuns,
      results,
      leaderboard,
    });
    return results;
  }

  async function triggerInningsSummaryAsync(round, inningsNum, teamName, inningsState) {
    try {
      const { summary, highlights } = await generateInningsSummary(inningsNum, inningsState, teamName);
      const saved = await store.saveInningsSummary({
        matchId,
        round,
        innings: inningsNum,
        battingTeam: teamName,
        runs: inningsState.runs,
        wickets: inningsState.wickets,
        overs: inningsState.overs,
        summary,
        highlights,
      });
      pubsub.publish(matchId, {
        type: 'innings_summary',
        matchId,
        ...saved,
      });
    } catch (err) {
      console.error('[simulator] innings summary failed:', err);
    }
  }

  async function triggerCommentaryAsync(ball) {
    try {
      const commentary = await generateBallCommentary(ball);
      if (!commentary) return;
      await store.updateBallCommentary(matchId, ball.seq, commentary);
      pubsub.publish(matchId, {
        type: 'commentary',
        matchId,
        seq: ball.seq,
        commentary,
      });
    } catch (err) {
      console.error('[simulator] commentary generation failed:', err);
    }
  }

  async function bowlNextBall({ outcomeOverride = null, forceAdvanceIfCompleted = true } = {}) {
    const match = await store.getMatch(matchId);
    if (!match) throw new Error(`Match ${matchId} not found`);

    let rawRoundBalls = await store.getRoundBalls(matchId, match.current_round);
    let ctx = deriveNextBallContext(match, rawRoundBalls);

    // Loop seamlessly into a new round while keeping `seq` strictly monotonically increasing!
    if (ctx.roundCompleted) {
      if (!forceAdvanceIfCompleted) {
        return { matchCompleted: true, ball: null };
      }
      const nextMatch = await store.advanceMatchRound(matchId, 'live');
      rawRoundBalls = [];
      ctx = deriveNextBallContext(nextMatch, rawRoundBalls);
      pubsub.publish(matchId, {
        type: 'round_started',
        matchId,
        round: nextMatch.current_round,
        lastSeq: nextMatch.last_seq,
      });
    }

    const currentMatch = await store.getMatch(matchId);
    const outcome = generateDeliveryOutcome(outcomeOverride);

    const insertedRow = await store.insertBallAtomic(matchId, {
      round: currentMatch.current_round,
      innings: ctx.innings,
      overNum: ctx.overNum,
      ballInOver: ctx.ballInOver,
      isLegal: outcome.isLegal,
      battingTeam: ctx.battingCode,
      bowlingTeam: ctx.bowlingCode,
      batsman: ctx.striker,
      nonStriker: ctx.nonStriker,
      bowler: ctx.bowler,
      runsBat: outcome.runsBat,
      extras: outcome.extras,
      extraType: outcome.extraType,
      totalRuns: outcome.totalRuns,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType,
      dismissedBatsman: outcome.isWicket ? ctx.striker : null,
      label: outcome.label,
      commentary: null,
      createdAt: Date.now(),
    });

    const ball = serializeBall(insertedRow);

    // 1. Immediately fan out ball to every WebSocket client (zero waiting on AI!)
    pubsub.publish(matchId, ball);

    // 2. Fire async AI commentary generation (non-blocking)
    void triggerCommentaryAsync(ball);

    // 3. Recompute scorecard & handle over completion / innings end / predictions scoring
    const updatedBalls = [...rawRoundBalls, insertedRow];
    const summaries = await store.getInningsSummaries(matchId, currentMatch.current_round);
    const scorecard = buildMatchScorecard(currentMatch, updatedBalls, summaries);
    const activeInnState = scorecard.innings[ctx.innings];
    const overEntry = activeInnState.oversSummary.find((o) => o.over === ctx.overNum);

    // Score predictions immediately when the over completes (6 legal balls or innings ends mid-over)
    if ((overEntry && overEntry.completed) || activeInnState.completed) {
      await scorePredictionsForOver(currentMatch.current_round, ctx.innings, ctx.overNum);
    }

    // G2: Generate AI innings summary when innings ends
    const innJustEnded =
      activeInnState.completed &&
      !summaries.some((s) => s.innings === ctx.innings);
    if (innJustEnded) {
      const teamName = ctx.innings === 1 ? currentMatch.team1_name : currentMatch.team2_name;
      void triggerInningsSummaryAsync(currentMatch.current_round, ctx.innings, teamName, activeInnState);
    }

    const nextTiming = getDelayForBall(ball, activeInnState, scorecard);
    if (running && !currentMatch.simulator_paused) {
      scheduleNextTick(nextTiming.delayMs, nextTiming.reason);
    }

    return { ball, scorecard, nextDelayMs: nextTiming.delayMs, nextReason: nextTiming.reason };
  }

  async function tick() {
    timer = null;
    if (!running || isProcessing) return;
    const match = await store.getMatch(matchId);
    if (!match || match.simulator_paused) {
      nextBallAt = null;
      return;
    }

    isProcessing = true;
    try {
      await bowlNextBall();
    } catch (err) {
      console.error('[simulator] tick error:', err.message);
      scheduleNextTick(intervalMs, 'normal');
    } finally {
      isProcessing = false;
    }
  }

  return {
    async start() {
      if (!enabled || running) return;
      running = true;
      // Seed at least 1 ball on cold start so fresh visitors see a live match right away
      const match = await store.getMatch(matchId);
      if (match && match.last_seq === 0) {
        try {
          await bowlNextBall();
        } catch (err) {
          console.error('[simulator] initial ball error:', err.message);
          scheduleNextTick(intervalMs, 'normal');
        }
      } else {
        scheduleNextTick(intervalMs, 'normal');
      }
      console.log(
        `[simulator] Live ball simulator started for match "${matchId}" (normal=${intervalMs}ms, boundary=${boundaryDelayMs}ms)`
      );
    },
    stop() {
      running = false;
      clearScheduledTick();
      nextBallAt = null;
    },
    bowlNextBall,
    getNextTiming() {
      return { nextBallAt, reason: nextReason };
    },
    async pause() {
      clearScheduledTick();
      nextBallAt = null;
      return await store.setMatchPaused(matchId, true);
    },
    async resume() {
      const updated = await store.setMatchPaused(matchId, false);
      if (running) scheduleNextTick(intervalMs, 'normal');
      return updated;
    },
    async resetRound() {
      clearScheduledTick();
      const nextMatch = await store.advanceMatchRound(matchId, 'live');
      pubsub.publish(matchId, {
        type: 'round_started',
        matchId,
        round: nextMatch.current_round,
        lastSeq: nextMatch.last_seq,
      });
      return await bowlNextBall();
    },
  };
}
