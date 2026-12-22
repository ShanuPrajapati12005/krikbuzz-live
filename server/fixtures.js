// Public simulation data shared by the engine and the match centre.
export const fixtures={demo:['IND','AUS'],rivals:['ENG','SA']};
export const teamName={IND:'India',AUS:'Australia',ENG:'England',SA:'South Africa'};
export const teams = {
  IND: ['Aarav Mehta','Kabir Rao','Rohan Das','Dev Malik','Arjun Shah','Yash Patel','Neel Kumar','Samar Gill','Ishaan Joshi','Nikhil Roy','Ravi Khan'],
  AUS: ['Jack Hill','Alex Stone','Tom Davis','Liam Hart','Oscar Finch','Noah Hall','Finn Jones','Max Reid','Ethan Scott','Ben Lane','Sam Ellis'],
  ENG: ['Ben Hartley','Leo Parker','Tom Reed','Ollie Wood','Jack Bennett','Will Cole','Ryan Nash','Alex Bailey','Finn Lowe','Harry Brooks','James Lane'],
  SA: ['Liam Jacobs','Noah Botha','Adam Meyer','Ethan Smit','Thabo Dube','Zane Pillay','Kyle Adams','Neo Mokoena','Daniel Ross','Caleb Nel','Aiden Vos'],
};
export const inningsTeam=(s,n)=>fixtures[s.id||'demo'][n-1];
export function resultText(s){
  const diff=s.first.runs-s.runs;
  return diff===0?'Match tied':diff>0?teamName[s.opponent]+' won by '+diff+(diff===1?' run':' runs'):
    teamName[s.team]+' won by '+(10-s.wickets)+(s.wickets===9?' wicket':' wickets');
}
