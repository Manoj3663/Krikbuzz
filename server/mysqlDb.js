import mysql from 'mysql2/promise';
import crypto from 'node:crypto';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { TEAMS } from './db.js';
import { buildCompletedSeedBalls, getCatalogMatches } from './seedMatches.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    name VARCHAR(128) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'fan',
    created_at BIGINT NOT NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS matches (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    title TEXT NOT NULL,
    short_title VARCHAR(255) NOT NULL,
    series VARCHAR(255) NOT NULL,
    venue VARCHAR(255) NOT NULL,
    team1_code VARCHAR(16) NOT NULL,
    team1_name VARCHAR(128) NOT NULL,
    team2_code VARCHAR(16) NOT NULL,
    team2_name VARCHAR(128) NOT NULL,
    max_overs INT NOT NULL DEFAULT 5,
    status VARCHAR(32) NOT NULL DEFAULT 'live',
    day_group VARCHAR(32) NOT NULL DEFAULT 'live',
    scheduled_at BIGINT NOT NULL DEFAULT 0,
    current_round INT NOT NULL DEFAULT 1,
    last_seq INT NOT NULL DEFAULT 0,
    simulator_paused TINYINT(1) NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    updated_at BIGINT NOT NULL
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS balls (
    match_id VARCHAR(64) NOT NULL,
    seq INT NOT NULL,
    round INT NOT NULL DEFAULT 1,
    innings TINYINT NOT NULL,
    over_num INT NOT NULL,
    ball_in_over INT NOT NULL,
    is_legal TINYINT(1) NOT NULL DEFAULT 1,
    batting_team VARCHAR(16) NOT NULL,
    bowling_team VARCHAR(16) NOT NULL,
    batsman VARCHAR(128) NOT NULL,
    non_striker VARCHAR(128) NOT NULL,
    bowler VARCHAR(128) NOT NULL,
    runs_bat INT NOT NULL DEFAULT 0,
    extras INT NOT NULL DEFAULT 0,
    extra_type VARCHAR(32),
    total_runs INT NOT NULL DEFAULT 0,
    is_wicket TINYINT(1) NOT NULL DEFAULT 0,
    wicket_type VARCHAR(64),
    dismissed_batsman VARCHAR(128),
    label VARCHAR(32) NOT NULL,
    commentary TEXT,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (match_id, seq),
    KEY idx_balls_match_round_innings (match_id, round, innings, seq),
    CONSTRAINT fk_balls_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS predictions (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    match_id VARCHAR(64) NOT NULL,
    round INT NOT NULL DEFAULT 1,
    user_id VARCHAR(128) NOT NULL,
    user_name VARCHAR(128) NOT NULL,
    innings TINYINT NOT NULL,
    over_num INT NOT NULL,
    bucket VARCHAR(8) NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'pending',
    actual_runs INT,
    actual_bucket VARCHAR(8),
    points INT NOT NULL DEFAULT 0,
    created_at BIGINT NOT NULL,
    scored_at BIGINT,
    UNIQUE KEY uq_predictions_user_over (match_id, round, user_id, innings, over_num),
    KEY idx_predictions_match_lookup (match_id, round, innings, over_num),
    CONSTRAINT fk_predictions_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    CONSTRAINT fk_predictions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id VARCHAR(128) NOT NULL PRIMARY KEY,
    match_id VARCHAR(64) NOT NULL,
    user_id VARCHAR(128) NOT NULL,
    user_name VARCHAR(128) NOT NULL,
    user_role VARCHAR(16) NOT NULL DEFAULT 'fan',
    text TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    KEY idx_chat_match_time (match_id, created_at),
    CONSTRAINT fk_chat_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS innings_summaries (
    match_id VARCHAR(64) NOT NULL,
    round INT NOT NULL,
    innings TINYINT NOT NULL,
    batting_team VARCHAR(128) NOT NULL,
    runs INT NOT NULL,
    wickets INT NOT NULL,
    overs VARCHAR(32) NOT NULL,
    summary TEXT NOT NULL,
    highlights_json TEXT NOT NULL,
    created_at BIGINT NOT NULL,
    PRIMARY KEY (match_id, round, innings),
    CONSTRAINT fk_summaries_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`,
];

const BALL_COLUMNS = `match_id,seq,round,innings,over_num,ball_in_over,is_legal,batting_team,bowling_team,
  batsman,non_striker,bowler,runs_bat,extras,extra_type,total_runs,is_wicket,wicket_type,
  dismissed_batsman,label,commentary,created_at`;

function toBallValues(ball, matchId, seq) {
  return [
    matchId, seq, ball.round, ball.innings, ball.overNum, ball.ballInOver, ball.isLegal ? 1 : 0,
    ball.battingTeam, ball.bowlingTeam, ball.batsman, ball.nonStriker, ball.bowler, ball.runsBat,
    ball.extras, ball.extraType || null, ball.totalRuns, ball.isWicket ? 1 : 0,
    ball.wicketType || null, ball.dismissedBatsman || null, ball.label, ball.commentary || null,
    ball.createdAt || Date.now(),
  ];
}

export async function initMySqlDatabase(databaseUrl = config.databaseUrl) {
  if (!databaseUrl) throw new Error('MYSQL_URL or DATABASE_URL is required');

  const parsedUrl = new URL(databaseUrl);
  if (parsedUrl.protocol !== 'mysql:') {
    throw new Error('MYSQL_URL or DATABASE_URL must use the mysql:// scheme');
  }
  const sslSetting = process.env.MYSQL_SSL;
  const sslCa = process.env.MYSQL_SSL_CA?.replace(/\\n/g, '\n');
  const pool = mysql.createPool({
    host: parsedUrl.hostname,
    port: parsedUrl.port ? Number(parsedUrl.port) : 3306,
    user: decodeURIComponent(parsedUrl.username),
    password: decodeURIComponent(parsedUrl.password),
    database: decodeURIComponent(parsedUrl.pathname.slice(1)),
    ssl: sslSetting === 'false' ? undefined : sslCa ? { ca: sslCa } : {},
    waitForConnections: true,
    connectionLimit: 5,
    maxIdle: 2,
    idleTimeout: 30_000,
    supportBigNumbers: true,
    bigNumberStrings: false,
  });

  try {
    for (const statement of SCHEMA) await pool.query(statement);

    const now = Date.now();
    await pool.query(
      `INSERT IGNORE INTO users (id,email,password_hash,name,role,created_at)
       VALUES (?,?,?,?,?,?)`,
      ['usr-admin', config.adminEmail, hashPassword(config.adminPassword), config.adminName, 'admin', now]
    );
    await pool.query(
      `INSERT IGNORE INTO users (id,email,password_hash,name,role,created_at)
       VALUES (?,?,?,?,?,?)`,
      ['usr-demo-fan', 'fan@krikbuzz.live', hashPassword('Fan@123'), 'Aarav Sharma', 'fan', now]
    );

    for (const match of getCatalogMatches(now, config.demoMaxOvers)) {
      await pool.query(
        `INSERT IGNORE INTO matches (
          id,title,short_title,series,venue,team1_code,team1_name,team2_code,team2_name,
          max_overs,status,day_group,scheduled_at,current_round,last_seq,simulator_paused,created_at,updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,1,0,0,?,?)`,
        [
          match.id, match.title, match.shortTitle, match.series, match.venue, match.team1Code,
          match.team1Name, match.team2Code, match.team2Name, match.maxOvers, match.status,
          match.dayGroup, match.scheduledAt, now, now,
        ]
      );

      if (match.status !== 'completed') continue;
      const [existingBalls] = await pool.query(
        'SELECT 1 FROM balls WHERE match_id=? LIMIT 1',
        [match.id]
      );
      if (existingBalls.length > 0) continue;

      const seedRows = buildCompletedSeedBalls(match, TEAMS, match.scheduledAt);
      for (let offset = 0; offset < seedRows.length; offset += 100) {
        const batch = seedRows.slice(offset, offset + 100);
        const values = batch.map((ball) => toBallValues(ball, ball.matchId, ball.seq));
        await pool.query(`INSERT IGNORE INTO balls (${BALL_COLUMNS}) VALUES ?`, [values]);
      }
      await pool.query(
        'UPDATE matches SET last_seq=GREATEST(last_seq,?),updated_at=? WHERE id=?',
        [seedRows.length, match.scheduledAt, match.id]
      );
    }
  } catch (error) {
    await pool.end();
    throw error;
  }

  const rows = async (sql, values = []) => {
    const [result] = await pool.execute(sql, values);
    return result;
  };
  const plain = (row) => row ? { ...row } : null;
  const plainAll = (result) => result.map((row) => ({ ...row }));

  return {
    db: pool,
    async getUserById(id) {
      return plain((await rows('SELECT * FROM users WHERE id=?', [id]))[0]);
    },
    async getUserByEmail(email) {
      return plain((await rows('SELECT * FROM users WHERE email=?', [String(email).toLowerCase()]))[0]);
    },
    async createUser({ email, passwordHash, name, role = 'fan' }) {
      const id = `usr-${crypto.randomUUID()}`;
      await rows(
        'INSERT INTO users (id,email,password_hash,name,role,created_at) VALUES (?,?,?,?,?,?)',
        [id, String(email).trim().toLowerCase(), passwordHash, String(name).trim(), role, Date.now()]
      );
      return this.getUserById(id);
    },
    async listMatches() {
      return plainAll(await rows('SELECT * FROM matches ORDER BY created_at ASC'));
    },
    async getMatch(id) {
      return plain((await rows('SELECT * FROM matches WHERE id=?', [id]))[0]);
    },
    async setMatchPaused(matchId, paused) {
      await rows('UPDATE matches SET simulator_paused=?,updated_at=? WHERE id=?', [
        paused ? 1 : 0, Date.now(), matchId,
      ]);
      return this.getMatch(matchId);
    },
    async advanceMatchRound(matchId, status = 'live') {
      const match = await this.getMatch(matchId);
      if (!match) return null;
      await rows('UPDATE matches SET current_round=?,status=?,updated_at=? WHERE id=?', [
        Number(match.current_round) + 1, status, Date.now(), matchId,
      ]);
      return this.getMatch(matchId);
    },
    async insertBallAtomic(matchId, ball) {
      const connection = await pool.getConnection();
      let transactionStarted = false;
      try {
        await connection.beginTransaction();
        transactionStarted = true;
        const [matches] = await connection.execute(
          'SELECT * FROM matches WHERE id=? FOR UPDATE',
          [matchId]
        );
        if (!matches[0]) throw new Error(`Match ${matchId} not found`);
        const seq = Number(matches[0].last_seq) + 1;
        await connection.execute(
          `INSERT INTO balls (${BALL_COLUMNS}) VALUES (${new Array(22).fill('?').join(',')})`,
          toBallValues(ball, matchId, seq)
        );
        await connection.execute(
          'UPDATE matches SET last_seq=?,updated_at=? WHERE id=?',
          [seq, Date.now(), matchId]
        );
        await connection.commit();
        transactionStarted = false;
        const [savedBalls] = await connection.execute(
          'SELECT * FROM balls WHERE match_id=? AND seq=?',
          [matchId, seq]
        );
        return plain(savedBalls[0]);
      } catch (error) {
        if (transactionStarted) await connection.rollback();
        throw error;
      } finally {
        connection.release();
      }
    },
    async updateBallCommentary(matchId, seq, commentary) {
      await rows('UPDATE balls SET commentary=? WHERE match_id=? AND seq=?', [commentary, matchId, seq]);
    },
    async getBallsSince(matchId, since = 0) {
      return plainAll(await rows('SELECT * FROM balls WHERE match_id=? AND seq>? ORDER BY seq ASC', [
        matchId, since,
      ]));
    },
    async getRoundBalls(matchId, round) {
      return plainAll(await rows('SELECT * FROM balls WHERE match_id=? AND round=? ORDER BY seq ASC', [
        matchId, round,
      ]));
    },
    async getOverBalls(matchId, round, innings, overNum) {
      return plainAll(await rows(
        'SELECT * FROM balls WHERE match_id=? AND round=? AND innings=? AND over_num=? ORDER BY seq ASC',
        [matchId, round, innings, overNum]
      ));
    },
    async createPrediction({ matchId, round, userId, userName, innings, overNum, bucket }) {
      const id = `pred-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      await rows(
        `INSERT INTO predictions
          (id,match_id,round,user_id,user_name,innings,over_num,bucket,status,points,created_at)
         VALUES (?,?,?,?,?,?,?,?,'pending',0,?)`,
        [id, matchId, round, userId, userName, innings, overNum, bucket, createdAt]
      );
      return {
        id, matchId, round, userId, userName, innings, over: overNum, bucket,
        status: 'pending', points: 0, createdAt,
      };
    },
    async getPendingPredictionsForOver(matchId, round, innings, overNum) {
      return plainAll(await rows(
        `SELECT * FROM predictions
         WHERE match_id=? AND round=? AND innings=? AND over_num=? AND status='pending'`,
        [matchId, round, innings, overNum]
      ));
    },
    async scorePrediction(id, actualRuns, actualBucket, points) {
      await rows(
        `UPDATE predictions SET status='scored',actual_runs=?,actual_bucket=?,points=?,scored_at=? WHERE id=?`,
        [actualRuns, actualBucket, points, Date.now(), id]
      );
    },
    async getUserPredictions(matchId, round, userId) {
      return plainAll(await rows(
        'SELECT * FROM predictions WHERE match_id=? AND round=? AND user_id=? ORDER BY innings DESC,over_num DESC',
        [matchId, round, userId]
      ));
    },
    async getUserAllPredictions(matchId, userId) {
      return plainAll(await rows(
        'SELECT * FROM predictions WHERE match_id=? AND user_id=? ORDER BY created_at DESC LIMIT 30',
        [matchId, userId]
      ));
    },
    async getLeaderboard(matchId) {
      const leaderboard = await rows(
        `SELECT user_id AS userId,user_name AS name,SUM(points) AS points,
          SUM(CASE WHEN points=10 THEN 1 ELSE 0 END) AS exactHits,
          SUM(CASE WHEN points=3 THEN 1 ELSE 0 END) AS closeHits,
          COUNT(*) AS totalPredictions,
          SUM(CASE WHEN status='scored' THEN 1 ELSE 0 END) AS scoredPredictions
         FROM predictions WHERE match_id=? GROUP BY user_id,user_name
         ORDER BY points DESC,exactHits DESC,closeHits DESC,totalPredictions ASC,user_name ASC LIMIT 50`,
        [matchId]
      );
      return leaderboard.map((row, index) => ({
        rank: index + 1,
        userId: row.userId,
        name: row.name,
        points: Number(row.points || 0),
        exactHits: Number(row.exactHits || 0),
        closeHits: Number(row.closeHits || 0),
        totalPredictions: Number(row.totalPredictions || 0),
        scoredPredictions: Number(row.scoredPredictions || 0),
      }));
    },
    async insertChatMessage({ matchId, userId, userName, userRole, text }) {
      const id = `msg-${crypto.randomUUID()}`;
      const createdAt = Date.now();
      await rows(
        `INSERT INTO chat_messages (id,match_id,user_id,user_name,user_role,text,created_at)
         VALUES (?,?,?,?,?,?,?)`,
        [id, matchId, userId, userName, userRole, text, createdAt]
      );
      return { id, matchId, userId, userName, userRole, text, createdAt };
    },
    async getRecentChat(matchId, limit = 50) {
      return plainAll(await rows(
        `SELECT * FROM (
          SELECT * FROM chat_messages WHERE match_id=? ORDER BY created_at DESC LIMIT ?
        ) recent_chat ORDER BY created_at ASC`,
        [matchId, Math.min(200, Math.max(1, limit))]
      ));
    },
    async saveInningsSummary({
      matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights,
    }) {
      const createdAt = Date.now();
      await rows(
        `INSERT INTO innings_summaries
          (match_id,round,innings,batting_team,runs,wickets,overs,summary,highlights_json,created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON DUPLICATE KEY UPDATE batting_team=VALUES(batting_team),runs=VALUES(runs),
          wickets=VALUES(wickets),overs=VALUES(overs),summary=VALUES(summary),
          highlights_json=VALUES(highlights_json),created_at=VALUES(created_at)`,
        [matchId, round, innings, battingTeam, runs, wickets, overs, summary, JSON.stringify(highlights), createdAt]
      );
      return { matchId, round, innings, battingTeam, runs, wickets, overs, summary, highlights, createdAt };
    },
    async getInningsSummaries(matchId, round) {
      const summaries = await rows(
        'SELECT * FROM innings_summaries WHERE match_id=? AND round=? ORDER BY innings ASC',
        [matchId, round]
      );
      return summaries.map((row) => ({
        matchId: row.match_id,
        round: row.round,
        innings: row.innings,
        battingTeam: row.batting_team,
        runs: row.runs,
        wickets: row.wickets,
        overs: row.overs,
        summary: row.summary,
        highlights: JSON.parse(row.highlights_json || '[]'),
        createdAt: row.created_at,
      }));
    },
    async close() {
      await pool.end();
    },
  };
}
