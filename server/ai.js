import { config, getActiveAiProvider } from './config.js';

async function callLLM(systemPrompt, userPrompt, { maxTokens = 200, temperature = 0.2, timeoutMs = 4500 } = {}) {
  const provider = getActiveAiProvider();
  if (provider === 'grounded-local') return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        config.ai.geminiModel
      )}:generateContent?key=${encodeURIComponent(config.ai.geminiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
    }

    const endpoints = {
      groq: {
        url: 'https://api.groq.com/openai/v1/chat/completions',
        key: config.ai.groqKey,
        model: config.ai.groqModel,
      },
      openrouter: {
        url: 'https://openrouter.ai/api/v1/chat/completions',
        key: config.ai.openrouterKey,
        model: config.ai.openrouterModel,
      },
      openai: {
        url: 'https://api.openai.com/v1/chat/completions',
        key: config.ai.openaiKey,
        model: config.ai.openaiModel,
      },
    };

    const ep = endpoints[provider];
    const res = await fetch(ep.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ep.key}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: ep.model,
        max_tokens: maxTokens,
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// 1. One-line ball commentary (strictly grounded in ball data, never throws)
// ---------------------------------------------------------------------------
function deterministicCommentary(ball) {
  const ov = `${ball.over - 1}.${ball.ballInOver}`;
  const bowler = ball.bowler;
  const batsman = ball.batsman;
  const seed = ball.seq % 3;

  if (ball.isWicket) {
    const wt = ball.wicketType || 'out';
    const victim = ball.dismissedBatsman || batsman;
    if (wt === 'bowled') {
      return [
        `${ov} ${bowler} crashes through the gate! ${victim} is bowled cleanly.`,
        `${ov} TIMBER! ${bowler} sends the stumps cartwheeling to dismiss ${victim}.`,
        `${ov} Unplayable delivery from ${bowler} — ${victim} hears the death rattle!`,
      ][seed];
    }
    if (wt === 'lbw') {
      return `${ov} Big shout and UP goes the finger! ${bowler} traps ${victim} lbw.`;
    }
    if (wt === 'run out') {
      return `${ov} Direct hit! Mix-up in the middle and ${victim} is run out!`;
    }
    return [
      `${ov} WICKET! ${bowler} strikes — ${victim} is caught after mistiming that shot.`,
      `${ov} Gone! ${victim} skies one off ${bowler} and has to walk back.`,
      `${ov} Breakthrough! ${bowler} outsmarts ${victim}, ${wt} for a huge wicket.`,
    ][seed];
  }

  if (ball.extraType === 'wide') {
    return `${ov} Wide ball from ${bowler}, drifts down the leg side for ${ball.extras} extra run${ball.extras > 1 ? 's' : ''}.`;
  }
  if (ball.extraType === 'noball') {
    const extraNote = ball.runsBat > 0 ? ` and ${batsman} takes ${ball.runsBat} off the bat` : '';
    return `${ov} No-ball! ${bowler} oversteps (${ball.totalRuns} total run${ball.totalRuns !== 1 ? 's' : ''})${extraNote}.`;
  }
  if (ball.extraType === 'legbye') {
    return `${ov} Off the pad from ${bowler}, they pinch ${ball.extras} leg bye${ball.extras > 1 ? 's' : ''}.`;
  }
  if (ball.extraType === 'bye') {
    return `${ov} Beats the bat and the keeper, ${ball.extras} bye${ball.extras > 1 ? 's' : ''} taken off ${bowler}.`;
  }

  if (ball.runsBat === 6) {
    return [
      `${ov} MASSIVE SIX! ${batsman} launches ${bowler} cleanly over the ropes!`,
      `${ov} MAXIMUM! ${batsman} connects sweetly and sends ${bowler} into the stands!`,
      `${ov} Six runs! Pure timing from ${batsman} against ${bowler}.`,
    ][seed];
  }
  if (ball.runsBat === 4) {
    return [
      `${ov} FOUR! Crisp shot from ${batsman} off ${bowler}, races to the fence.`,
      `${ov} Cracking boundary! ${batsman} finds the gap off ${bowler} for four.`,
      `${ov} Four runs! ${batsman} punishes ${bowler} with textbook placement.`,
    ][seed];
  }
  if (ball.runsBat === 3) {
    return `${ov} Great placement from ${batsman} off ${bowler}, they sprint back for three.`;
  }
  if (ball.runsBat === 2) {
    return `${ov} Good running between the wickets, ${batsman} works ${bowler} for two.`;
  }
  if (ball.runsBat === 1) {
    return `${ov} ${batsman} taps ${bowler} into the gap and rotates strike for a single.`;
  }
  return [
    `${ov} Dot ball. Tight line from ${bowler}, ${batsman} plays it solidly.`,
    `${ov} No run. ${bowler} keeps the pressure on ${batsman} with a sharp delivery.`,
    `${ov} Well bowled by ${bowler}, defended back by ${batsman} for zero.`,
  ][seed];
}

export async function generateBallCommentary(ball) {
  const fallback = deterministicCommentary(ball);
  if (getActiveAiProvider() === 'grounded-local') return fallback;

  const systemPrompt =
    'You are a crisp cricket TV commentator. Write EXACTLY ONE vivid sentence (max 22 words) describing ONLY the supplied delivery JSON. Never invent scores, partnerships, weather, crowd facts, or players not in the JSON.';
  const userPrompt = JSON.stringify({
    over: `${ball.over - 1}.${ball.ballInOver}`,
    batsman: ball.batsman,
    bowler: ball.bowler,
    runsBat: ball.runsBat,
    extras: ball.extras,
    extraType: ball.extraType,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatsman: ball.dismissedBatsman,
  });

  const text = await callLLM(systemPrompt, userPrompt, { maxTokens: 60, temperature: 0.4, timeoutMs: 3500 });
  if (!text) return fallback;
  // Clean quotes and keep strictly one line
  const cleaned = text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned.length > 220) return fallback;
  // Verify batsman or bowler appears so it's grounded
  if (
    !cleaned.toLowerCase().includes(ball.batsman.split(' ').pop().toLowerCase()) &&
    !cleaned.toLowerCase().includes(ball.bowler.split(' ').pop().toLowerCase())
  ) {
    return fallback;
  }
  return cleaned;
}

