export const EXTRA_TEAMS = {
  ENG: {
    code: 'ENG',
    name: 'England',
    players: ['Phil Salt', 'Jos Buttler', 'Will Jacks', 'Harry Brook', 'Liam Livingstone', 'Sam Curran', 'Moeen Ali', 'Jofra Archer', 'Adil Rashid', 'Mark Wood', 'Reece Topley'],
    bowlers: ['Jofra Archer', 'Mark Wood', 'Sam Curran', 'Adil Rashid', 'Reece Topley', 'Moeen Ali'],
  },
  SA: {
    code: 'SA',
    name: 'South Africa',
    players: ['Quinton de Kock', 'Reeza Hendricks', 'Aiden Markram', 'Heinrich Klaasen', 'David Miller', 'Tristan Stubbs', 'Marco Jansen', 'Kagiso Rabada', 'Anrich Nortje', 'Keshav Maharaj', 'Tabraiz Shamsi'],
    bowlers: ['Kagiso Rabada', 'Anrich Nortje', 'Marco Jansen', 'Keshav Maharaj', 'Tabraiz Shamsi', 'Aiden Markram'],
  },
  PAK: {
    code: 'PAK',
    name: 'Pakistan',
    players: ['Babar Azam', 'Mohammad Rizwan', 'Fakhar Zaman', 'Saim Ayub', 'Iftikhar Ahmed', 'Shadab Khan', 'Imad Wasim', 'Shaheen Afridi', 'Naseem Shah', 'Haris Rauf', 'Abrar Ahmed'],
    bowlers: ['Shaheen Afridi', 'Naseem Shah', 'Haris Rauf', 'Shadab Khan', 'Imad Wasim'],
  },
  NZ: {
    code: 'NZ',
    name: 'New Zealand',
    players: ['Devon Conway', 'Finn Allen', 'Kane Williamson', 'Daryl Mitchell', 'Glenn Phillips', 'Mitchell Santner', 'Jimmy Neesham', 'Trent Boult', 'Lockie Ferguson', 'Matt Henry', 'Ish Sodhi'],
    bowlers: ['Trent Boult', 'Lockie Ferguson', 'Matt Henry', 'Mitchell Santner', 'Ish Sodhi'],
  },
  INDW: {
    code: 'INDW',
    name: 'India Women',
    players: ['Smriti Mandhana', 'Shafali Verma', 'Jemimah Rodrigues', 'Harmanpreet Kaur', 'Richa Ghosh', 'Deepti Sharma', 'Pooja Vastrakar', 'Radha Yadav', 'Renuka Singh', 'Shreyanka Patil', 'Arundhati Reddy'],
    bowlers: ['Renuka Singh', 'Deepti Sharma', 'Pooja Vastrakar', 'Radha Yadav', 'Shreyanka Patil'],
  },
  AUSW: {
    code: 'AUSW',
    name: 'Australia Women',
    players: ['Alyssa Healy', 'Beth Mooney', 'Ellyse Perry', 'Ashleigh Gardner', 'Tahlia McGrath', 'Grace Harris', 'Annabel Sutherland', 'Georgia Wareham', 'Megan Schutt', 'Alana King', 'Kim Garth'],
    bowlers: ['Megan Schutt', 'Ellyse Perry', 'Ashleigh Gardner', 'Annabel Sutherland', 'Georgia Wareham'],
  },
  SL: {
    code: 'SL',
    name: 'Sri Lanka',
    players: ['Pathum Nissanka', 'Kusal Mendis', 'Kamindu Mendis', 'Charith Asalanka', 'Angelo Mathews', 'Wanindu Hasaranga', 'Dasun Shanaka', 'Maheesh Theekshana', 'Matheesha Pathirana', 'Dilshan Madushanka', 'Nuwan Thushara'],
    bowlers: ['Matheesha Pathirana', 'Wanindu Hasaranga', 'Maheesh Theekshana', 'Dilshan Madushanka', 'Nuwan Thushara'],
  },
  BAN: {
    code: 'BAN',
    name: 'Bangladesh',
    players: ['Litton Das', 'Tanzid Hasan', 'Najmul Shanto', 'Towhid Hridoy', 'Shakib Al Hasan', 'Mahmudullah', 'Rishad Hossain', 'Taskin Ahmed', 'Mustafizur Rahman', 'Tanzim Hasan', 'Shoriful Islam'],
    bowlers: ['Taskin Ahmed', 'Mustafizur Rahman', 'Shakib Al Hasan', 'Rishad Hossain', 'Shoriful Islam'],
  },
  MI: {
    code: 'MI',
    name: 'Mumbai Indians',
    players: ['Rohit Sharma', 'Ishan Kishan', 'Suryakumar Yadav', 'Tilak Varma', 'Hardik Pandya', 'Tim David', 'Nehal Wadhera', 'Jasprit Bumrah', 'Piyush Chawla', 'Gerald Coetzee', 'Akash Madhwal'],
    bowlers: ['Jasprit Bumrah', 'Gerald Coetzee', 'Hardik Pandya', 'Piyush Chawla', 'Akash Madhwal'],
  },
  CSK: {
    code: 'CSK',
    name: 'Chennai Super Kings',
    players: ['Ruturaj Gaikwad', 'Devon Conway', 'Ajinkya Rahane', 'Shivam Dube', 'Ravindra Jadeja', 'MS Dhoni', 'Moeen Ali', 'Deepak Chahar', 'Tushar Deshpande', 'Maheesh Theekshana', 'Matheesha Pathirana'],
    bowlers: ['Deepak Chahar', 'Ravindra Jadeja', 'Matheesha Pathirana', 'Maheesh Theekshana', 'Tushar Deshpande'],
  },
  WI: {
    code: 'WI',
    name: 'West Indies',
    players: ['Brandon King', 'Johnson Charles', 'Nicholas Pooran', 'Rovman Powell', 'Andre Russell', 'Sherfane Rutherford', 'Romario Shepherd', 'Akeal Hosein', 'Alzarri Joseph', 'Gudakesh Motie', 'Shamar Joseph'],
    bowlers: ['Alzarri Joseph', 'Andre Russell', 'Akeal Hosein', 'Gudakesh Motie', 'Shamar Joseph'],
  },
};

