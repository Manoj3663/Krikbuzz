export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

export function runsToBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(predictedBucket, actualRuns) {
  const actualBucket = runsToBucket(actualRuns);
  const predIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const actualIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (predIdx === -1 || actualIdx === -1) {
    return { actualBucket, points: 0, outcome: 'invalid' };
  }
  const diff = Math.abs(predIdx - actualIdx);
  if (diff === 0) return { actualBucket, points: 10, outcome: 'exact' };
  if (diff === 1) return { actualBucket, points: 3, outcome: 'close' };
  return { actualBucket, points: 0, outcome: 'miss' };
}

export function formatOvers(legalBalls) {
  const completed = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completed}.${rem}`;
}

export function formatRunRate(runs, legalBalls) {
  if (legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function serializeBall(row) {
  if (!row) return null;
  return {
    type: 'ball',
    matchId: row.match_id,
    seq: Number(row.seq),
    round: Number(row.round),
    innings: Number(row.innings),
    over: Number(row.over_num),
    ballInOver: Number(row.ball_in_over),
    isLegal: Boolean(row.is_legal),
    battingTeam: row.batting_team,
    bowlingTeam: row.bowling_team,
    batsman: row.batsman,
    nonStriker: row.non_striker,
    bowler: row.bowler,
    runsBat: Number(row.runs_bat),
    extras: Number(row.extras),
    extraType: row.extra_type || null,
    totalRuns: Number(row.total_runs),
    isWicket: Boolean(row.is_wicket),
    wicketType: row.wicket_type || null,
    dismissedBatsman: row.dismissed_batsman || null,
    label: row.label,
    commentary: row.commentary || null,
    createdAt: Number(row.created_at),
  };
}

function emptyBattingEntry(name) {
  return { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: '0.0', out: false, dismissal: 'not out' };
}

function emptyBowlingEntry(name) {
  return { name, legalBalls: 0, overs: '0.0', runs: 0, wickets: 0, wides: 0, noBalls: 0, economy: '0.00' };
}

export function computeInningsState(balls, maxOvers = 5, target = null) {
  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();
  const fallOfWickets = [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  let lastBall = null;

  for (const b of balls) {
    lastBall = b;
    const total = Number(b.totalRuns ?? b.total_runs ?? 0);
    const runsBat = Number(b.runsBat ?? b.runs_bat ?? 0);
    const ext = Number(b.extras ?? 0);
    const extraType = b.extraType ?? b.extra_type ?? null;
    const isLegal = Boolean(b.isLegal ?? b.is_legal);
    const isWicket = Boolean(b.isWicket ?? b.is_wicket);
    const overNum = Number(b.over ?? b.over_num);
    const batName = b.batsman;
    const nonStrikerName = b.nonStriker ?? b.non_striker;
    const bowlName = b.bowler;

    runs += total;
    if (isLegal) legalBalls += 1;
    if (runsBat === 4) fours += 1;
    if (runsBat === 6) sixes += 1;

    extras.total += ext;
    if (extraType === 'wide') extras.wides += ext;
    else if (extraType === 'noball') extras.noBalls += ext;
    else if (extraType === 'bye') extras.byes += ext;
    else if (extraType === 'legbye') extras.legByes += ext;

    // Batting stats
    if (!battersMap.has(batName)) battersMap.set(batName, emptyBattingEntry(batName));
    if (nonStrikerName && !battersMap.has(nonStrikerName)) {
      battersMap.set(nonStrikerName, emptyBattingEntry(nonStrikerName));
    }
    const bat = battersMap.get(batName);
    bat.runs += runsBat;
    // Wides do not count as ball faced
    if (extraType !== 'wide') bat.balls += 1;
    if (runsBat === 4) bat.fours += 1;
    if (runsBat === 6) bat.sixes += 1;

    // Bowling stats
    if (!bowlersMap.has(bowlName)) bowlersMap.set(bowlName, emptyBowlingEntry(bowlName));
    const bowl = bowlersMap.get(bowlName);
    if (isLegal) bowl.legalBalls += 1;
    // Byes & leg-byes are not charged to the bowler
    if (extraType !== 'bye' && extraType !== 'legbye') {
      bowl.runs += total;
    }
    if (extraType === 'wide') bowl.wides += 1;
    if (extraType === 'noball') bowl.noBalls += 1;

    if (isWicket) {
      wickets += 1;
      const wicketType = b.wicketType ?? b.wicket_type ?? 'out';
      const dismissed = b.dismissedBatsman ?? b.dismissed_batsman ?? batName;
      if (!battersMap.has(dismissed)) battersMap.set(dismissed, emptyBattingEntry(dismissed));
      const dEntry = battersMap.get(dismissed);
      dEntry.out = true;
      dEntry.dismissal = wicketType === 'run out' ? 'run out' : `${wicketType} b ${bowlName}`;
      if (wicketType !== 'run out') bowl.wickets += 1;
      fallOfWickets.push({
        wicketNumber: wickets,
        runs,
        overs: formatOvers(legalBalls),
        player: dismissed,
        dismissal: dEntry.dismissal,
      });
    }

    // Over breakdown
    if (!oversMap.has(overNum)) {
      oversMap.set(overNum, {
        over: overNum,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        completed: false,
        bucket: '0-5',
        balls: [],
      });
    }
    const ov = oversMap.get(overNum);
    ov.runs += total;
    if (isWicket) ov.wickets += 1;
    if (isLegal) ov.legalBalls += 1;
    ov.bucket = runsToBucket(ov.runs);
    ov.completed = ov.legalBalls >= 6;
    ov.balls.push({
      seq: Number(b.seq),
      label: b.label,
      totalRuns: total,
      isWicket,
      isLegal,
      extraType,
    });
  }

  const maxLegalBalls = maxOvers * 6;
  const completed =
    wickets >= 10 ||
    legalBalls >= maxLegalBalls ||
    (target !== null && runs >= target);

  // If innings completed mid-over, mark that final over completed for scoring
  if (completed && lastBall) {
    const finalOverNum = Number(lastBall.over ?? lastBall.over_num);
    if (oversMap.has(finalOverNum)) {
      oversMap.get(finalOverNum).completed = true;
    }
  }

  const battingCard = [...battersMap.values()].map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? ((b.runs * 100) / b.balls).toFixed(1) : '0.0',
  }));

  const bowlingCard = [...bowlersMap.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? ((bw.runs * 6) / bw.legalBalls).toFixed(2) : '0.00',
  }));

  const oversSummary = [...oversMap.values()].sort((a, b) => a.over - b.over);

  // Required rate if chasing
  let required = null;
  if (target !== null) {
    const runsNeeded = Math.max(0, target - runs);
    const ballsRemaining = Math.max(0, maxLegalBalls - legalBalls);
    required = {
      target,
      runsNeeded,
      ballsRemaining,
      requiredRate: ballsRemaining > 0 ? ((runsNeeded * 6) / ballsRemaining).toFixed(2) : runsNeeded > 0 ? '∞' : '0.00',
    };
  }

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: formatRunRate(runs, legalBalls),
    fours,
    sixes,
    extras,
    completed,
    battingCard,
    bowlingCard,
    oversSummary,
    fallOfWickets,
    required,
    battingTeam: lastBall ? (lastBall.battingTeam ?? lastBall.batting_team) : null,
    bowlingTeam: lastBall ? (lastBall.bowlingTeam ?? lastBall.bowling_team) : null,
    lastBall: lastBall ? (lastBall.type === 'ball' ? lastBall : serializeBall(lastBall)) : null,
  };
}

export function buildMatchScorecard(match, rawRoundBalls, summaries = []) {
  const balls = rawRoundBalls.map(serializeBall);
  const inn1Balls = balls.filter((b) => b.innings === 1);
  const inn2Balls = balls.filter((b) => b.innings === 2);

  const maxOvers = Number(match.max_overs || 5);
  const inn1 = computeInningsState(inn1Balls, maxOvers, null);
  const target = inn1.completed ? inn1.runs + 1 : null;
  const inn2 = computeInningsState(inn2Balls, maxOvers, target);

  let currentInnings = 1;
  if (inn2Balls.length > 0 || inn1.completed) {
    currentInnings = 2;
  }

  const active = currentInnings === 1 ? inn1 : inn2;
  const matchCompleted = currentInnings === 2 && inn2.completed;

  let result = null;
  if (matchCompleted) {
    if (inn2.runs >= inn1.runs + 1) {
      const wicketsLeft = 10 - inn2.wickets;
      result = `${match.team2_name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
    } else if (inn1.runs > inn2.runs) {
      const margin = inn1.runs - inn2.runs;
      result = `${match.team1_name} won by ${margin} run${margin === 1 ? '' : 's'}`;
    } else {
      result = 'Match Tied!';
    }
  }

  // Next open prediction over: the first over >= current that has NOT started yet
  let predictionWindow = null;
  if (!matchCompleted) {
    const startedOvers = active.oversSummary.map((o) => o.over);
    const highestStarted = startedOvers.length ? Math.max(...startedOvers) : 0;
    let nextOver = highestStarted + 1;
    let nextInnings = currentInnings;

    if (nextOver > maxOvers) {
      if (currentInnings === 1) {
        nextInnings = 2;
        nextOver = 1;
      } else {
        nextOver = null;
      }
    }

    if (nextOver !== null) {
      predictionWindow = {
        innings: nextInnings,
        over: nextOver,
        isOpen: true,
        lockReason: `Locks when Innings ${nextInnings}, Over ${nextOver} begins`,
        buckets: VALID_BUCKETS,
      };
    }
  }

  // Current over balls for visual pill strip
  const currentOverNum = active.oversSummary.length
    ? active.oversSummary[active.oversSummary.length - 1].over
    : 1;
  const currentOverEntry = active.oversSummary.find((o) => o.over === currentOverNum);

  const activeBatters = active.battingCard.filter((b) => !b.out).slice(-2);
  const currentBowler = active.lastBall
    ? active.bowlingCard.find((bw) => bw.name === active.lastBall.bowler) || null
    : null;

  return {
    id: match.id,
    title: match.title,
    shortTitle: match.short_title,
    series: match.series,
    venue: match.venue,
    team1: { code: match.team1_code, name: match.team1_name },
    team2: { code: match.team2_code, name: match.team2_name },
    maxOvers,
    status: matchCompleted ? 'completed' : 'live',
    currentRound: Number(match.current_round),
    lastSeq: Number(match.last_seq),
    simulatorPaused: Boolean(match.simulator_paused),
    currentInnings,
    battingTeam: currentInnings === 1 ? match.team1_code : match.team2_code,
    battingTeamName: currentInnings === 1 ? match.team1_name : match.team2_name,
    bowlingTeam: currentInnings === 1 ? match.team2_code : match.team1_code,
    bowlingTeamName: currentInnings === 1 ? match.team2_name : match.team1_name,
    score: {
      runs: active.runs,
      wickets: active.wickets,
      legalBalls: active.legalBalls,
      overs: active.overs,
      runRate: active.runRate,
      target: active.required ? active.required.target : null,
      runsNeeded: active.required ? active.required.runsNeeded : null,
      ballsRemaining: active.required ? active.required.ballsRemaining : null,
      requiredRate: active.required ? active.required.requiredRate : null,
    },
    currentOver: currentOverEntry || { over: 1, runs: 0, wickets: 0, legalBalls: 0, completed: false, balls: [] },
    activeBatters,
    currentBowler,
    innings: {
      1: { ...inn1, teamCode: match.team1_code, teamName: match.team1_name },
      2: { ...inn2, teamCode: match.team2_code, teamName: match.team2_name },
    },
    summaries,
    result,
    predictionWindow,
    recentBalls: balls.slice(-18).reverse(),
  };
}

