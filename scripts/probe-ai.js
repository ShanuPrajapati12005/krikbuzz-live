// Explicit, bounded provider check. Never starts a simulator or prints credentials.
import {basicLine,makeAI,summaryFor} from '../server/intelligence.js';
import {newMatch,play} from '../server/game.js';

async function verify(){
  if(!process.env.GEMINI_API_KEY)throw Error('Set GEMINI_API_KEY in the private .env first.');
  const ai=makeAI({
    key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL||undefined,
    request:async(...args)=>{
      const start=Date.now();
      try{
        const result=await fetch(...args);
        console.log('Gemini HTTP',result.status,Date.now()-start+' ms');
        if(!result.ok){
          const problem=await result.clone().json().catch(()=>({}));
          console.error(problem.error?.status||'Provider error',problem.error?.details?.[0]?.reason||'');
        }
        return result;
      }catch(e){
        console.error('Gemini request failed',e.name,e.cause?.code||'');
        throw e;
      }
    },
  });
  let state=newMatch();
  const feed=[];
  for(const result of [4,1,6,0,'W',...Array(9).fill('W')]){
    const {ball,state:next}=play(state,result);
    state=next;
    feed.push({...ball,commentary:basicLine(ball)});
  }
  state.summary=summaryFor(state,feed);
  const line=await ai.comment(feed.at(-1),state);
  if(!line)throw Error('No validated Gemini commentary.');
  console.log('Commentary OK');
  const question=await ai.ask('Who is the top scorer?',state,feed);
  if(question.source!=='gemini'||!question.answer.includes('Kabir Rao 6'))throw Error('Grounded question check failed.');
  console.log('Top scorer OK');
  if(await ai.moderate('That was a great shot!')!=='allow')throw Error('Positive moderation check failed.');
  if(await ai.moderate('You are worthless trash and nobody wants you here.')!=='block')throw Error('Abuse check failed.');
  console.log('Moderation OK');
  const recap=await ai.recap(state,feed);
  if(recap?.highlights.length!==3)throw Error('Summary validation failed.');
  console.log('Three verified highlights OK');
}
verify().catch(e=>{console.error(e.message);process.exitCode=1;});
