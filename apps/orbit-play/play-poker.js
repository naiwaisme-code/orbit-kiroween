// ORBIT Play · Memory Poker. The bot and the live game share the deal, scoring and refill rules.
const L = LUMEN, OWN = 'poker';
const HANDS = [
  ['One Memory, Alone',5,1,'⬜'], ['Same Year Twice',10,2,'🟦'], ['Two Good Years',20,2,'🟦'],
  ['Time Loop',30,3,'🟪'], ['Feelings Flush',35,4,'🟪'], ['The Long Way Round',40,4,'🟨'],
  ['Full Shelf',45,4,'🟨'], ['Four of a Year',60,7,'🟧'], ['The Full Pocket',100,8,'🌈']
];
const RULES = [
  'Nothing else matches.', 'Two from one year.', 'Two from one year and two from another.',
  'Three from one year.', 'Five memories with five different moods.', 'Five consecutive years.',
  'Three from one year and two from another.', 'Four from one year.', 'All five Hi3D props.'
];
const JOKERS = {
  key: ['The Key','🔑','×1.0 mult. Unlocks nothing.','Unlocked nothing. As promised.'],
  mug: ['The Enamel Mug','☕','+4 mult for 2023 or earlier.','Vintage. Plus four.'],
  mitten: ['The Lone Mitten','🧤','×2 mult for exactly one card.','I understand you. Times two.'],
  boat: ['The Paper Boat','⛵','+40 chips on the last hand.','I save myself for the end.'],
  seedling: ['The Seedling','🌱','+1 mult for every hand played this run.','Grew a little. Plus ']
};
const BLINDS = ['Small Blind','Big Blind','Boss: The Lint King'];
const TARGETS = [120,480,3800];
const STICKERS = {
  shark:['poker-shark','Card Shark','🃏','#8F76E6'], loop:['poker-loop','Time Loop','⏳','#AC87CF'],
  pocket:['poker-pocket','The Full Pocket','👖','#699DD8'], king:['poker-king','Lint King Dethroned','👑','#EDB74E']
};
let G=null, LAST=null, nextSeed=null;
function catalog() {
  const cards = L.items().filter(it=>it.data?.id).map(it=>{
    const d=it.data, year=String(d.date || '').match(/\b([12]\d{3})\b/);
    return { id:d.id, title:d.title || d.id, year:year ? Number(year[1]) : null, mood:d.mood || '', form:it.form,
      suit:it.sec?.id || it.sec?.name || '', color:HUES[it.sec?.hue] || '#9b72ff' };
  });
  const newest=cards.reduce((n,c)=>Math.max(n,c.year || 0),0);
  return { cards:new Map(cards.map(c=>[c.id,{...c,chips:c.year===null ? 4 : newest-c.year+1}])), newest };
}
function handRank(cards) {
  const years=new Map(), moods=new Set();
  for (const c of cards) {
    if (c.year!==null) years.set(c.year,(years.get(c.year)||0)+1);
    if (c.mood) moods.add(c.mood);
  }
  const freq=[...years.values()].sort((a,b)=>b-a);
  if (cards.length===5 && Object.keys(JOKERS).every(k=>cards.some(c=>c.id==='prop-'+k))) return 8;
  if (freq[0]>=4) return 7;
  if (freq[0]===3 && freq[1]===2) return 6;
  if (years.size===5 && Math.max(...years.keys())-Math.min(...years.keys())===4) return 5;
  if (moods.size===5) return 4;
  if (freq[0]===3) return 3;
  if (freq[1]===2) return 2;
  if (freq[0]===2) return 1;
  return 0;
}
function evaluate(m, ids, options={}) {
  const cards=[...new Set(ids)].map(id=>m.cards.get(id)).filter(Boolean).slice(0,5);
  if (!cards.length) return null;
  const rank=handRank(cards), [name,baseChips,baseMult,icon]=HANDS[rank];
  const blind=options.blind ?? m.blind, hands=options.hands ?? m.hands, played=options.played ?? m.played;
  const handChips=baseChips + cards.reduce((n,c)=>n+(blind===2 && c.year===m.newest ? 0 : c.chips),0);
  let chips=handChips, mult=baseMult, factor=1;
  const effects=[];
  for (const k of (options.jokers || m.jokers)) {
    let line=JOKERS[k]?.[3];
    if (k==='mug' && cards.some(c=>c.year!==null && c.year<=2023)) mult+=4;
    else if (k==='mitten' && cards.length===1) factor*=2;
    else if (k==='boat' && hands===1) chips+=40;
    else if (k==='seedling') { mult+=played+1; line+=(played+1)+'.'; }
    else if (k!=='key') continue;
    effects.push({ id:k,line,chips,mult,factor });
  }
  return { rank,name,icon,handChips,baseMult,chips,mult,factor,score:chips*mult*factor,effects };
}
function refill(m) {
  const count=Math.min(8,m.cards.size);
  while (m.hand.length<count) {
    if (!m.deck.length) { if (!m.used.length) break; m.deck=L.shuffle(m.used,m.rng); m.used=[]; }
    m.hand.push(m.deck.pop());
  }
}
function startBlind(m) {
  m.hands=4; m.discards=3; m.blindScore=0; m.hand=[]; m.used=[];
  m.deck=L.shuffle([...m.cards.keys()].sort(),m.rng); refill(m);
}
function makeRun(data,seed,targets=TARGETS) {
  const m={ ...data, seed:seed>>>0, targets:[...targets], rng:L.rng((seed^0x7f4a7c15)>>>0), offerRng:L.rng((seed^0x42ae59b3)>>>0),
    blind:0, beaten:0, total:0, played:0, jokers:['key'], best:-1, grid:[] };
  startBlind(m); return m;
}
function removeCards(m,ids) {
  m.hand=m.hand.filter(id=>!ids.includes(id)); m.used.push(...ids); refill(m);
}
function applyHand(m,ids,e) {
  m.hands--; m.played++; m.blindScore+=e.score; m.total+=e.score;
  m.best=Math.max(m.best,e.rank); m.grid.push(e.icon); removeCards(m,ids);
  if (m.blindScore>=m.targets[m.blind]) { m.beaten++; return m.blind===2 ? 'win' : 'choice'; }
  return m.hands ? 'deal' : 'lose';
}
function discardCards(m,ids) {
  if (!ids.length || !m.discards) return false;
  m.discards--; removeCards(m,ids); return true;
}
function offer(m) { return L.shuffle(Object.keys(JOKERS).filter(k=>!m.jokers.includes(k)),m.offerRng).slice(0,2); }
function chooseJoker(m,k) { if (!m.jokers.includes(k)) m.jokers.push(k); m.blind++; startBlind(m); }
function blindLine(m) {
  return ['A gentle start. The shelf is watching.','The shelf has raised the stakes. It has no money.',
    'Memories from '+m.newest+' are covered in dust. They score no chips.'][m.blind];
}
function ending(m,won) {
  if (won) return ['I beat the Lint King with my memories. Literally.',m.jokers.length===1
    ? 'I won with a key that unlocks nothing. It still takes credit.' : 'The Key unlocked nothing. As promised.'];
  return [
    ['Lost the Small Blind. To a shelf.','The shelf did not even shuffle.'],
    ['The Big Blind took my memories. It gave them back. It was polite.',''],
    ['The Lint King won. He had a sock up his sleeve.','']
  ][m.blind];
}
// Choose among the deals a player can actually see. The bot never reads the stock or future offers.
function bestVisible(m) {
  let pick=null, ids=[];
  function visit(start) {
    if (ids.length) {
      const e=evaluate(m,ids);
      if (!pick || e.score>pick.e.score || e.score===pick.e.score && ids.length<pick.ids.length) pick={ids:[...ids],e};
    }
    if (ids.length===5) return;
    for (let i=start;i<m.hand.length;i++) { ids.push(m.hand[i]); visit(i+1); ids.pop(); }
  }
  visit(0); return pick;
}
function visibleMove(m) {
  const best=bestVisible(m);
  if (m.discards && best.e.score*m.hands < m.targets[m.blind]-m.blindScore && best.e.rank<5) {
    const counts=new Map();
    for (const id of m.hand) {
      const year=m.cards.get(id).year;
      if(year!==null) counts.set(year,(counts.get(year)||0)+1);
    }
    const keepYear=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0])[0]?.[0];
    const toss=m.hand.filter(id=>m.cards.get(id).year!==keepYear).slice(0,5);
    if (toss.length) return {type:'discard',ids:toss};
  }
  return {type:'play',ids:best.ids,e:best.e};
}
const preferredJoker = choices => ['seedling','mug','boat','mitten'].find(k=>choices.includes(k));
function simulate(data,seed,targets) {
  const m=makeRun(data,seed,targets);
  let status='deal';
  while (m.hand.length && status==='deal') {
    const move=visibleMove(m);
    if (move.type==='discard') { discardCards(m,move.ids); continue; }
    status=applyHand(m,move.ids,move.e);
    if (status==='choice') { chooseJoker(m,preferredJoker(offer(m))); status='deal'; }
  }
  return {beaten:m.beaten,score:m.total,hands:m.played};
}
function bot(runs=50,seed=1,targets=TARGETS) {
  const data=catalog(), wins=[0,0,0];
  for(let i=0;i<runs;i++) { const result=simulate(data,(seed+i)>>>0,targets); for(let j=0;j<result.beaten;j++) wins[j]++; }
  return {runs,seed,targets:[...targets],wins};
}