// ---------------------------------------------------------------------------
// 2. Chat moderation (deterministic abusive/toxic filter + optional LLM check)
// ---------------------------------------------------------------------------
const ABUSIVE_PATTERNS = [
  /\b(f+[\W_]*u+[\W_]*c+[\W_]*k+|f+[\W_]*c+[\W_]*k+)\w*/i,
  /\b(s+[\W_]*h+[\W_]*i+[\W_]*t+|b+[\W_]*u+[\W_]*l+[\W_]*l+[\W_]*s+[\W_]*h+[\W_]*i+[\W_]*t+)\w*/i,
  /\b(b+[\W_]*i+[\W_]*t+[\W_]*c+[\W_]*h+|b+a+s+t+a+r+d+|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+|c+u+n+t+)\w*/i,
  /\b(m+o+t+h+e+r+f+u+c+k+e+r+|m+f+e+r+|s+t+f+u+)\b/i,
  /\b(b+h+e+n+c+h+o+d+|m+a+d+a+r+c+h+o+d+|c+h+u+t+i+y+a+|g+a+a+n+d+u+|b+c+|m+c+|l+o+d+u+|k+a+m+i+n+a+|h+a+r+a+m+i+)\b/i,
  /\b(kill yourself|kys|i will kill you|die you|hope you die|stab you|murder you|shoot you)\b/i,
  /\b(n+i+g+g+e+r+|f+a+g+g+o+t+|r+e+t+a+r+d+|s+l+u+t+|w+h+o+r+e+|r+a+p+e+)\w*/i,
  /\b(idiot|moron|stupid loser|scumbag|trash human|worthless piece)\b/i,
];