function makeSeededRng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function commentForSeededBall(ov, batsman, bowler, runsBat, isWicket, wicketType) {
  if (isWicket) return `${ov} WICKET! ${bowler} strikes — ${batsman} is ${wicketType}.`;
  if (runsBat === 6) return `${ov} SIX! ${batsman} launches ${bowler} over deep mid-wicket.`;
  if (runsBat === 4) return `${ov} FOUR! Crisp boundary by ${batsman} off ${bowler}.`;
  if (runsBat === 2) return `${ov} ${batsman} works ${bowler} into the gap for two.`;
  if (runsBat === 1) return `${ov} Single rotated by ${batsman} off ${bowler}.`;
  return `${ov} Dot ball, disciplined line from ${bowler} to ${batsman}.`;
}

/**
 * Generates a realistic completed T5 scorecard with full ball-by-ball rows.
 */
export function buildCompletedSeedBalls(matchDef, teamsMap, baseTimestamp) {
  const rng = makeSeededRng(matchDef.id);
  const maxOvers = matchDef.maxOvers || 5;
  const rows = [];
  let seq = 0;
  let inn1Total = 0;

  for (const innings of [1, 2]) {
    const batCode = innings === 1 ? matchDef.team1Code : matchDef.team2Code;
    const bowlCode = innings === 1 ? matchDef.team2Code : matchDef.team1Code;
    const batTeam = teamsMap[batCode];
    const bowlTeam = teamsMap[bowlCode];

    let striker = batTeam.players[0];
    let nonStriker = batTeam.players[1];
    let nextIdx = 2;
    let legalBalls = 0;
    let runs = 0;
    let wickets = 0;

    while (legalBalls < maxOvers * 6 && wickets < 10) {
      if (innings === 2 && runs >= inn1Total + 1) break;

      const overNum = Math.floor(legalBalls / 6) + 1;
      const ballInOver = (legalBalls % 6) + 1;
      const bowler = bowlTeam.bowlers[(overNum - 1) % bowlTeam.bowlers.length];
      const r = rng();

      let runsBat = 0;
      let isWicket = false;
      let wicketType = null;
      if (r < 0.24) runsBat = 0;
      else if (r < 0.50) runsBat = 1;
      else if (r < 0.63) runsBat = 2;
      else if (r < 0.79) runsBat = 4;
      else if (r < 0.89) runsBat = 6;
      else {
        isWicket = true;
        wicketType = r < 0.94 ? 'caught' : r < 0.97 ? 'bowled' : 'lbw';
      }

      seq += 1;
      runs += runsBat;
      legalBalls += 1;
      if (isWicket) wickets += 1;

      const label = isWicket ? 'W' : String(runsBat);
      const ovLabel = `${overNum - 1}.${ballInOver}`;

      rows.push({
        matchId: matchDef.id,
        seq,
        round: 1,
        innings,
        overNum,
        ballInOver,
        isLegal: 1,
        battingTeam: batCode,
        bowlingTeam: bowlCode,
        batsman: striker,
        nonStriker,
        bowler,
        runsBat,
        extras: 0,
        extraType: null,
        totalRuns: runsBat,
        isWicket: isWicket ? 1 : 0,
        wicketType,
        dismissedBatsman: isWicket ? striker : null,
        label,
        commentary: commentForSeededBall(ovLabel, striker, bowler, runsBat, isWicket, wicketType),
        createdAt: baseTimestamp + seq * 3000,
      });

      if (isWicket) {
        striker = batTeam.players[nextIdx] || batTeam.players[batTeam.players.length - 1];
        nextIdx += 1;
      } else if (runsBat % 2 === 1) {
        [striker, nonStriker] = [nonStriker, striker];
      }

      if (legalBalls % 6 === 0) {
        [striker, nonStriker] = [nonStriker, striker];
      }
    }

    if (innings === 1) inn1Total = runs;
  }

  return rows;
}