// ── presentation
L.style(`
.pk-tray{position:absolute;bottom:max(8px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);width:min(96vw,850px);box-sizing:border-box;padding:9px 12px;border-radius:18px;color:var(--ink);background:rgba(255,255,255,.94);box-shadow:var(--shadow);z-index:2}
.pk-row{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));gap:5px}
.pk-card{position:relative;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;text-align:left;min-width:0;min-height:76px;padding:7px 5px 5px;border:1px solid #d8d2e1;border-top:6px solid var(--suit);border-radius:9px;color:#30253f;background:#fff;cursor:pointer;transition:transform .15s,background .15s;font:inherit}
.pk-card b{font:800 clamp(12px,1.7vw,21px)/1.1 var(--font-display),sans-serif;max-width:100%;overflow:hidden}
.pk-card small,.pk-card em{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;line-height:1.1;font-size:clamp(9px,1.15vw,12px)}
.pk-card em{margin-top:auto;font-style:normal;color:#665472}
.pk-card[aria-pressed=true]{transform:translateY(-5px);background:#eee8ff;box-shadow:0 0 0 2px #7150ac}
.pk-card.dusty{background:repeating-linear-gradient(130deg,#e5e2e7 0 4px,#d8d5dd 4px 5px);border-color:#898490}
.pk-bar{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:9px}.pk-caption{font-weight:750;text-align:left;line-height:1.15}.pk-caption small{display:block;font-weight:500;font-size:12px;color:#544960}
.pk-actions{display:flex;gap:4px}.pk-actions button{min-height:44px;min-width:44px;padding:4px 11px}.pk-actions button:disabled{opacity:.42}
.pk-show{position:absolute;left:50%;top:22%;transform:translateX(-50%);width:min(88vw,620px);box-sizing:border-box;padding:10px 14px;text-align:center;pointer-events:none!important;color:#29223b;background:rgba(255,255,255,.94);border-radius:16px;box-shadow:var(--shadow);z-index:1}.pk-show b{display:block;font:900 clamp(26px,5.8vw,63px)/1 var(--font-display),sans-serif}.pk-show span{display:block;font-weight:650;margin-top:6px}
.pk-show[hidden],.pk-tray[hidden]{display:none!important}.pk-list{display:grid;gap:5px}.pk-list div{display:flex;justify-content:space-between;gap:12px}.pk-list b{white-space:nowrap}
.pk-show[data-intro=true]::before{content:'🃏';display:block;font-size:clamp(26px,4.5vw,48px);margin-bottom:5px}
.pk-list small{display:block;font-size:12px;font-weight:400;color:#594d64}
.pk-card[data-timeless=true] b{font-size:clamp(9px,2.45vw,18px)}
@media(min-width:561px){.lumen-game-poker .lumen-choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
.lumen-game-poker .lumen-say{z-index:3}
@media(max-width:620px){.pk-tray{width:calc(100% - 8px);padding:7px 3px;border-radius:12px}.pk-row{gap:2px}.pk-card{padding:4px 2px;min-height:71px}.pk-caption{font-size:12px}.pk-caption small{font-size:10px}.pk-bar{padding:0 3px;margin-bottom:7px}.pk-actions button{font-size:11px;padding:3px 6px}.pk-show{top:23%}.lumen-game-poker .lumen-hud button{min-height:44px;min-width:44px}.lumen-game-poker .lumen-hud-fields{gap:4px}}
@media(max-width:370px){.pk-row{grid-template-columns:repeat(4,minmax(0,1fr))}.pk-card{min-height:44px}.pk-card em{display:none}}
@media(max-height:490px){.pk-card{min-height:45px}.pk-card em{display:none}.pk-tray{bottom:2px;padding:4px}.pk-show{top:18%}}
@media(prefers-reduced-motion:reduce){.pk-card{transition:none}}
`);
const el=L.el;
function button(label,cls,on) { return el('button',{type:'button',class:cls,text:label,on:{click:on}}); }
function show(title,sub='') {
  G.head.textContent=title; G.sub.textContent=sub; G.sub.hidden=!sub; G.show.hidden=!title;
  G.show.dataset.intro=String(G.intro>0);
}
function controls() {
  const m=G.m;
  G.tray.hidden=G.phase==='score' || G.phase==='end';
  G.caption.firstChild.textContent=BLINDS[m.blind]+' · '+m.blindScore+' / '+m.targets[m.blind];
  G.caption.lastChild.textContent=blindLine(m);
  G.play.disabled=G.phase!=='deal' || !G.selected.length;
  G.discard.disabled=G.play.disabled || !m.discards;
  G.discard.textContent='Discard ('+m.discards+')';
  G.api.hud({score:m.total,hands:m.hands});
  for (const n of G.row.children) n.setAttribute('aria-pressed',String(G.selected.includes(n.dataset.id)));
}
function renderHand() {
  const m=G.m; G.row.replaceChildren();
  for (const id of m.hand) {
    const c=m.cards.get(id), year=c.year===null?'timeless':String(c.year), dusty=m.blind===2 && c.year===m.newest;
    const n=el('button',{class:'pk-card'+(dusty?' dusty':''),type:'button','data-id':id,'data-timeless':String(c.year===null),
      'aria-label':[c.title,year,c.suit,c.mood].filter(Boolean).join(' · '),style:{'--suit':c.color},on:{click:()=>toggle(id)}},
      el('b',{text:year}),el('small',{text:c.title}),c.mood?el('em',{text:c.mood}):null);
    G.row.append(n);
  }
  controls();
}
function ranks() {
  if (!G || G.book) return;
  const owner=G, body=el('div',{class:'pk-list'});
  for (let i=0;i<HANDS.length;i++) {
    const secret=i===8 && !L.stickers.has(STICKERS.pocket[0]), [name,chips,mult]=HANDS[i];
    const label=el('span',{text:secret?'???':name});
    if(!secret) label.append(el('small',{text:RULES[i]}));
    body.append(el('div',{},label,el('b',{text:secret?'· ??? × ???':chips+' × '+mult})));
  }
  G.book=L.panel({title:'Hands',body,onClose:()=>{owner.book=null;}});
}
function toggle(id) {
  if (!G || G.phase!=='deal' || !G.m.hand.includes(id)) return false;
  const i=G.selected.indexOf(id);
  if (i>=0) G.selected.splice(i,1);
  else { if (G.selected.length>=5) return false; G.selected.push(id); }
  L.sfx('tick'); controls(); return true;
}
function award(key) {
  const [id,name,emoji,color]=STICKERS[key];
  if (!L.stickers.has(id) && L.stickers.award(id,{name,emoji,color,from:'Memory Poker'})) G.stickers.push(id);
}
function stageSlot(index,count,joker) {
  const phone=R.cssW<R.cssH, spacing=phone ? .88 : 1.32;
  return [(index-(count-1)/2)*spacing, L.floorY()+(joker?1.52:.29), joker?1.1:2.0];
}
function aimCameraForRound(snap) {
  if (!G) return;
  let pitch=0;
  if (G.phase==='score' || G.phase==='end' && G.lastShow) {
    pitch=.18;
    const focal=R.cssH/(2*Math.tan(CAM.fov/2));
    const width=R.cssW<R.cssH?5.45:8.1;
    const dist=2.2+Math.max(focal*width/(R.cssW*.82),focal*3.7/(R.cssH*.68));
    L.cam.set(0,L.floorY()+1.62,dist,0,pitch);
  } else {
    const f=SC.fit || shelfFit();
    L.cam.set(f.cx,f.cy,f.dist*1.12,0,0);
  }
  CAM.g.shiftX=0; CAM.g.shiftY=G.phase==='score' ? .01 : -.055;
  if (snap) { L.cam.snap(); SC.pitch=pitch; SC.yaw=0; CAM.shiftX=CAM.g.shiftX; CAM.shiftY=CAM.g.shiftY; }
}
function animateHand() {
  if (!G || G.phase!=='deal' || !G.selected.length) return false;
  const ids=[...G.selected], e=evaluate(G.m,ids);
  G.act={ids,e,age:0,event:-1,finish:1.6+e.effects.length*1.05+.78};
  G.phase='score'; G.lastShow=true; G.intro=0; G.selected=[];
  show(e.name,e.icon); controls(); aimCameraForRound(L.reduced()); L.sfx('place'); return true;
}
function doDiscard() {
  if (!G || G.phase!=='deal' || !discardCards(G.m,G.selected)) return false;
  G.selected=[]; L.sfx('tick'); renderHand(); return true;
}
function offerJokers() {
  const owner=G, m=G.m;
  owner.phase='choice'; owner.offers=offer(m); show(''); controls(); aimCameraForRound(false);
  const promise=L.choose({title:'Wake a joker',options:owner.offers.map(k=>({id:k,title:JOKERS[k][0],icon:JOKERS[k][1],text:JOKERS[k][2]}))});
  owner.picker=[...document.querySelectorAll('.lumen-modal')].reverse().find(n=>n.querySelector('.lumen-choices'));
  promise.then(choice=>{
    if(G!==owner || G.phase!=='choice' || !choice || !owner.offers.includes(choice.id)) return;
    chooseJoker(m,choice.id); owner.offers=[]; owner.picker=null; owner.phase='deal'; owner.lastShow=false;
    renderHand(); aimCameraForRound(true);
  });
}
function finish(won) {
  if (!G || G.phase==='end') return;
  const m=G.m, [title,verdict]=ending(m,won); if (won) award('king');
  G.phase='end'; G.tray.hidden=true; show('');
  const stats=[['best hand',m.best<0?'—':HANDS[m.best][0]],['total score',m.total],['blinds beaten',m.beaten]];
  LAST={won,score:m.total,blind:m.blind,beaten:m.beaten,title,verdict,stats,grid:m.grid.join('')};
  G.api.end({score:m.total,unit:'pts',won,title,verdict,stats,stickers:[...G.stickers],grid:LAST.grid,post:title+'\n'+LAST.grid});
}
function advance(dt) {
  if (!G || G.phase==='end' || G.api.paused() || G.book) return;
  if (G.intro>0) { G.intro=Math.max(0,G.intro-dt); if(!G.intro) show(''); }
  if (G.phase!=='score') return;
  const a=G.act,e=a.e; a.age+=dt;
  const index=Math.min(e.effects.length,Math.floor((a.age-1.6)/1.05));
  if (index>=0 && index<e.effects.length && index!==a.event) {
    a.event=index; const fx=e.effects[index], id='prop-'+fx.id;
    if(a.bubble) a.bubble.until=0;
    a.bubble=G.api.say(()=>G?.act===a ? L.itemById(id)?.ctr : null, fx.line,{who:JOKERS[fx.id][0],tone:'sass',ms:1050});
    L.sfx('coin');
  }
  if (a.age>.58) {
    const fx=index<0?null:e.effects[Math.min(index,e.effects.length-1)];
    const count=Math.min(1,(a.age-.58)/.55);
    const chips=fx?.chips ?? e.handChips, mult=fx?.mult ?? e.baseMult, factor=fx?.factor ?? 1;
    const scoreText=Math.round(chips*count)+' chips × '+mult+(factor>1?' × '+factor:'');
    show(e.name,scoreText+(a.age>=a.finish-.72?' = '+e.score:''));
  }
  if (a.age<a.finish) return;
  const status=applyHand(G.m,a.ids,e);
  if (e.rank===3) award('loop'); if (e.rank===8) award('pocket');
  G.act=null; G.selected=[];
  if (status==='win' || status==='lose') { finish(status==='win'); return; }
  if (status==='choice') { award('shark'); offerJokers(); return; }
  G.phase='deal'; G.lastShow=false; show(''); renderHand(); aimCameraForRound(false);
}
function stageOffset(it) {
  if(!G) return;
  const id=it.data.id;
  if(G.phase!=='score') return G.selected.includes(id)?[0,.13,.23,0,0]:undefined;
  const a=G.act;
  const i=a.ids.indexOf(id), k=G.m.jokers.indexOf(id.replace(/^prop-/,''));
  if(i<0 && k<0) return;
  const point=i>=0?stageSlot(i,a.ids.length,false):stageSlot(k,G.m.jokers.length,true);
  const enter=Math.min(1,a.age/.58), leave=Math.min(1,Math.max(0,(a.finish-a.age)/.58));
  const t=L.reduced()?Number(enter>.1 && leave>.1):L.ease.inOut(Math.min(enter,leave));
  const c=it.cell;
  return [(point[0]-c.cx)*t,(point[1]-c.yf)*t+.24*Math.sin(t*Math.PI),(point[2]-.4)*t,0,0];
}
L.on('place',stageOffset,OWN);
L.on('cell',(c,goal)=>{
  if(!G || !c.it) return goal;
  const id=c.it.data.id;
  if(G.phase==='score')return G.act.ids.includes(id)?1:.45;
  if(G.m.blind===2 && G.m.cards.get(id)?.year===G.m.newest) return G.m.hand.includes(id) ? .63 : .29;
  return G.selected.includes(id)?1.22:G.m.hand.includes(id)?1:.42;
},OWN);
L.on('emit',()=>{
  if(!G || G.m.blind!==2 || G.phase==='score') return;
  EP=null;
  for(const id of G.m.hand){
    if(G.m.cards.get(id)?.year!==G.m.newest)continue;
    const it=L.itemById(id);if(!it?.ctr || !L.onScreen(...it.ctr))continue;
    for(let k=0;k<5;k++){
      const x=it.ctr[0]+(k-2)*.095, y=it.ctr[1]-.1+(k%2)*.08;
      L.g.sph(x,y,it.ctr[2]+.32,.055,.037,.035,L.g.C('#9D99A4',.2),L.g.NONE,L.g.MATTE);
    }
  }
},OWN);
L.on('shelf',dt=>{
  if(!G) return;
  const size=R.cssW+','+R.cssH, resized=size!==G.view;
  G.view=size; aimCameraForRound(resized);
  if(!G.manual) advance(dt*G.speed);
  // Keep the current speaker on the scoring clock, including when the player pauses.
  const a=G.act;
  if(a?.bubble && a.age<1.6+(a.event+1)*1.05) a.bubble.until=L.now()+.35;
},OWN);
L.on('pointer',(type,x,y,e)=>{
  if(!G || e?.isPrimary===false || G.phase!=='deal')return;
  if(type==='down')G.down=[x,y];
  else if(type==='up'){const down=G.down;G.down=null;if(!down || Math.hypot(down[0]-x,down[1]-y)>12)return;
    const hit=shelfPick(x,y,STATE);if(hit?.kind==='item')toggle(L.item(hit.gi)?.data.id);}
  else if(type==='cancel')G.down=null;
},OWN);
L.on('key',(type,key,e)=>{if(!G || type!=='down' || e?.repeat)return;
  if(/^[1-8]$/.test(key))toggle(G.m.hand[Number(key)-1]);
  else if(key==='Enter')animateHand();else if(key.toLowerCase()==='d')doDiscard();
},OWN);
L.arcade.register({id:OWN,name:'Memory Poker',icon:'🃏',color:'#9B76DE',unit:'pts',better:'high',daily:true,
  line:'Your memories are cards now. Older ones are worth more.',
  start(api){
    const seed=(api.daily?.seed ?? nextSeed ?? Date.now())>>>0; nextSeed=null; LAST=null;
    const m=makeRun(catalog(),seed);
    const row=el('div',{class:'pk-row'}), caption=el('div',{class:'pk-caption'},el('b'),el('small'));
    const play=button('Play hand','btn btn-main',animateHand), discard=button('Discard','btn',doDiscard);
    const tray=el('div',{class:'pk-tray'},el('div',{class:'pk-bar'},caption,el('div',{class:'pk-actions'},button('Hands','btn',ranks),discard,play)),row);
    const head=el('b'),sub=el('span'),banner=el('div',{class:'pk-show',role:'status'},head,sub);
    G={api,m,phase:'deal',selected:[],stickers:[],offers:[],row,caption,play,discard,tray,head,sub,show:banner,intro:3,act:null,speed:1,manual:false,view:'',lastShow:false};
    L.layer().append(tray,banner);L.companions(false);aimCameraForRound(true);renderHand();
    show('Pick up to 5 memories. Play a hand.','Same year, same mood, same shelf. Older memories are worth more.');
    if(!m.hand.length)finish(false);
  },
  stop(){
    const old=G;if(!old)return; G=null;
    old.book?.close();old.picker?.querySelector('.lumen-x')?.click();old.tray.remove();old.show.remove();
  }
});
function state(){
  if(!G)return null;
  const m=G.m;
  return {phase:G.phase,blind:m.blind,seed:m.seed,newest:m.newest,hand:[...m.hand],selected:[...G.selected],jokers:[...m.jokers],offers:[...G.offers],
    deck:[...m.deck],score:m.total,roundScore:m.blindScore,hands:m.hands,discards:m.discards,beaten:m.beaten,played:m.played,grid:m.grid.join(''),targets:[...m.targets],
    act:G.act && {ids:[...G.act.ids],age:G.act.age,finish:G.act.finish,rank:G.act.e.rank,joker:G.act.event>=0?G.act.e.effects[G.act.event]?.id:null},intro:G.intro};
}
L.qa.poker={
  state,last:()=>LAST,seed(n){nextSeed=n>>>0;},
  cards:()=>[...(G?.m || catalog()).cards.values()],
  eval:(ids,options)=>G?evaluate(G.m,ids,options):null,bot,
  move:()=>G?.phase==='deal' ? visibleMove(G.m) : null,
  bestOffer:()=>G?.phase==='choice' ? preferredJoker(G.offers) : null,
  deal(ids){if(!G || G.phase!=='deal')return;const m=G.m;m.hand=[...new Set(ids)].filter(id=>m.cards.has(id)).slice(0,8);
    m.used=[];m.deck=L.shuffle([...m.cards.keys()].filter(id=>!m.hand.includes(id)),m.rng);refill(m);G.selected=[];renderHand();},
  select(ids){if(!G || G.phase!=='deal')return;G.selected=[...new Set(ids)].filter(id=>G.m.hand.includes(id)).slice(0,5);controls();},
  play:animateHand,discard:doDiscard,
  manual(on){if(G)G.manual=!!on;},speed(n){if(G)G.speed=Math.max(.1,Math.min(40,Number(n)||1));},
  advance(sec){if(!G)return;let left=Math.min(30,Math.max(0,sec));while(left>.0001 && G){const dt=Math.min(left,.05);advance(dt);left-=dt;}},
  scenario(blind,hands,score,jokers){if(!G || G.phase!=='deal')return;G.m.blind=Math.max(0,Math.min(2,blind));G.m.beaten=G.m.blind;
    if(jokers)G.m.jokers=[...new Set(jokers)].filter(k=>k in JOKERS);G.m.hands=hands;G.m.total+=score-G.m.blindScore;G.m.blindScore=score;renderHand();},
  offer:(seed)=>{if(!G)return [];const m={...G.m,offerRng:L.rng((seed^0x42ae59b3)>>>0)};return offer(m);},
  win(){if(G){G.m.beaten=3;finish(true);}},lose(){if(G)finish(false);}
};