function normalizeForModeration(text) {
  return text
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/\*/g, '');
}

export async function moderateChatMessage(text) {
  const normalized = normalizeForModeration(text);
  for (const rx of ABUSIVE_PATTERNS) {
    if (rx.test(text) || rx.test(normalized)) {
      return {
        allowed: false,
        category: 'abuse',
        reason: 'Message contains abusive or disrespectful language.',
      };
    }
  }

  // Excessive shouting / spam check (e.g., 10+ repeated characters)
  if (/(.)\1{9,}/.test(text)) {
    return {
      allowed: false,
      category: 'spam',
      reason: 'Message flagged as repetitive spam.',
    };
  }

  if (getActiveAiProvider() !== 'grounded-local') {
    const modRes = await callLLM(
      'You are a strict cricket fan chat moderator. Reply ONLY with JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}. Block hate speech, slurs, harassment, threats, sexual abuse, or severe profanity. Allow normal cricket banter like "what a six!" or "terrible bowling".',
      text,
      { maxTokens: 40, temperature: 0, timeoutMs: 2500 }
    );
    if (modRes) {
      try {
        const jsonMatch = modRes.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed && typeof parsed.allowed === 'boolean' && !parsed.allowed) {
            return {
              allowed: false,
              category: 'ai-moderation',
              reason: parsed.reason || 'Message flagged by AI moderation.',
            };
          }
        }
      } catch {
        // Ignore malformed LLM moderation JSON; rely on deterministic filter
      }
    }
  }

  return { allowed: true, category: 'clean', reason: null };
}

// ---------------------------------------------------------------------------
// 3. Grounded "Ask the Match" Q&A with anti-hallucination verification
// ---------------------------------------------------------------------------
const UNANSWERABLE_REGEX =
  /\b(weather|rain|temperature|humidity|forecast|pitch report|toss|umpire|referee|commentator|salary|net worth|age|born|birthday|wife|married|girlfriend|career|world cup|ipl|odi|test match|last year|previous match|history|who will win|predict the winner|probability|win percentage|odds|betting|capital of|president|prime minister|movie|stock|crypto|bitcoin|recipe)\b/i;

function extractNumbersFromFactSheet(factSheet) {
  const nums = new Set(['0', '1', '2', '3', '4', '5', '6', '10']);
  const text = JSON.stringify(factSheet);
  const matches = text.match(/\d+(\.\d+)?/g) || [];
  for (const m of matches) {
    nums.add(m);
    nums.add(String(parseFloat(m)));
  }
  return nums;
}

