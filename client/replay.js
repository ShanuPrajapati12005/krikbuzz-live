// Pure client logic shared by the live view and reconnect tests.
export function classifyDelivery(cursor, seq) {
  if (!Number.isSafeInteger(seq) || seq<1) return 'gap';
  if (seq<=cursor) return 'duplicate';
  return seq===cursor+1 ? 'next' : 'gap';
}

export function appendDelivery(balls, ball) {
  if (balls.at(-1)?.round!==ball.round) return [ball];
  if (ball.seq<=balls.at(-1).seq) return balls;
  return [...balls,ball];
}

export function createReplay(initial) {
  let cursor=initial.match.seq;
  let recent=initial.balls;
  const review=[];
  const totals={from:cursor+1, count:0, runs:0, wickets:0, boundaries:0, teams:[]};
  return {
    get cursor(){return cursor;},
    receive(ball) {
      const kind=classifyDelivery(cursor,ball.seq);
      if(kind!=='next') return kind;
      cursor=ball.seq;
      recent=appendDelivery(recent,ball);
      if(review.length===12)review.shift();
      review.push(ball);
      totals.count++;
      totals.runs+=ball.runs;
      totals.wickets+=Number(ball.wicket);
      totals.boundaries+=Number([4,6].includes(ball.outcome));
      if(!totals.teams.includes(ball.team))totals.teams.push(ball.team);
      return kind;
    },
    finish(frame) {
      if (frame.type!=='sync'||frame.match.seq!==cursor) throw Error('Replay cursor mismatch');
      const {type,...state}=frame;
      return {data:{...state,balls:recent},recovered:totals.count?{...totals,to:cursor,review}:null};
    },
  };
}

export function reduceLive(state, message) {
  if(message.type==='ball') {
    const {match,leaderboard,recap,...ball}=message;
    if (classifyDelivery(state.match.seq,ball.seq)!=='next') return state;
    return {
      ...state,match,support:{round:match.round,seq:ball.seq,reactions:{},votes:state.support?.round===ball.round?state.support.votes:{}},balls:appendDelivery(state.balls,ball),
      leaderboard:leaderboard??state.leaderboard,recap:recap??state.recap,
    };
  }
  if(message.type==='support'&&message.support.seq===state.match.seq)return {...state,support:message.support};
  if(message.type==='identity'){
    const update=row=>row.userId===message.userId?{...row,name:message.name}:row;
    return {...state,chat:state.chat.map(update),leaderboard:state.leaderboard.map(update)};
  }
  if(message.type==='removed')return {...state,chat:state.chat.filter(c=>c.id!==message.id)};
  if(message.type==='chat') {
    if(state.chat.some(c=>c.id===message.id))return state;
    return {...state,chat:[...state.chat,message].slice(-50)};
  }
  if(message.type==='commentary') {
    return {...state,balls:state.balls.map(b=>b.seq===message.seq?
      {...b,commentary:message.commentary,source:message.source}:b)};
  }
  if(message.type==='summary') {
    const prior=state.recap;
    const next=message.recap;
    if(prior && (next.round<prior.round || (prior.round===next.round && next.innings<prior.innings))) return state;
    return {...state,recap:next};
  }
  return state;
}