export function getCatalogMatches(now = Date.now(), demoMaxOvers = 5) {
  const HOUR = 60 * 60 * 1000;
  return [
    {
      id: 'demo',
      title: 'India vs Australia — Live T5 Thriller',
      shortTitle: 'IND vs AUS',
      series: 'Krikbuzz Champions Series',
      venue: 'Wankhede Stadium, Mumbai',
      team1Code: 'IND',
      team1Name: 'India',
      team2Code: 'AUS',
      team2Name: 'Australia',
      maxOvers: demoMaxOvers,
      status: 'live',
      dayGroup: 'live',
      scheduledAt: now - 15 * 60 * 1000,
    },
    {
      id: 'live-eng-sa',
      title: 'England vs South Africa — Super 8',
      shortTitle: 'ENG vs SA',
      series: 'Global T5 Championship',
      venue: "Lord's, London",
      team1Code: 'ENG',
      team1Name: 'England',
      team2Code: 'SA',
      team2Name: 'South Africa',
      maxOvers: demoMaxOvers,
      status: 'live',
      dayGroup: 'live',
      scheduledAt: now - 10 * 60 * 1000,
    },
    {
      id: 'done-today-pak-nz',
      title: 'Pakistan vs New Zealand — 2nd T5',
      shortTitle: 'PAK vs NZ',
      series: 'Tri-Nation Series',
      venue: 'Gaddafi Stadium, Lahore',
      team1Code: 'PAK',
      team1Name: 'Pakistan',
      team2Code: 'NZ',
      team2Name: 'New Zealand',
      maxOvers: 5,
      status: 'completed',
      dayGroup: 'today',
      scheduledAt: now - 3 * HOUR,
    },
    {
      id: 'done-today-indw-ausw',
      title: 'India Women vs Australia Women — T5',
      shortTitle: 'INDW vs AUSW',
      series: "Women's Champions Trophy",
      venue: 'M. Chinnaswamy Stadium, Bengaluru',
      team1Code: 'INDW',
      team1Name: 'India Women',
      team2Code: 'AUSW',
      team2Name: 'Australia Women',
      maxOvers: 5,
      status: 'completed',
      dayGroup: 'today',
      scheduledAt: now - 6 * HOUR,
    },
    {
      id: 'done-yest-sl-ban',
      title: 'Sri Lanka vs Bangladesh — Decider',
      shortTitle: 'SL vs BAN',
      series: 'Asia T5 Cup',
      venue: 'R. Premadasa Stadium, Colombo',
      team1Code: 'SL',
      team1Name: 'Sri Lanka',
      team2Code: 'BAN',
      team2Name: 'Bangladesh',
      maxOvers: 5,
      status: 'completed',
      dayGroup: 'yesterday',
      scheduledAt: now - 26 * HOUR,
    },
    {
      id: 'done-yest-mi-csk',
      title: 'Mumbai Indians vs Chennai Super Kings',
      shortTitle: 'MI vs CSK',
      series: 'Premier T5 League',
      venue: 'Wankhede Stadium, Mumbai',
      team1Code: 'MI',
      team1Name: 'Mumbai Indians',
      team2Code: 'CSK',
      team2Name: 'Chennai Super Kings',
      maxOvers: 5,
      status: 'completed',
      dayGroup: 'yesterday',
      scheduledAt: now - 30 * HOUR,
    },
    {
      id: 'up-wi-ind',
      title: 'West Indies vs India — 1st T5',
      shortTitle: 'WI vs IND',
      series: 'Caribbean Bilateral Tour',
      venue: 'Kensington Oval, Bridgetown',
      team1Code: 'WI',
      team1Name: 'West Indies',
      team2Code: 'IND',
      team2Name: 'India',
      maxOvers: 5,
      status: 'upcoming',
      dayGroup: 'upcoming',
      scheduledAt: now + 2 * HOUR,
    },
    {
      id: 'up-aus-eng',
      title: 'Australia vs England — Ashes T5',
      shortTitle: 'AUS vs ENG',
      series: 'Ashes White-Ball Series',
      venue: 'MCG, Melbourne',
      team1Code: 'AUS',
      team1Name: 'Australia',
      team2Code: 'ENG',
      team2Name: 'England',
      maxOvers: 5,
      status: 'upcoming',
      dayGroup: 'upcoming',
      scheduledAt: now + 22 * HOUR,
    },
  ];
}