function deterministicAnswer(question, factSheet) {
  const q = question.trim().toLowerCase();

  // Check if there are any balls yet
  const totalBalls =
    factSheet.innings1.batting.reduce((s, b) => s + b.balls, 0) +
    factSheet.innings2.batting.reduce((s, b) => s + b.balls, 0);

  if (UNANSWERABLE_REGEX.test(q)) {
    return {
      answer:
        "I can't answer that from this match's stored ball-by-ball data. I only have live match stats (score, overs, run rate, batters, bowlers, boundaries, extras, wickets, and prediction leaderboard).",
      refused: true,
      grounded: true,
    };
  }

  if (totalBalls === 0 && !q.includes('leaderboard') && !q.includes('venue') && !q.includes('team')) {
    return {
      answer: 'No deliveries have been bowled in this match round yet, so there are no match stats to report.',
      refused: false,
      grounded: true,
    };
  }

  // Venue / teams
  if (q.includes('venue') || q.includes('where is') || q.includes('stadium')) {
    return {
      answer: `${factSheet.matchTitle} is being played at ${factSheet.venue}.`,
      refused: false,
      grounded: true,
    };
  }

  // Specific player lookup (match by last name or full name)
  const allPlayers = [
    ...factSheet.innings1.batting.map((b) => ({ type: 'bat', inn: 1, team: factSheet.innings1.team, data: b })),
    ...factSheet.innings2.batting.map((b) => ({ type: 'bat', inn: 2, team: factSheet.innings2.team, data: b })),
    ...factSheet.innings1.bowling.map((bw) => ({ type: 'bowl', inn: 1, team: factSheet.innings2.team, data: bw })),
    ...factSheet.innings2.bowling.map((bw) => ({ type: 'bowl', inn: 2, team: factSheet.innings1.team, data: bw })),
  ];

  // Top scorer / highest runs / leading run scorer
  if (
    q.includes('top scorer') ||
    q.includes('highest scorer') ||
    q.includes('most runs') ||
    q.includes('leading run') ||
    q.includes('best batter') ||
    q.includes('best batsman')
  ) {
    const ts = factSheet.topScorer;
    if (!ts) {
      return { answer: 'No batting data is recorded yet.', refused: false, grounded: true };
    }
    return {
      answer: `The top scorer so far is ${ts.name} (${ts.team}, Innings ${ts.innings}) with ${ts.runs} run${ts.runs === 1 ? '' : 's'} off ${ts.balls} ball${ts.balls === 1 ? '' : 's'} (${ts.fours} fours, ${ts.sixes} sixes, SR ${ts.strikeRate}).`,
      refused: false,
      grounded: true,
    };
  }

  // Top wicket taker / best bowler
  if (
    q.includes('top wicket') ||
    q.includes('most wicket') ||
    q.includes('highest wicket') ||
    q.includes('best bowler') ||
    q.includes('leading wicket')
  ) {
    const tw = factSheet.topWicketTaker;
    if (!tw || tw.wickets === 0) {
      return { answer: 'No wickets have been taken yet in this match round.', refused: false, grounded: true };
    }
    return {
      answer: `The leading wicket-taker is ${tw.name} (${tw.team}, Innings ${tw.innings}) with ${tw.wickets} wicket${tw.wickets === 1 ? '' : 's'} for ${tw.runs} run${tw.runs === 1 ? '' : 's'} in ${tw.overs} overs (econ ${tw.economy}).`,
      refused: false,
      grounded: true,
    };
  }

  // Score / overs / run rate / status / target
  if (
    q.includes('score') ||
    q.includes('run rate') ||
    q.includes('target') ||
    q.includes('need to win') ||
    q.includes('how many runs') && (q.includes('need') || q.includes('total') || q.includes('team')) ||
    q.includes('what over') ||
    q.includes('overs') && !q.includes('over ') ||
    q.includes('who is winning')
  ) {
    const parts = [];
    if (factSheet.innings1.overs !== '0.0' || factSheet.innings1.runs > 0) {
      parts.push(
        `${factSheet.innings1.team}: ${factSheet.innings1.runs}/${factSheet.innings1.wickets} in ${factSheet.innings1.overs} overs (RR ${factSheet.innings1.runRate})`
      );
    }
    if (factSheet.currentInnings === 2) {
      parts.push(
        `${factSheet.innings2.team}: ${factSheet.innings2.runs}/${factSheet.innings2.wickets} in ${factSheet.innings2.overs} overs (RR ${factSheet.innings2.runRate})`
      );
      if (factSheet.currentScore.target !== null && factSheet.status !== 'completed') {
        parts.push(
          `Target is ${factSheet.currentScore.target}; ${factSheet.innings2.team} need ${factSheet.currentScore.runsNeeded} runs off ${factSheet.currentScore.ballsRemaining} balls (RRR ${factSheet.currentScore.requiredRate}).`
        );
      }
    }
    if (factSheet.result) parts.push(`Result: ${factSheet.result}.`);
    return { answer: parts.join(' | '), refused: false, grounded: true };
  }

  // Sixes / fours / boundaries
  if (q.includes('six') || q.includes('four') || q.includes('boundar')) {
    const i1 = factSheet.innings1;
    const i2 = factSheet.innings2;
    const totalFours = i1.fours + i2.fours;
    const totalSixes = i1.sixes + i2.sixes;
    return {
      answer: `Total boundaries in this match round: ${totalFours} four${totalFours === 1 ? '' : 's'} and ${totalSixes} six${totalSixes === 1 ? '' : 'es'} (${i1.team}: ${i1.fours} fours, ${i1.sixes} sixes; ${i2.team}: ${i2.fours} fours, ${i2.sixes} sixes).`,
      refused: false,
      grounded: true,
    };
  }

  // Extras
  if (q.includes('extra') || q.includes('wide') || q.includes('no ball') || q.includes('no-ball') || q.includes('noball')) {
    const i1 = factSheet.innings1.extras;
    const i2 = factSheet.innings2.extras;
    return {
      answer: `Extras conceded: ${factSheet.innings1.team} innings — ${i1.total} (${i1.wides} wides, ${i1.noBalls} no-balls, ${i1.byes} byes, ${i1.legByes} leg-byes). ${factSheet.innings2.team} innings — ${i2.total} (${i2.wides} wides, ${i2.noBalls} no-balls, ${i2.byes} byes, ${i2.legByes} leg-byes).`,
      refused: false,
      grounded: true,
    };
  }

  // Wickets / fall of wickets
  if (q.includes('wicket') || q.includes('who got out') || q.includes('dismiss')) {
    const activeInn = factSheet.currentInnings === 1 ? factSheet.innings1 : factSheet.innings2;
    const fow = [...factSheet.innings1.fallOfWickets, ...factSheet.innings2.fallOfWickets];
    if (fow.length === 0) {
      return { answer: 'No wickets have fallen yet in this match round.', refused: false, grounded: true };
    }
    const latest = activeInn.fallOfWickets[activeInn.fallOfWickets.length - 1] || fow[fow.length - 1];
    return {
      answer: `${fow.length} wicket${fow.length === 1 ? '' : 's'} fallen overall (${factSheet.innings1.team}: ${factSheet.innings1.wickets}, ${factSheet.innings2.team}: ${factSheet.innings2.wickets}). Latest: ${latest.player} (${latest.dismissal}) at ${latest.runs}/${latest.wicketNumber} (${latest.overs} ov).`,
      refused: false,
      grounded: true,
    };
  }

  // Current batters / crease / bowler
  if (q.includes('batting') || q.includes('at the crease') || q.includes('current batter') || q.includes('striker')) {
    const bats = factSheet.activeBatters;
    if (!bats.length) {
      return { answer: 'No active batters right now.', refused: false, grounded: true };
    }
    const desc = bats.map((b) => `${b.name} ${b.runs}*(${b.balls})`).join(' and ');
    return {
      answer: `Currently at the crease for ${factSheet.battingTeam}: ${desc}.`,
      refused: false,
      grounded: true,
    };
  }

  if (q.includes('bowling') || q.includes('current bowler') || q.includes('who is bowling')) {
    const bw = factSheet.currentBowler;
    if (!bw) {
      return { answer: 'No current bowler recorded yet.', refused: false, grounded: true };
    }
    return {
      answer: `Current bowler for ${factSheet.bowlingTeam}: ${bw.name} — ${bw.overs} overs, ${bw.runs} runs, ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} (econ ${bw.economy}).`,
      refused: false,
      grounded: true,
    };
  }

  // Last ball
  if (q.includes('last ball') || q.includes('latest ball') || q.includes('previous ball')) {
    const lb = factSheet.lastBall;
    if (!lb) return { answer: 'No ball has been bowled yet.', refused: false, grounded: true };
    return {
      answer: `Last delivery (seq #${lb.seq}, ${lb.over - 1}.${lb.ballInOver}): ${lb.bowler} to ${lb.batsman} — ${lb.commentary || lb.label}.`,
      refused: false,
      grounded: true,
    };
  }

  // Specific over summary e.g. "over 2"
  const overMatch = q.match(/over\s*(\d+)/);
  if (overMatch) {
    const ovNum = Number(overMatch[1]);
    const inn = q.includes('innings 1') || q.includes('1st')
      ? factSheet.innings1
      : q.includes('innings 2') || q.includes('2nd')
      ? factSheet.innings2
      : factSheet.currentInnings === 2
      ? factSheet.innings2
      : factSheet.innings1;
    const ov = inn.oversSummary.find((o) => o.over === ovNum);
    if (!ov) {
      return {
        answer: `Over ${ovNum} of ${inn.team}'s innings has not been bowled yet, so I cannot report stats for it.`,
        refused: true,
        grounded: true,
      };
    }
    return {
      answer: `${inn.team} Over ${ov.over}: ${ov.runs} run${ov.runs === 1 ? '' : 's'}, ${ov.wickets} wicket${ov.wickets === 1 ? '' : 's'} (${ov.legalBalls} legal balls, bucket ${ov.bucket}).`,
      refused: false,
      grounded: true,
    };
  }

  // Leaderboard
  if (q.includes('leaderboard') || q.includes('top predictor') || q.includes('leading fan')) {
    if (!factSheet.leaderboardTop3.length) {
      return { answer: 'No fan predictions have been scored yet on the leaderboard.', refused: false, grounded: true };
    }
    const list = factSheet.leaderboardTop3
      .map((p) => `#${p.rank} ${p.name} (${p.points} pts)`)
      .join(', ');
    return { answer: `Top predictors: ${list}.`, refused: false, grounded: true };
  }

  // Specific player match
  const matchedBat = allPlayers.filter(
    (p) =>
      p.type === 'bat' &&
      (q.includes(p.data.name.toLowerCase()) || q.includes(p.data.name.split(' ').pop().toLowerCase()))
  );
  const matchedBowl = allPlayers.filter(
    (p) =>
      p.type === 'bowl' &&
      (q.includes(p.data.name.toLowerCase()) || q.includes(p.data.name.split(' ').pop().toLowerCase()))
  );
  if (matchedBat.length > 0 || matchedBowl.length > 0) {
    const lines = [];
    for (const mb of matchedBat) {
      lines.push(
        `${mb.data.name} batting (${mb.team}, Inn ${mb.inn}): ${mb.data.runs} runs off ${mb.data.balls} balls (${mb.data.fours}x4, ${mb.data.sixes}x6, SR ${mb.data.strikeRate}, ${mb.data.dismissal})`
      );
    }
    for (const mbw of matchedBowl) {
      lines.push(
        `${mbw.data.name} bowling (${mbw.team}, Inn ${mbw.inn}): ${mbw.data.wickets}/${mbw.data.runs} in ${mbw.data.overs} overs (econ ${mbw.data.economy})`
      );
    }
    return { answer: lines.join('. ') + '.', refused: false, grounded: true };
  }

  // Fallback refusal for anything we cannot verify from stored data
  return {
    answer:
      "I don't have enough stored match data to answer that reliably. Try asking about the score, run rate, top scorer, leading wicket-taker, boundaries, extras, last ball, a specific over, or any player in this match.",
    refused: true,
    grounded: true,
  };
}

