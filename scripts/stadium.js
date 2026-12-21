// A deterministic night stadium illustration. Render once at build time, not on each ball.
export function stadium() {
  let seed=13;
  function random() {seed=seed*16807%2147483647;return seed/2147483647;}
  const repeat=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
  const glow=(id,color)=>`<radialGradient id="${id}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
  const tower=(x,y,scale,rotation)=>`<g transform="translate(${x} ${y}) rotate(${rotation}) scale(${scale})">
    <path d="M-7 0L-14 195H14L7 0M-6 17L9 39L-9 59L10 82L-10 102L11 122L-11 140L12 162" stroke="#8984ff" stroke-width="3" fill="none"/>
    <rect x="-39" y="-16" width="78" height="34" fill="#9695ff"/>
    <ellipse rx="117" ry="95" fill="url(#glow)" opacity=".64"/>
    ${repeat(32,i=>`<rect x="${(i%8)*9.5-37}" y="${Math.floor(i/8)*8-14}" width="7" height="6" rx="1.7" fill="white"/>`)}
    <ellipse rx="95" ry="29" fill="url(#white)" opacity=".7"/></g>`;
  const seam=repeat(6,i=>`<path d="M-78 ${i*3.6-9} Q-20 ${i*3.6+37} 78 ${i*3.6-12}" fill="none" stroke="${i===2||i===3?'#ffeed1':'#efcbbb'}" stroke-width="${i===2||i===3?2.8:1.9}" stroke-dasharray="${i===2||i===3?'4 1':'3 2.6'}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 620 260" width="1240" height="520">
  <defs>
    <linearGradient id="sky" x1="0.3" y1="0" x2="0.67" y2="1"><stop stop-color="#241464"/><stop offset=".4" stop-color="#4931bc"/><stop offset=".77" stop-color="#8178f4"/><stop offset="1" stop-color="#352780"/></linearGradient>
    <linearGradient id="trail"><stop stop-color="#ff594b" stop-opacity="0"/><stop offset=".73" stop-color="#ff6b5d"/><stop offset="1" stop-color="#ffbaa5"/></linearGradient>
    <radialGradient id="ball" cx="35%" cy="21%" r="78%"><stop stop-color="#ffafa3"/><stop offset=".21" stop-color="#ff564b"/><stop offset=".59" stop-color="#ed183a"/><stop offset=".81" stop-color="#af0431"/><stop offset=".96" stop-color="#62032e"/><stop offset="1" stop-color="#b84868"/></radialGradient>
    <clipPath id="disk"><circle r="63"/></clipPath>
    ${glow('white','#fff')}${glow('glow','#b5d7ff')}${glow('red','#ff3957')}
  </defs>
  <path d="M0 0H620V260H0z" fill="url(#sky)"/>
  <path d="M585 -25L480 183L390 210L543 -15Z M125 260L437 -5H390L48 260Z" fill="#9080ff" opacity=".17"/>
  ${repeat(150,()=>`<circle cx="${Math.floor(random()*620)}" cy="${Math.floor(random()*210)}" r="${random()>.88?1.3:.6}" fill="#eae6ff" opacity="${random().toFixed(1)}"/>`)}
  ${tower(300,120,.54,-12)}${tower(562,64,.9,16)}
  <path d="M0 126Q340 284 625 121V270H0Z" fill="#1c1858"/>
  ${repeat(4,i=>`<path d="M0 ${128+i*18}Q340 ${286+i*18} 625 ${123+i*18}" fill="none" stroke="${['#cbc7ff','#6560ec','#9283ff','#6f62bb'][i]}" stroke-width="${i===0?4:2}"/>`)}
  ${repeat(1500,()=>{const x=Math.floor(random()*610);const y=Math.floor(213-0.00089*(x-312)**2+random()*86);return `<path d="M${x} ${y}h${random()>.9?3:1}" stroke="${['#ffffff','#ffb489','#898cff','#b7b8ff','#746ad2'][Math.floor(random()*5)]}" opacity="${random()>.66?.8:.45}" stroke-width="1.6"/>`;})}
  <path d="M0 234Q380 336 620 221V260H0Z" fill="#111044"/>
  <path d="M62 276Q260 193 428 50L450 148Q250 197 62 276" fill="url(#trail)" opacity=".8"/>
  ${repeat(35,i=>{const x=44+Math.floor(random()*230),y=196+Math.floor(random()*112);return `<path d="M${x} ${y}Q290 184 452 ${40+Math.floor(random()*125)}" fill="none" stroke="${i%4?'url(#trail)':'#ffebda'}" opacity="${i%4?.8:.38}" stroke-width="${i%3?.9:2.5}"/>`;})}
  <g transform="translate(427 104)">
  <circle r="114" fill="url(#red)" opacity=".58"/>
  <circle r="63" fill="url(#ball)"/>
  <g clip-path="url(#disk)">
  ${repeat(530,()=>`<circle cx="${Math.floor(random()*128)-64}" cy="${Math.floor(random()*128)-64}" r=".6" fill="${random()>.5?'#fff':'#600026'}" opacity=".28"/>`)}
  <g transform="rotate(-48)"><path d="M-78 0 Q-20 46 78 -3" fill="none" stroke="#7a001c" stroke-width="21" opacity=".52"/>${seam}</g>
  <ellipse cx="-24" cy="-43" rx="35" ry="11" transform="rotate(-25)" fill="url(#white)" opacity=".48"/>
  </g>
  <circle r="62.5" fill="none" stroke="#ffd1cb" stroke-width="1" opacity=".5"/>
  </g></svg>`;
}
