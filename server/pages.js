import {fixtures,teamName} from './fixtures.js';

// Shared by the client router, HTTP deep links and offline shell.
export const matchViews=['Commentary','Scorecard','Insights','Players'];
export const pages={
  '/':'Match centre',
  ...Object.fromEntries(matchViews.map(name=>['/'+name.toLowerCase(),name])),
  '/predict':'Predict','/ask':'Ask the match','/chat':'Fan chat','/leaderboard':'Leaderboard',
};

const summaries={
  '/':'Follow the live cricket score and ball-by-ball commentary, predict the next over and ask AI about the scorecard.',
  '/commentary':'Follow each delivery in English or Hindi and catch up on boundaries, wickets and completed overs.',
  '/scorecard':'Check batting scores, bowling figures and extras for each innings as the match unfolds.',
  '/insights':'Explore scoring patterns, over-by-over runs and the key moments shaping the match.',
  '/players':'Explore both playing XIs and see how individual players are performing.',
  '/predict':'Pick the next over’s run range before the first ball and track your points.',
  '/ask':'Ask a question by voice or text and get an answer based on the match scorecard.',
  '/chat':'Join the fan conversation as each ball is played.',
  '/leaderboard':'Follow prediction rankings and see how many picks each fan got right.',
};

export function pageInfo(path,id){
  const teams=fixtures[id].map(code=>teamName[code]).join(' vs ');
  const section=pages[path],summary=summaries[path];
  return {
    teams,section,summary,
    title:teams+' T10 '+(path==='/'?'Live cricket score':section)+' | Krikbuzz Live',
    description:teams+' · Simulated T10. '+summary,
    url:path+(id==='rivals'?'?match=rivals':''),
  };
}