export async function answerMatchQuestion(question, factSheet) {
  const cleanQ = String(question || '').trim();
  if (!cleanQ) {
    return { answer: 'Please ask a question about the live match.', refused: true, grounded: true };
  }

  // Always block clearly unanswerable/external questions first
  if (UNANSWERABLE_REGEX.test(cleanQ)) {
    return deterministicAnswer(cleanQ, factSheet);
  }

  // If no external LLM key, return exact deterministic grounded answer
  if (getActiveAiProvider() === 'grounded-local') {
    return deterministicAnswer(cleanQ, factSheet);
  }

  const systemPrompt = [
    'You are "Ask the Match", a strictly grounded cricket stats assistant.',
    'Answer ONLY using numbers, players, and events present in the JSON factSheet.',
    'NEVER invent, estimate, or extrapolate any stat, score, weather, toss, career record, or future result.',
    'If the factSheet cannot answer the question, reply with: "I cannot answer that from the stored match data."',
    'Keep the answer concise (1-2 sentences).',
  ].join(' ');

  const llmText = await callLLM(
    systemPrompt,
    `FACTSHEET:\n${JSON.stringify(factSheet)}\n\nQUESTION: ${cleanQ}`,
    { maxTokens: 120, temperature: 0, timeoutMs: 4500 }
  );

  if (!llmText) {
    return deterministicAnswer(cleanQ, factSheet);
  }

  // Anti-hallucination numeric guardrail: every number in the LLM output must exist in factSheet
  const allowedNumbers = extractNumbersFromFactSheet(factSheet);
  const outputNumbers = llmText.match(/\d+(\.\d+)?/g) || [];
  for (const n of outputNumbers) {
    if (!allowedNumbers.has(n) && !allowedNumbers.has(String(parseFloat(n)))) {
      // LLM introduced an unverified number -> fall back to deterministic verified answer
      return deterministicAnswer(cleanQ, factSheet);
    }
  }

  const isRefusal = /cannot answer|don't have|not available|no data/i.test(llmText);
  return {
    answer: llmText,
    refused: isRefusal,
    grounded: true,
    provider: getActiveAiProvider(),
  };
}