export function isOverLocked(scorecard, innings, overNum) {
  if (!scorecard) return { locked: true, reason: 'Match not found' };
  const innNum = Number(innings);
  const ov = Number(overNum);
  if (![1, 2].includes(innNum) || !Number.isInteger(ov) || ov < 1 || ov > scorecard.maxOvers) {
    return { locked: true, reason: `Invalid innings or over (must be innings 1-2, over 1-${scorecard.maxOvers})` };
  }
  if (scorecard.status === 'completed') {
    return { locked: true, reason: 'This match round has already ended' };
  }
  if (innNum < scorecard.currentInnings) {
    return { locked: true, reason: `Innings ${innNum} is already completed` };
  }
  const innState = scorecard.innings[innNum];
  const overEntry = innState.oversSummary.find((o) => o.over === ov);
  if (overEntry && overEntry.balls.length > 0) {
    return {
      locked: true,
      reason: `Over ${ov} of innings ${innNum} has already started — predictions are locked`,
    };
  }
  // Also lock if a later over has started
  if (innState.oversSummary.some((o) => o.over > ov)) {
    return {
      locked: true,
      reason: `Over ${ov} of innings ${innNum} has already completed`,
    };
  }
  return { locked: false, reason: null };
}

export function buildFactSheet(scorecard, leaderboard = []) {
  const allBatters = [
    ...scorecard.innings[1].battingCard.map((b) => ({ ...b, innings: 1, team: scorecard.team1.name })),
    ...scorecard.innings[2].battingCard.map((b) => ({ ...b, innings: 2, team: scorecard.team2.name })),
  ];
  const allBowlers = [
    ...scorecard.innings[1].bowlingCard.map((bw) => ({ ...bw, innings: 1, team: scorecard.team2.name })),
    ...scorecard.innings[2].bowlingCard.map((bw) => ({ ...bw, innings: 2, team: scorecard.team1.name })),
  ];

  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
  const topWicketTaker = [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

  return {
    matchTitle: scorecard.title,
    venue: scorecard.venue,
    status: scorecard.status,
    result: scorecard.result,
    maxOvers: scorecard.maxOvers,
    currentInnings: scorecard.currentInnings,
    battingTeam: scorecard.battingTeamName,
    bowlingTeam: scorecard.bowlingTeamName,
    currentScore: scorecard.score,
    innings1: {
      team: scorecard.team1.name,
      runs: scorecard.innings[1].runs,
      wickets: scorecard.innings[1].wickets,
      overs: scorecard.innings[1].overs,
      runRate: scorecard.innings[1].runRate,
      fours: scorecard.innings[1].fours,
      sixes: scorecard.innings[1].sixes,
      extras: scorecard.innings[1].extras,
      completed: scorecard.innings[1].completed,
      batting: scorecard.innings[1].battingCard,
      bowling: scorecard.innings[1].bowlingCard,
      oversSummary: scorecard.innings[1].oversSummary.map((o) => ({
        over: o.over,
        runs: o.runs,
        wickets: o.wickets,
        legalBalls: o.legalBalls,
        bucket: o.bucket,
      })),
      fallOfWickets: scorecard.innings[1].fallOfWickets,
    },
    innings2: {
      team: scorecard.team2.name,
      runs: scorecard.innings[2].runs,
      wickets: scorecard.innings[2].wickets,
      overs: scorecard.innings[2].overs,
      runRate: scorecard.innings[2].runRate,
      fours: scorecard.innings[2].fours,
      sixes: scorecard.innings[2].sixes,
      extras: scorecard.innings[2].extras,
      completed: scorecard.innings[2].completed,
      batting: scorecard.innings[2].battingCard,
      bowling: scorecard.innings[2].bowlingCard,
      oversSummary: scorecard.innings[2].oversSummary.map((o) => ({
        over: o.over,
        runs: o.runs,
        wickets: o.wickets,
        legalBalls: o.legalBalls,
        bucket: o.bucket,
      })),
      fallOfWickets: scorecard.innings[2].fallOfWickets,
    },
    topScorer,
    topWicketTaker,
    activeBatters: scorecard.activeBatters,
    currentBowler: scorecard.currentBowler,
    lastBall: scorecard.recentBalls[0] || null,
    leaderboardTop3: leaderboard.slice(0, 3),
    summaries: scorecard.summaries,
  };
}
