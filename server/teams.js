import { EXTRA_TEAMS } from './seedMatches.js';

export const TEAMS = {
  IND: {
    code: 'IND',
    name: 'India',
    color: '#0b66c3',
    accent: '#ff9933',
    players: [
      'Rohit Sharma', 'Yashasvi Jaiswal', 'Virat Kohli', 'Suryakumar Yadav',
      'Hardik Pandya', 'Rishabh Pant', 'Ravindra Jadeja', 'Axar Patel',
      'Jasprit Bumrah', 'Arshdeep Singh', 'Mohammed Siraj',
    ],
    bowlers: [
      'Jasprit Bumrah', 'Arshdeep Singh', 'Mohammed Siraj', 'Hardik Pandya',
      'Ravindra Jadeja', 'Axar Patel',
    ],
  },
  AUS: {
    code: 'AUS',
    name: 'Australia',
    color: '#eab308',
    accent: '#15803d',
    players: [
      'Travis Head', 'Mitchell Marsh', 'Steve Smith', 'Glenn Maxwell',
      'Josh Inglis', 'Marcus Stoinis', 'Tim David', 'Pat Cummins',
      'Mitchell Starc', 'Josh Hazlewood', 'Adam Zampa',
    ],
    bowlers: [
      'Mitchell Starc', 'Pat Cummins', 'Josh Hazlewood', 'Adam Zampa',
      'Glenn Maxwell', 'Marcus Stoinis',
    ],
  },
  ...EXTRA_TEAMS,
};
