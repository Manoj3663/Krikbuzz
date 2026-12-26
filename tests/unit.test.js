import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeInningsState,
  formatOvers,
  formatRunRate,
  isOverLocked,
  runsToBucket,
  scorePredictionBucket,
  buildMatchScorecard,
  buildFactSheet,
} from '../server/cricket.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../server/auth.js';
import { createSlidingWindowLimiter } from '../server/rateLimit.js';
import { answerMatchQuestion, generateBallCommentary, moderateChatMessage } from '../server/ai.js';
import { getDeliveryTiming } from '../server/simulator.js';

test('delivery timing follows runs, boundaries, and wickets', () => {
  const timing = {
    wicketDelayMs: 45_000,
    boundaryDelayMs: 25_000,
    oneRunDelayMs: 10_000,
    twoRunDelayMs: 15_000,
    threeRunDelayMs: 20_000,
  };

  assert.equal(getDeliveryTiming({ runsBat: 1, isWicket: false }, timing).delayMs, 10_000);
  assert.equal(getDeliveryTiming({ runsBat: 2, isWicket: false }, timing).delayMs, 15_000);
  assert.equal(getDeliveryTiming({ runsBat: 3, isWicket: false }, timing).delayMs, 20_000);
  assert.equal(getDeliveryTiming({ runsBat: 4, isWicket: false }, timing).delayMs, 25_000);
  assert.equal(getDeliveryTiming({ runsBat: 6, isWicket: false }, timing).delayMs, 25_000);
  assert.equal(getDeliveryTiming({ runsBat: 0, isWicket: true }, timing).delayMs, 45_000);
});

test('formatOvers and formatRunRate handle legal balls accurately', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(1), '0.1');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(14), '2.2');
  assert.equal(formatRunRate(0, 0), '0.00');
  assert.equal(formatRunRate(12, 6), '12.00');
  assert.equal(formatRunRate(15, 9), '10.00');
});