// ---------------------------------------------------------------------------
// 4. G2: AI Innings Summary with exactly 3 grounded highlights
// ---------------------------------------------------------------------------
export async function generateInningsSummary(inningsNum, inningsState, teamName) {
  const topBat = [...inningsState.battingCard].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowl = [...inningsState.bowlingCard].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bigOver = [...inningsState.oversSummary].sort((a, b) => b.runs - a.runs)[0];

  const highlights = [
    topBat
      ? `${topBat.name} led the charge with ${topBat.runs} off ${topBat.balls} balls (${topBat.fours} fours, ${topBat.sixes} sixes).`
      : `Team posted ${inningsState.runs}/${inningsState.wickets} in ${inningsState.overs} overs.`,
    topBowl && topBowl.wickets > 0
      ? `${topBowl.name} was the pick of the bowlers with ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs.`
      : `${inningsState.extras.total} extras conceded across ${inningsState.overs} overs.`,
    bigOver
      ? `Momentum swung in Over ${bigOver.over}, which produced ${bigOver.runs} runs (${bigOver.wickets} wicket${bigOver.wickets === 1 ? '' : 's'}).`
      : `${inningsState.fours} fours and ${inningsState.sixes} sixes struck in total.`,
  ];

  const fallbackSummary = `${teamName} finished Innings ${inningsNum} on ${inningsState.runs}/${inningsState.wickets} (${inningsState.overs} overs, RR ${inningsState.runRate}).`;

  if (getActiveAiProvider() === 'grounded-local') {
    return { summary: fallbackSummary, highlights };
  }

  const llmText = await callLLM(
    'Summarize this cricket innings strictly from JSON data. Return JSON only: {"summary":"one sentence","highlights":["h1","h2","h3"]}. Do not invent any number.',
    JSON.stringify({
      innings: inningsNum,
      team: teamName,
      runs: inningsState.runs,
      wickets: inningsState.wickets,
      overs: inningsState.overs,
      runRate: inningsState.runRate,
      fours: inningsState.fours,
      sixes: inningsState.sixes,
      topBat,
      topBowl,
      bigOver: bigOver ? { over: bigOver.over, runs: bigOver.runs, wickets: bigOver.wickets } : null,
    }),
    { maxTokens: 160, temperature: 0.2, timeoutMs: 4000 }
  );

  if (llmText) {
    try {
      const m = llmText.match(/\{[\s\S]*\}/);
      if (m) {
        const parsed = JSON.parse(m[0]);
        if (parsed.summary && Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
          return { summary: String(parsed.summary), highlights: parsed.highlights.map(String) };
        }
      }
    } catch {
      // Fallback below
    }
  }

  return { summary: fallbackSummary, highlights };
}
