import pg from 'pg';
import crypto from 'node:crypto';
import { config } from './config.js';
import { hashPassword } from './auth.js';
import { TEAMS } from './db.js';
import { buildCompletedSeedBalls, getCatalogMatches } from './seedMatches.js';

const { Pool } = pg;

export async function initPostgresDatabase(databaseUrl = config.databaseUrl) {
  if (!databaseUrl) throw new Error('DATABASE_URL or POSTGRES_URL is required');

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: process.env.POSTGRES_SSL === 'false' ? false : { rejectUnauthorized: false },
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
      name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('fan','admin')) DEFAULT 'fan',
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, short_title TEXT NOT NULL, series TEXT NOT NULL,
      venue TEXT NOT NULL, team1_code TEXT NOT NULL, team1_name TEXT NOT NULL,
      team2_code TEXT NOT NULL, team2_name TEXT NOT NULL, max_overs INTEGER NOT NULL DEFAULT 5,
      status TEXT NOT NULL DEFAULT 'live', day_group TEXT NOT NULL DEFAULT 'live',
      scheduled_at BIGINT NOT NULL DEFAULT 0, current_round INTEGER NOT NULL DEFAULT 1,
      last_seq INTEGER NOT NULL DEFAULT 0, simulator_paused INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS balls (
      match_id TEXT NOT NULL, seq INTEGER NOT NULL, round INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL CHECK(innings IN (1,2)), over_num INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL, is_legal BOOLEAN NOT NULL DEFAULT TRUE,
      batting_team TEXT NOT NULL, bowling_team TEXT NOT NULL, batsman TEXT NOT NULL,
      non_striker TEXT NOT NULL, bowler TEXT NOT NULL, runs_bat INTEGER NOT NULL DEFAULT 0,
      extras INTEGER NOT NULL DEFAULT 0, extra_type TEXT, total_runs INTEGER NOT NULL DEFAULT 0,
      is_wicket BOOLEAN NOT NULL DEFAULT FALSE, wicket_type TEXT, dismissed_batsman TEXT,
      label TEXT NOT NULL, commentary TEXT, created_at BIGINT NOT NULL,
      PRIMARY KEY(match_id, seq), FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY, match_id TEXT NOT NULL, round INTEGER NOT NULL DEFAULT 1,
      user_id TEXT NOT NULL, user_name TEXT NOT NULL, innings INTEGER NOT NULL,
      over_num INTEGER NOT NULL, bucket TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
      actual_runs INTEGER, actual_bucket TEXT, points INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL, scored_at BIGINT,
      UNIQUE(match_id, round, user_id, innings, over_num),
      FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY, match_id TEXT NOT NULL, user_id TEXT NOT NULL,
      user_name TEXT NOT NULL, user_role TEXT NOT NULL DEFAULT 'fan',
      text TEXT NOT NULL, created_at BIGINT NOT NULL,
      FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS innings_summaries (
      match_id TEXT NOT NULL, round INTEGER NOT NULL, innings INTEGER NOT NULL,
      batting_team TEXT NOT NULL, runs INTEGER NOT NULL, wickets INTEGER NOT NULL,
      overs TEXT NOT NULL, summary TEXT NOT NULL, highlights_json TEXT NOT NULL,
      created_at BIGINT NOT NULL, PRIMARY KEY(match_id, round, innings),
      FOREIGN KEY(match_id) REFERENCES matches(id) ON DELETE CASCADE
    );
  `);

  const now = Date.now();
  await pool.query(
    `INSERT INTO users(id,email,password_hash,name,role,created_at)
     VALUES($1,$2,$3,$4,'admin',$5)
     ON CONFLICT(email) DO NOTHING`,
    ['usr-admin', config.adminEmail, hashPassword(config.adminPassword), config.adminName, now]
  );
  await pool.query(
    `INSERT INTO users(id,email,password_hash,name,role,created_at)
     VALUES($1,$2,$3,$4,'fan',$5)
     ON CONFLICT(email) DO NOTHING`,
    ['usr-demo-fan', 'fan@krikbuzz.live', hashPassword('Fan@123'), 'Aarav Sharma', now]
  );

  for (const m of getCatalogMatches(now, config.demoMaxOvers)) {
    const existing = await pool.query('SELECT id FROM matches WHERE id=$1', [m.id]);
    if (existing.rowCount) continue;
    await pool.query(
      `INSERT INTO matches(id,title,short_title,series,venue,team1_code,team1_name,team2_code,team2_name,
       max_overs,status,day_group,scheduled_at,current_round,last_seq,simulator_paused,created_at,updated_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,1,0,0,$14,$14)`,
      [m.id,m.title,m.shortTitle,m.series,m.venue,m.team1Code,m.team1Name,m.team2Code,m.team2Name,
       m.maxOvers,m.status,m.dayGroup,m.scheduledAt,now]
    );
    if (m.status === 'completed') {
      const seedRows = buildCompletedSeedBalls(m, TEAMS, m.scheduledAt);
      for (const b of seedRows) {
        await pool.query(
          `INSERT INTO balls(match_id,seq,round,innings,over_num,ball_in_over,is_legal,batting_team,bowling_team,
           batsman,non_striker,bowler,runs_bat,extras,extra_type,total_runs,is_wicket,wicket_type,
           dismissed_batsman,label,commentary,created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
           ON CONFLICT(match_id,seq) DO NOTHING`,
          [b.matchId,b.seq,b.round,b.innings,b.overNum,b.ballInOver,b.isLegal,b.battingTeam,b.bowlingTeam,
           b.batsman,b.nonStriker,b.bowler,b.runsBat,b.extras,b.extraType,b.totalRuns,b.isWicket,
           b.wicketType,b.dismissedBatsman,b.label,b.commentary,b.createdAt]
        );
      }
      await pool.query('UPDATE matches SET last_seq=$1,updated_at=$2 WHERE id=$3',
        [seedRows.length,m.scheduledAt,m.id]);
    }
  }

  const plain = (row) => row ? { ...row } : null;
  const plainAll = (rows) => rows.map((row) => ({ ...row }));

  return {
    db: pool,
    async getUserById(id) {
      return plain((await pool.query('SELECT * FROM users WHERE id=$1',[id])).rows[0]);
    },
    async getUserByEmail(email) {
      return plain((await pool.query('SELECT * FROM users WHERE email=$1',[String(email).toLowerCase()])).rows[0]);
    },
    async createUser({ email,passwordHash,name,role='fan' }) {
      const id = `usr-${crypto.randomUUID()}`;
      const normalized = String(email).trim().toLowerCase();
      await pool.query(
        'INSERT INTO users(id,email,password_hash,name,role,created_at) VALUES($1,$2,$3,$4,$5,$6)',
        [id,normalized,passwordHash,String(name).trim(),role,Date.now()]
      );
      return this.getUserById(id);
    },
    async listMatches() { return plainAll((await pool.query('SELECT * FROM matches ORDER BY created_at ASC')).rows); },
    async getMatch(id) { return plain((await pool.query('SELECT * FROM matches WHERE id=$1',[id])).rows[0]); },
    async setMatchPaused(matchId, paused) {
      await pool.query('UPDATE matches SET simulator_paused=$1,updated_at=$2 WHERE id=$3',
        [paused ? 1 : 0,Date.now(),matchId]);
      return this.getMatch(matchId);
    },
    async advanceMatchRound(matchId,status='live') {
      const match = await this.getMatch(matchId);
      if (!match) return null;
      await pool.query('UPDATE matches SET current_round=$1,status=$2,updated_at=$3 WHERE id=$4',
        [Number(match.current_round)+1,status,Date.now(),matchId]);
      return this.getMatch(matchId);
    },
    async insertBallAtomic(matchId, ball) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const match = (await client.query('SELECT * FROM matches WHERE id=$1 FOR UPDATE',[matchId])).rows[0];
        if (!match) throw new Error(`Match ${matchId} not found`);
        const seq = Number(match.last_seq)+1;
        await client.query(
          `INSERT INTO balls(match_id,seq,round,innings,over_num,ball_in_over,is_legal,batting_team,bowling_team,
           batsman,non_striker,bowler,runs_bat,extras,extra_type,total_runs,is_wicket,wicket_type,
           dismissed_batsman,label,commentary,created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
          [matchId,seq,ball.round,ball.innings,ball.overNum,ball.ballInOver,ball.isLegal,ball.battingTeam,
           ball.bowlingTeam,ball.batsman,ball.nonStriker,ball.bowler,ball.runsBat,ball.extras,
           ball.extraType||null,ball.totalRuns,ball.isWicket,ball.wicketType||null,
           ball.dismissedBatsman||null,ball.label,ball.commentary||null,ball.createdAt||Date.now()]
        );
        await client.query('UPDATE matches SET last_seq=$1,updated_at=$2 WHERE id=$3',[seq,Date.now(),matchId]);
        await client.query('COMMIT');
        return plain((await pool.query('SELECT * FROM balls WHERE match_id=$1 AND seq=$2',[matchId,seq])).rows[0]);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async updateBallCommentary(matchId,seq,commentary) {
      await pool.query('UPDATE balls SET commentary=$1 WHERE match_id=$2 AND seq=$3',[commentary,matchId,seq]);
    },
    async getBallsSince(matchId,since=0) { return plainAll((await pool.query('SELECT * FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq ASC',[matchId,since])).rows); },
    async getRoundBalls(matchId,round) { return plainAll((await pool.query('SELECT * FROM balls WHERE match_id=$1 AND round=$2 ORDER BY seq ASC',[matchId,round])).rows); },
    async getOverBalls(matchId,round,innings,overNum) { return plainAll((await pool.query('SELECT * FROM balls WHERE match_id=$1 AND round=$2 AND innings=$3 AND over_num=$4 ORDER BY seq ASC',[matchId,round,innings,overNum])).rows); },
    async createPrediction({ matchId,round,userId,userName,innings,overNum,bucket }) {
      const id=`pred-${crypto.randomUUID()}`, createdAt=Date.now();
      await pool.query(
        `INSERT INTO predictions(id,match_id,round,user_id,user_name,innings,over_num,bucket,status,points,created_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'pending',0,$9)`,
        [id,matchId,round,userId,userName,innings,overNum,bucket,createdAt]
      );
      return {id,matchId,round,userId,userName,innings,over:overNum,bucket,status:'pending',points:0,createdAt};
    },
    async getPendingPredictionsForOver(matchId,round,innings,overNum) { return plainAll((await pool.query(`SELECT * FROM predictions WHERE match_id=$1 AND round=$2 AND innings=$3 AND over_num=$4 AND status='pending'`,[matchId,round,innings,overNum])).rows); },
    async scorePrediction(id,actualRuns,actualBucket,points) { await pool.query(`UPDATE predictions SET status='scored',actual_runs=$1,actual_bucket=$2,points=$3,scored_at=$4 WHERE id=$5`,[actualRuns,actualBucket,points,Date.now(),id]); },
    async getUserPredictions(matchId,round,userId) { return plainAll((await pool.query('SELECT * FROM predictions WHERE match_id=$1 AND round=$2 AND user_id=$3 ORDER BY innings DESC,over_num DESC',[matchId,round,userId])).rows); },
    async getUserAllPredictions(matchId,userId) { return plainAll((await pool.query('SELECT * FROM predictions WHERE match_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 30',[matchId,userId])).rows); },
    async getLeaderboard(matchId) {
      const result=await pool.query(`SELECT user_id AS "userId",user_name AS name,SUM(points) AS points,
        SUM(CASE WHEN points=10 THEN 1 ELSE 0 END) AS "exactHits",
        SUM(CASE WHEN points=3 THEN 1 ELSE 0 END) AS "closeHits",
        COUNT(*) AS "totalPredictions",
        SUM(CASE WHEN status='scored' THEN 1 ELSE 0 END) AS "scoredPredictions"
        FROM predictions WHERE match_id=$1 GROUP BY user_id,user_name
        ORDER BY SUM(points) DESC,SUM(CASE WHEN points=10 THEN 1 ELSE 0 END) DESC,user_name ASC LIMIT 50`,[matchId]);
      return result.rows.map((row,idx)=>({rank:idx+1,userId:row.userId,name:row.name,points:Number(row.points||0),exactHits:Number(row.exactHits||0),closeHits:Number(row.closeHits||0),totalPredictions:Number(row.totalPredictions||0),scoredPredictions:Number(row.scoredPredictions||0)}));
    },
    async insertChatMessage({matchId,userId,userName,userRole,text}) {
      const id=`msg-${crypto.randomUUID()}`, createdAt=Date.now();
      await pool.query('INSERT INTO chat_messages(id,match_id,user_id,user_name,user_role,text,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,matchId,userId,userName,userRole,text,createdAt]);
      return {id,matchId,userId,userName,userRole,text,createdAt};
    },
    async getRecentChat(matchId,limit=50) { return plainAll((await pool.query(`SELECT * FROM (SELECT * FROM chat_messages WHERE match_id=$1 ORDER BY created_at DESC LIMIT $2) q ORDER BY created_at ASC`,[matchId,Math.min(200,Math.max(1,limit))])).rows); },
    async saveInningsSummary({matchId,round,innings,battingTeam,runs,wickets,overs,summary,highlights}) {
      const createdAt=Date.now();
      await pool.query(`INSERT INTO innings_summaries(match_id,round,innings,batting_team,runs,wickets,overs,summary,highlights_json,created_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT(match_id,round,innings) DO UPDATE SET batting_team=EXCLUDED.batting_team,runs=EXCLUDED.runs,wickets=EXCLUDED.wickets,overs=EXCLUDED.overs,summary=EXCLUDED.summary,highlights_json=EXCLUDED.highlights_json,created_at=EXCLUDED.created_at`,
        [matchId,round,innings,battingTeam,runs,wickets,overs,summary,JSON.stringify(highlights),createdAt]);
      return {matchId,round,innings,battingTeam,runs,wickets,overs,summary,highlights,createdAt};
    },
    async getInningsSummaries(matchId,round) {
      const result=await pool.query('SELECT * FROM innings_summaries WHERE match_id=$1 AND round=$2 ORDER BY innings ASC',[matchId,round]);
      return result.rows.map(r=>({matchId:r.match_id,round:r.round,innings:r.innings,battingTeam:r.batting_team,runs:r.runs,wickets:r.wickets,overs:r.overs,summary:r.summary,highlights:JSON.parse(r.highlights_json||'[]'),createdAt:r.created_at}));
    },
    async close() { await pool.end(); },
  };
}