test('computeInningsState handles wides, no-balls, byes, boundaries, and wickets', () => {
  const balls = [
    { seq: 1, over: 1, ballInOver: 1, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batsman: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc', runsBat: 4, extras: 0, extraType: null, totalRuns: 4, isWicket: false },
    { seq: 2, over: 1, ballInOver: 2, isLegal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batsman: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc', runsBat: 0, extras: 1, extraType: 'wide', totalRuns: 1, isWicket: false },
    { seq: 3, over: 1, ballInOver: 2, isLegal: false, battingTeam: 'IND', bowlingTeam: 'AUS', batsman: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc', runsBat: 6, extras: 1, extraType: 'noball', totalRuns: 7, isWicket: false },
    { seq: 4, over: 1, ballInOver: 2, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batsman: 'Rohit Sharma', nonStriker: 'Virat Kohli', bowler: 'Mitchell Starc', runsBat: 0, extras: 1, extraType: 'legbye', totalRuns: 1, isWicket: false },
    { seq: 5, over: 1, ballInOver: 3, isLegal: true, battingTeam: 'IND', bowlingTeam: 'AUS', batsman: 'Virat Kohli', nonStriker: 'Rohit Sharma', bowler: 'Mitchell Starc', runsBat: 0, extras: 0, extraType: null, totalRuns: 0, isWicket: true, wicketType: 'bowled', dismissedBatsman: 'Virat Kohli' },
  ];

  const inn = computeInningsState(balls, 5);
  assert.equal(inn.runs, 13);
  assert.equal(inn.wickets, 1);
  assert.equal(inn.legalBalls, 3);
  assert.equal(inn.overs, '0.3');
  assert.equal(inn.runRate, '26.00');
  assert.equal(inn.fours, 1);
  assert.equal(inn.sixes, 1);
  assert.equal(inn.extras.total, 3);
  assert.equal(inn.extras.wides, 1);
  assert.equal(inn.extras.noBalls, 1);
  assert.equal(inn.extras.legByes, 1);

  // Wide does not count as ball faced for batter
  const rohit = inn.battingCard.find((b) => b.name === 'Rohit Sharma');
  assert.equal(rohit.runs, 10);
  assert.equal(rohit.balls, 3); // 4 + noball-6 + legbye

  // Leg-bye is not charged to bowler
  const starc = inn.bowlingCard.find((bw) => bw.name === 'Mitchell Starc');
  assert.equal(starc.overs, '0.3');
  assert.equal(starc.runs, 12); // 13 - 1 legbye
  assert.equal(starc.wickets, 1);
});

test('prediction buckets and scoring award 10 exact, 3 adjacent, 0 miss', () => {
  assert.equal(runsToBucket(0), '0-5');
  assert.equal(runsToBucket(5), '0-5');
  assert.equal(runsToBucket(6), '6-10');
  assert.equal(runsToBucket(10), '6-10');
  assert.equal(runsToBucket(11), '11+');
  assert.equal(runsToBucket(24), '11+');

  assert.equal(scorePredictionBucket('6-10', 8).points, 10);
  assert.equal(scorePredictionBucket('0-5', 8).points, 3);
  assert.equal(scorePredictionBucket('11+', 8).points, 3);
  assert.equal(scorePredictionBucket('0-5', 14).points, 0);
  assert.equal(scorePredictionBucket('11+', 2).points, 0);
});

test('isOverLocked locks started and completed overs', () => {
  const match = {
    id: 'demo',
    title: 'IND vs AUS',
    short_title: 'IND vs AUS',
    series: 'Test',
    venue: 'Mumbai',
    team1_code: 'IND',
    team1_name: 'India',
    team2_code: 'AUS',
    team2_name: 'Australia',
    max_overs: 5,
    current_round: 1,
    last_seq: 1,
    simulator_paused: 0,
  };
  const balls = [
    { match_id: 'demo', seq: 1, round: 1, innings: 1, over_num: 1, ball_in_over: 1, is_legal: 1, batting_team: 'IND', bowling_team: 'AUS', batsman: 'Rohit Sharma', non_striker: 'Virat Kohli', bowler: 'Mitchell Starc', runs_bat: 1, extras: 0, extra_type: null, total_runs: 1, is_wicket: 0, wicket_type: null, dismissed_batsman: null, label: '1', commentary: null, created_at: Date.now() },
  ];
  const sc = buildMatchScorecard(match, balls, []);
  assert.equal(isOverLocked(sc, 1, 1).locked, true);
  assert.equal(isOverLocked(sc, 1, 2).locked, false);
  assert.equal(isOverLocked(sc, 2, 1).locked, false);
  assert.equal(isOverLocked(sc, 1, 6).locked, true);
  assert.ok(sc.analysis);
  assert.equal(sc.analysis.currentPartnership.runs, 1);
  assert.equal(sc.analysis.momentum.team1Pct + sc.analysis.momentum.team2Pct, 100);
  assert.ok(sc.analysis.tacticalNote.length > 10);
});

test('auth password hashing and JWT signing reject tampered tokens', () => {
  const hash = hashPassword('SuperSecret99');
  assert.equal(verifyPassword('SuperSecret99', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);

  const token = signToken({ id: 'u1', email: 'fan@example.com', name: 'Fan', role: 'fan' });
  const verified = verifyToken(token);
  assert.equal(verified.sub, 'u1');
  assert.equal(verified.role, 'fan');

  // Tamper with payload
  const [h, , s] = token.split('.');
  const fakePayload = Buffer.from(JSON.stringify({ sub: 'u1', role: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${fakePayload}.${s}`), null);
});

test('sliding window limiter enforces 5 messages per 10 seconds', () => {
  const limiter = createSlidingWindowLimiter({ maxRequests: 5, windowMs: 10_000 });
  for (let i = 0; i < 5; i++) {
    assert.equal(limiter.check('user-1').allowed, true);
  }
  const blocked = limiter.check('user-1');
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  // Different user unaffected
  assert.equal(limiter.check('user-2').allowed, true);
  limiter.close();
});

test('AI moderation blocks abuse and allows normal cricket banter', async () => {
  const bad1 = await moderateChatMessage('you are a fucking idiot');
  assert.equal(bad1.allowed, false);
  const bad2 = await moderateChatMessage('I will kill you after the match');
  assert.equal(bad2.allowed, false);
  const bad3 = await moderateChatMessage('f*ck this bowler');
  assert.equal(bad3.allowed, false);

  const good1 = await moderateChatMessage('What a massive six by Kohli! India on fire!');
  assert.equal(good1.allowed, true);
  const good2 = await moderateChatMessage('Great yorker from Bumrah!');
  assert.equal(good2.allowed, true);
});

test('AI commentary and grounded Ask the Match never invent stats', async () => {
  const match = {
    id: 'demo',
    title: 'India vs Australia',
    short_title: 'IND vs AUS',
    series: 'Series',
    venue: 'Wankhede Stadium, Mumbai',
    team1_code: 'IND',
    team1_name: 'India',
    team2_code: 'AUS',
    team2_name: 'Australia',
    max_overs: 5,
    current_round: 1,
    last_seq: 2,
    simulator_paused: 0,
  };
  const balls = [
    { match_id: 'demo', seq: 1, round: 1, innings: 1, over_num: 1, ball_in_over: 1, is_legal: 1, batting_team: 'IND', bowling_team: 'AUS', batsman: 'Virat Kohli', non_striker: 'Rohit Sharma', bowler: 'Mitchell Starc', runs_bat: 6, extras: 0, extra_type: null, total_runs: 6, is_wicket: 0, wicket_type: null, dismissed_batsman: null, label: '6', commentary: null, created_at: Date.now() },
    { match_id: 'demo', seq: 2, round: 1, innings: 1, over_num: 1, ball_in_over: 2, is_legal: 1, batting_team: 'IND', bowling_team: 'AUS', batsman: 'Virat Kohli', non_striker: 'Rohit Sharma', bowler: 'Mitchell Starc', runs_bat: 4, extras: 0, extra_type: null, total_runs: 4, is_wicket: 0, wicket_type: null, dismissed_batsman: null, label: '4', commentary: null, created_at: Date.now() },
  ];

  const comm = await generateBallCommentary({ seq: 1, over: 1, ballInOver: 1, batsman: 'Virat Kohli', bowler: 'Mitchell Starc', runsBat: 6, extras: 0, extraType: null, totalRuns: 6, isWicket: false });
  assert.ok(comm.includes('Kohli') && comm.includes('Starc'));

  const sc = buildMatchScorecard(match, balls, []);
  const fs = buildFactSheet(sc, []);

  const topQ = await answerMatchQuestion('Who is the top scorer?', fs);
  assert.equal(topQ.refused, false);
  assert.ok(topQ.answer.includes('Virat Kohli'));
  assert.ok(topQ.answer.includes('10'));

  const weatherQ = await answerMatchQuestion('What is the weather forecast tomorrow?', fs);
  assert.equal(weatherQ.refused, true);
  assert.ok(/can't answer|cannot answer|don't have/i.test(weatherQ.answer));

  const futureQ = await answerMatchQuestion('Who will win this match?', fs);
  assert.equal(futureQ.refused, true);
});
