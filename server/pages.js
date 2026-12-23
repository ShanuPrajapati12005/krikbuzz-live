// Shared by the client router, HTTP deep links and offline shell.
export const matchViews=['Commentary','Scorecard','Insights','Players'];
export const pages={
  '/':'Match centre',
  ...Object.fromEntries(matchViews.map(name=>['/'+name.toLowerCase(),name])),
  '/predict':'Predict','/ask':'Ask the match','/chat':'Fan chat','/leaderboard':'Leaderboard',
};
