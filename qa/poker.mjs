// The game clock can pause for screenshots on software WebGL. Pointer input, card DOM,
// ornament transforms, joker offers and recap cards all use the normal arcade path.
export default async function poker(p) {
  const read = (fn, ...args) => p.eval('(' + fn + ')(window.__lumen,...' + JSON.stringify(args) + ')');
  async function wait(fn, label, ...args) {
    const limit = Date.now() + 18000;
    do {
      const value = await read(fn, ...args);
      if (value) return value;
      await p.sleep(80);
    } while (Date.now() < limit);
    throw Error('Timed out waiting for ' + label);
  }
  function check(ok, message, detail) {
    if (!p.assert(ok, message, detail === undefined ? '' : JSON.stringify(detail))) throw Error(message);
  }
  async function tap(selector) {
    const point = await wait((L, selector) => {
      const element = document.querySelector(selector);
      if (!element || element.disabled || element.closest('[hidden]')) return;
      if (element.closest('.lumen-panel')) element.scrollIntoView({block:'nearest',behavior:'instant'});
      const r = element.getBoundingClientRect(), x = r.x + r.width/2, y = r.y + r.height/2;
      if (element.contains(document.elementFromPoint(x,y))) return {x,y};
    }, selector, selector);
    await p.tap(point.x, point.y);
  }
  const state = () => read(L => L.qa.poker.state());
  const step = seconds => read((L, t) => L.qa.poker.advance(t), seconds);
  const prepare = ids => read((L, ids) => { L.qa.poker.deal(ids); L.qa.poker.select(ids); }, ids);
  const scenario = (b, hands, score, jokers) => read((L, b, h, s, j) => L.qa.poker.scenario(b,h,s,j),b,hands,score,jokers);
  const home = () => wait(L => !L.active && !L.qa.poker.state() && !document.querySelector('.pk-tray,.pk-show') && L.qa.core.companionsOn(), 'restored room');
  async function launch(daily=false) {
    await tap('#btnArcade');
    await tap('.lumen-game-tile[data-game="poker"] ' + (daily ? '.lumen-daily-btn' : '.btn-main'));
    await wait(L => L.active==='poker' && L.qa.poker.state()?.hand.length===8,'eight dealt cards');
    await wait(() => !document.querySelector('.lumen-modal'),'closed arcade menu');
  }
  async function quit() { await read(L => L.arcade.quit()); await home(); }
  async function receipt() {
    return wait(L => {
      const d=document.querySelector('#recapDialog[open]'), img=d?.querySelector('img'), post=d?.querySelector('.lumen-post-preview');
      return img?.complete && img.naturalWidth>0 && post?.textContent && {text:post.textContent, result:L.qa.poker.last(), card:L.qa.core.lastCard()};
    },'result card image and share grid');
  }
  async function closeCard() { await read(() => document.querySelector('#recapDialog[open]')?.close()); await home(); }
  const loop=['college','mem-dorm','mem-rooftop'];
  const pocket=['prop-key','prop-mug','prop-mitten','prop-boat','prop-seedling'];
  const hands=[
    ['One Memory, Alone',['prop-boat'],5,1],
    ['Same Year Twice',['prop-mug','mem-bike'],10,2],
    ['Two Good Years',['prop-mug','mem-bike','prop-seedling','mem-courtyard'],20,2],
    ['Time Loop',loop,30,3],
    ['Feelings Flush',['mem-rooftop','mem-dorm','mem-bike','mem-courtyard','mem-letter'],35,4],
    ['The Long Way Round',['prop-key','prop-mitten','college','prop-mug','prop-seedling'],40,4],
    ['Full Shelf',[...loop,'prop-mug','mem-bike'],45,4],
    ['Four of a Year',['moon-echo','pocket-atlas','slow-market','nova-gold'],60,7],
    ['The Full Pocket',pocket,100,8]
  ];
  await p.goto('/',900);
  await wait(L => L?.qa?.poker && L.S()?.cells.length && L.prop('prop-key'),'loaded ornaments and arcade');
  const original=await read(L=>{
    const before={local:{...localStorage},stickers:{...L.stickers.all()},best:L.arcade.best('poker'),w:innerWidth,h:innerHeight,coarse:L.coarse()};
    document.querySelector('#onboardSkip')?.click();
    L.on('gameStart', id=>{if(id==='poker')L.qa.poker.manual(true);},'always');
    return before;
  });
  const phone=original.w<700;
  try {
    await launch(true);
    const daily=await state();
    const intro=await read(()=>{
      const n=document.querySelector('.pk-show');
      return {title:n.querySelector('b').textContent,sub:n.querySelector('span').textContent,
        size:parseFloat(getComputedStyle(n.querySelector('b')).fontSize),icon:getComputedStyle(n,'::before').content};
    });
    check(intro.title==='Pick up to 5 memories. Play a hand.' && intro.sub==='Same year, same mood, same shelf. Older memories are worth more.' && intro.size>=22 && intro.icon.includes('🃏'),'authored large instruction, icon and subtitle',intro);
    await p.shot('instruction');
    await step(2.9); check((await state()).intro>0,'instruction remains through 2.9 seconds');
    await step(.2); check(await read(()=>document.querySelector('.pk-show').hidden),'instruction clears at three seconds');
    check(daily.hand.length===8 && new Set([...daily.hand,...daily.deck]).size===36 && daily.hands===4 && daily.discards===3 && daily.jokers.join()==='key','a fresh blind has the entire deck, eight cards, four hands and three discards');
    const cards=await read(L=>L.qa.poker.cards());
    const all=Object.fromEntries(cards.map(c=>[c.id,c]));
    check(cards.every(c=>c.title && c.suit && c.form && c.chips===(c.year===null?4:daily.newest-c.year+1)) && all['mem-bike'].mood==='Free','real shelf cards retain title, suit, form, mood and age');
    const row=await read(()=>[...document.querySelectorAll('.pk-card')].map(n=>({id:n.dataset.id,year:n.querySelector('b').textContent,
      title:n.querySelector('small').textContent,color:getComputedStyle(n).borderTopColor,r:n.getBoundingClientRect().toJSON()})));
    check(row.length===8 && row.every((c,i)=>c.id===daily.hand[i] && c.title===all[c.id].title && c.year===String(all[c.id].year??'timeless')),'card row uses the real year and title of all eight ornaments');
    if(phone)check(row.every(c=>c.r.height>=44 && c.r.width>=44 && c.r.x>=0 && c.r.right<=original.w) && row.every(c=>c.r.top===row[0].r.top),'all eight 44-pixel phone targets fit in one row',row.map(c=>Math.round(c.r.width)));
    await wait(L=>{const s=L.qa.poker.state(), bright=id=>L.itemById(id).cell.bright; return s.hand.every(id=>bright(id)>.9) && bright(s.deck[0])<.64;},'dealt cubbies bright and stock cubbies dim');
    await p.shot(phone?'phone-card-row':'dealt-shelf');
    await tap('.pk-actions button:first-child');
    const ranks=await wait(()=>{const r=[...document.querySelectorAll('.pk-list div')];return r.length===9 && r.map(n=>[...n.children].map(c=>c.textContent));},'nine hand rows');
    check(ranks[0].join(' ')==='One Memory, AloneNothing else matches. 5 × 1' && ranks[8].join(' ')==='??? · ??? × ???','Hands explains the ranks and keeps the secret concealed');
    await tap('.lumen-modal.on .lumen-x');
    await wait(()=>!document.querySelector('.lumen-modal'),'dismissed hand list');
    let selectId;
    if(phone) {
      selectId=daily.hand[0]; await tap('.pk-card:first-child');
    } else {
      const hit=await wait(L=>{
        for(const id of L.qa.poker.state().hand) {
          const it=L.itemById(id), pt=L.toScreen(...L.cellMid(it.cell));
          if(pt.ok && document.elementFromPoint(pt.x,pt.y)?.matches('.lumen-input')) return {id,x:pt.x,y:pt.y};
        }
      },'a visible dealt cubby');
      selectId=hit.id; await p.tap(hit.x,hit.y);
      await wait((L,id)=>L.qa.poker.state().selected.includes(id),'physical cubby selection',selectId);
      await p.tap(hit.x,hit.y);
    }
    if(phone){await wait((L,id)=>L.qa.poker.state().selected.includes(id),'touch card selection',selectId);await tap('.pk-card:first-child');}
    check(!(await state()).selected.length,phone?'two real phone taps select and deselect the card':'two real desktop taps select and deselect the cubby');
    for(let i=1;i<=6;i++)await p.key(String(i));
    check((await state()).selected.length===5,'number keys select at most five cards');
    await p.key('d');
    const shuffled=await state();
    check(shuffled.selected.length===0 && shuffled.discards===2 && shuffled.hands===4 && shuffled.hand.length===8 && shuffled.hand.some(id=>!daily.hand.includes(id)),'D discards the selected cards, spends one discard and replenishes the hand');
    await p.resize(phone?760:940,phone?390:640,original.coarse);
    await wait((L,w)=>innerWidth===w && document.querySelectorAll('.pk-card').length===8,'relayout',phone?760:940);
    check(JSON.stringify((await state()).hand)===JSON.stringify(shuffled.hand),'rotation or resize preserves all eight item IDs');
    await p.resize(original.w,original.h,original.coarse);
    await wait((L,w,h)=>innerWidth===w && innerHeight===h,'original viewport',original.w,original.h);
    for(const [name,ids,chips,mult] of hands) {
      const result=await read((L,ids)=>L.qa.poker.eval(ids,{jokers:[]}),ids);
      const expected=(chips+ids.reduce((sum,id)=>sum+all[id].chips,0))*mult;
      check(result.name===name && result.score===expected,name+' obeys the named rule, card ages and multiplier',{score:result.score,expected});
    }
    const jokerTests=[
      ['neutral Key',['key'],13],['vintage Mug',['mug'],65],['single Mitten',['mitten'],26],['last-hand Boat',['boat'],53],
      ['growing Seedling',['seedling'],65],['all five jokers',['key','mug','mitten','boat','seedling'],954]
    ];
    for(const [name,jokers,expected] of jokerTests){
      const r=await read((L,j)=>L.qa.poker.eval(['prop-boat'],{jokers:j,played:3,hands:1}),jokers);
      check(r.score===expected && r.effects.length===jokers.length,name+' uses its exact scoring rule',r.score);
    }
    const special=await read(L=>{
      const q=L.qa.poker;
      return [q.eval(['product-design'],{jokers:[]}).score,q.eval(['moon-echo'],{blind:2,jokers:[]}).score,
        q.eval(['moon-echo'],{blind:0,jokers:['mug','boat'],hands:4}).score,
        q.eval(['mem-rooftop','mem-dorm'],{jokers:['mitten']}).factor];
    });
    check(special.join()==='9,5,6,1','timeless cards score four chips, boss-year cards zero, inactive jokers give no bonus',special);
    await prepare(loop);
    const anchors=await read((L,ids)=>ids.map(id=>{const it=L.itemById(id);return {id,homeX:it.cell.cx,homeY:it.cell.yf,homeZ:.4};}),loop);
    if(phone)await tap('.pk-actions .btn-main'); else await p.key('Enter');
    await wait(L=>L.qa.poker.state()?.phase==='score','live scoring phase');
    await step(1.19);
    const flight=await wait((L,ids)=>{
      const pts=ids.map(id=>{const it=L.itemById(id),p=L.toScreen(...it.ctr);return {id,x:it.ctr[0],z:it.ctr[2],sx:p.x,sy:p.y,ok:p.ok};});
      const banner=document.querySelector('.pk-show'), text=banner.querySelector('span').textContent;
      return pts.every(o=>Math.abs(o.z-2)<.14 && o.ok && o.sx>0 && o.sx<innerWidth && o.sy>0 && o.sy<innerHeight) &&
        banner.querySelector('b').textContent==='Time Loop' && text.includes('45 chips × 3') && pts;
    },'three physical ornaments on stage under the Time Loop score',loop);
    check(flight[0].x<flight[1].x && flight[1].x<flight[2].x && flight.every((o,i)=>Math.abs(o.z-anchors[i].homeZ)>1),'all three real objects have left their cubbies and form a row on stage',flight);
    await p.shot('hand-on-stage');
    await step(.47);
    const speech=await wait(L=>{
      const n=[...document.querySelectorAll('.lumen-say.tone-sass')].find(n=>n.querySelector('span')?.textContent==='Unlocked nothing. As promised.');
      if(!n || Number(getComputedStyle(n).opacity)<.65 || getComputedStyle(n).visibility!=='visible')return;
      const key=L.itemById('prop-key'),a=L.toScreen(...key.ctr),b=n.getBoundingClientRect();
      return a.ok && a.x>=0 && a.x<=innerWidth && a.y>0 && a.y<innerHeight &&
        Math.abs(key.ctr[2]-1.1)<.15 && b.width && b.top>=0 && b.right<=innerWidth+1 && {who:n.querySelector('strong')?.textContent,anchor:[a.x,a.y],bubble:[b.x,b.y,b.width,b.height]};
    },'visible bubble on the real Key');
    check(speech.who==='The Key','The Key speaks from its real stage model',speech);
    await p.shot('joker-bubble');
    check(await read(()=>[...document.querySelectorAll('.lumen-say.tone-sass.on')].some(n=>getComputedStyle(n).visibility==='visible' && n.textContent.includes('Unlocked nothing. As promised.'))),'the captured frame retains the visible speaker throughout its scoring beat');
    await step(3);
    const offers=(await state()).offers;
    const pickers=await wait(()=>{const d=document.querySelector('.lumen-modal.on');return d?.querySelector('h2')?.textContent==='Wake a joker' && [...d.querySelectorAll('.lumen-choice strong')].map(n=>n.textContent);},'Wake a joker choice');
    check(offers.length===2 && offers[0]!==offers[1] && !offers.includes('key') && pickers.length===2,'the beaten blind offers two different sleeping jokers',pickers);
    await wait((L,homes)=>homes.every(o=>{const t=L.itemById(o.id);return Math.abs(t.ctr[0]-o.homeX)<.1 && Math.abs(t.ctr[2]-o.homeZ)<.16;}),'all played ornaments returned to their own cubbies',anchors);
    check(await read(L=>L.stickers.has('poker-loop') && L.stickers.has('poker-shark')),'a Time Loop and the first beaten blind award their stickers');
    await p.shot('wake-a-joker');
    await tap('.lumen-modal.on .lumen-choice');
    await wait(L=>L.qa.poker.state().blind===1 && !document.querySelector('.lumen-modal'),'next blind after a real choice');
    let s=await state();
    check(s.jokers.includes(offers[0]) && s.hands===4 && s.discards===3 && s.hand.length===8 && s.score===135 && s.grid==='🟪','the chosen joker wakes and Big Blind resets the deal while keeping the run score');
    await prepare(pocket);
    await tap('.pk-actions .btn-main'); await step(12);
    await wait(()=>document.querySelectorAll('.lumen-modal.on .lumen-choice').length===2,'further joker offer');
    await tap('.lumen-modal.on .lumen-choice');
    await wait(L=>L.qa.poker.state().blind===2 && !document.querySelector('.lumen-modal'),'boss blind');
    check(await read(L=>L.stickers.has('poker-pocket')),'the five real props unlock The Full Pocket');
    await tap('.pk-actions button:first-child');
    check(await read(()=>document.querySelector('.pk-list div:last-child span').textContent==='The Full PocketAll five Hi3D props.'),'Hands reveals the discovered secret rank and its rule');
    await tap('.lumen-modal.on .lumen-x');
    await wait(()=>!document.querySelector('.lumen-modal'),'hand list closed');
    await read(L=>L.qa.poker.deal(['moon-echo','mem-exhibit','prop-boat','prop-mug']));
    const dust=await wait(L=>{
      const grey=[...document.querySelectorAll('.pk-card.dusty')], latest=L.qa.poker.state().newest;
      const it=L.itemById('moon-echo');
      return grey.length>=2 && it.cell.bright<.72 && {year:latest,labels:grey.map(n=>n.querySelector('b').textContent),
        caption:document.querySelector('.pk-caption small').textContent,brightness:it.cell.bright};
    },'dust on newest-year cards and real shelf cubbies');
    check(dust.labels.every(x=>Number(x)===dust.year) && dust.caption==='Memories from '+dust.year+' are covered in dust. They score no chips.','the boss dusts only the newest year',dust);
    await p.shot('boss-dust');
    const preWin=await state();
    await scenario(2,1,preWin.targets[2]-1,preWin.jokers);
    await prepare(['prop-boat']);
    await tap('.pk-actions .btn-main'); await step(20);
    let card=await receipt();
    check(card.result.won && card.result.title==='I beat the Lint King with my memories. Literally.' && card.result.verdict==='The Key unlocked nothing. As promised.' && card.result.grid==='🟪🌈⬜' && card.text.includes(card.result.grid),'winning displays the authored card and one emoji per played hand',card.result);
    check(card.card.game==='poker' && card.card.stats.map(x=>x[0]).join('|')==='best hand|total score|blinds beaten' && card.card.stats[0][1]==='The Full Pocket' && card.card.stats[1][1]===card.result.score && card.card.stats[2][1]===3,'the share card keeps best hand, total score and three blinds beaten',card.card.stats);
    check(await read(L=>L.stickers.has('poker-king')),'winning awards Lint King Dethroned');
    await p.shot('win-card');
    await closeCard();

    await launch(true); await step(3.1);
    const repeat=await state();
    check(repeat.seed===daily.seed && repeat.hand.join()===daily.hand.join() && repeat.deck.join()===daily.deck.join(),'two starts on the daily tile reproduce the complete draw order',repeat.seed);
    await prepare(loop); await tap('.pk-actions .btn-main'); await step(10);
    const repeatOffer=(await state()).offers;
    check(repeatOffer.join()===offers.join(),'the daily seed repeats both actual joker offers',repeatOffer);
    await quit();
    check(await read(()=>!document.querySelector('#recapDialog[open]')),'quitting at the joker picker returns directly to the cabinet');
    const lossTitles=['Lost the Small Blind. To a shelf.','The Big Blind took my memories. It gave them back. It was polite.','The Lint King won. He had a sock up his sleeve.'];
    for(let blind=0;blind<3;blind++){
      await launch(); await step(3.1);
      await scenario(blind,1,0,['key']); await prepare(['prop-boat']);
      await tap('.pk-actions .btn-main'); await step(8);
      card=await receipt();
      check(!card.result.won && card.result.title===lossTitles[blind] && (blind!==0 || card.result.verdict==='The shelf did not even shuffle.') && card.result.grid==='⬜' && card.text.includes('⬜') && card.card.stats.length===3,'a last losing hand displays the authored blind '+(blind+1)+' card and grid',card.result.title);
      await closeCard();
    }
    await launch(); await step(3.1);
    await scenario(2,1,(await state()).targets[2]-1,['key']); await prepare(['prop-key']);
    await tap('.pk-actions .btn-main'); await step(8); card=await receipt();
    check(card.result.verdict==='I won with a key that unlocks nothing. It still takes credit.','a lone Key win uses its own verdict');
    await closeCard();
    const badges=await read(L=>Object.entries(L.stickers.all()).filter(([id])=>id.startsWith('poker-')).map(([id,s])=>s.name).sort());
    check(badges.join('|')==='Card Shark|Lint King Dethroned|The Full Pocket|Time Loop','all four approved stickers are present',badges);
    // This entire run starts from a normal shuffle. It uses only displayed cards and real
    // buttons. The final image and totals therefore also cover a win without a scenario.
    await read(L=>L.qa.poker.seed(4));
    await launch(); await step(3.1);
    let moves=0, played=0;
    while(moves++<35) {
      const turn=await state();
      if(!turn || turn.phase==='end') break;
      if(turn.phase==='choice'){
        const choice=await read(L=>L.qa.poker.bestOffer());
        const index=turn.offers.indexOf(choice)+1;
        await tap('.lumen-modal.on .lumen-choice:nth-child('+index+')');
        await wait(L=>L.qa.poker.state().phase==='deal' && !document.querySelector('.lumen-modal'),'joker applied in unassisted deal');
        continue;
      }
      const move=await read(L=>L.qa.poker.move());
      for(const id of move.ids) await tap('.pk-card[data-id='+JSON.stringify(id)+']');
      if(move.type==='discard') await tap('.pk-actions button:nth-child(2)');
      else { await tap('.pk-actions .btn-main'); played++; await step(12); }
    }
    const natural=await receipt();
    check(natural.result.won && natural.result.beaten===3 && natural.result.score===4949 && played===8 &&
      Array.from(natural.result.grid).length===played,'an untouched seeded deal wins all three blinds by real selections, discards and offers',natural.result);
    await p.shot('natural-win-card');
    await closeCard();
    if(!phone) {
      const report=await read(L=>L.qa.poker.bot(50,1));
      p.log('Bot balance '+JSON.stringify(report));
      check(report.wins[0]>=45 && report.wins[2]>=12 && report.wins[2]<=22,'the live deck and scoring bot clears Small almost always and wins about one in three runs',report);
    }
  } catch(err) {
    p.log('Poker state at failure '+JSON.stringify(await state()));await p.shot('failure-context');throw err;
  } finally {
    await read((L,local)=>{
      if(L.active==='poker')L.arcade.quit();
      document.querySelector('#recapDialog[open]')?.close();
      for(const key of Object.keys(localStorage))if(!(key in local))localStorage.removeItem(key);
      for(const [key,value] of Object.entries(local))if(localStorage.getItem(key)!==value)localStorage.setItem(key,value);
    },original.local);
    await p.resize(original.w,original.h,original.coarse);
    await p.goto('/',250);
    await wait(L=>L?.qa?.poker && L.S()?.cells.length,'fresh cabinet');
    const restored=await read(L=>({stickers:L.stickers.all(),best:L.arcade.best('poker'),room:L.qa.core.companionsOn()}));
    check(restored.room && restored.best===original.best && JSON.stringify(restored.stickers)===JSON.stringify(original.stickers),'fresh page restores the original room, stickers and best score');
  }
}
