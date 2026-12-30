const get = id => document.getElementById(id);
let lang = 'en', selected = 'Q-041', timer, replaying = false;
const copy = {
  label: ['SALES OPERATIONS','OBSŁUGA OFERT'], title:['Who still needs a reminder?', 'Komu jeszcze wysłać przypomnienie?'],
  side:['Eight fictional quotes. No emails are sent.', 'Osiem fikcyjnych wycen. Bez wysyłania e-maili.'],
  queued:['Queued','W kolejce'], draft:['Drafts','Szkice'], between:['What happened in two minutes?', 'Co się zmieniło w dwie minuty?'],
  reply:['Customer replied','Klient odpisał'], book:['Visit booked','Umówiono wizytę'],
  replay:['Replay checks','Powtórz test'], list:['Decision log','Decyzje'], export:['Download JSON ↓','Pobierz JSON ↓'],
  quote:['Quote','Wycena'], reason:['Reason','Powód'], footer:['Fictional data · Runs locally · No account required','Dane fikcyjne · Działa lokalnie · Bez logowania'],
  DRAFT:['Draft','Szkic'], WAIT:['Wait','Czeka'], REVIEW:['Review','Sprawdź'], STOP:['Stop','Stop'],
  checking:['Reading the queue…','Odczyt kolejki…'], open:['Before the second check','Przed drugą kontrolą'],
  removed:['Removed from queue','Usunięto z kolejki'], id:['Draft key','Klucz szkicu'], no:['No draft','Brak szkicu'],
  zero:['No change','Bez zmian'], demo:['No outbound connection','Brak wysyłki'], due:['Due at','Termin'],
};
const notes = {
 'Customer replied':['Customer replied','Klient odpisał','The reply reached the inbox after the queue was prepared. Stop this reminder and let the team handle the conversation.','Wiadomość przyszła po utworzeniu kolejki. Wstrzymaj przypomnienie i przekaż rozmowę pracownikowi.'],
 'Visit booked':['Visit booked','Umówiono wizytę','The calendar now has an appointment. The quote no longer needs a follow-up.','W kalendarzu jest już wizyta. Przypomnienie o wycenie jest zbędne.'],
 'Ready for review':['Ready for review','Szkic do oceny','The deadline passed and permission is recorded. A reviewer can inspect the draft. No message goes out.','Minął termin i mamy zgodę. Pracownik może sprawdzić szkic. Wiadomość nie zostanie wysłana.'],
 'No permission':['No permission','Brak zgody','The deadline alone does not authorise a reminder. No permission event was found.','Sam termin to za mało. Brakuje potwierdzenia zgody na kontakt.'],
 'Delivery unknown':['Delivery unknown','Brak potwierdzenia','The provider did not confirm delivery. Check the original attempt before deciding whether to retry.','Brak potwierdzenia od dostawcy. Przed ponowieniem sprawdź wynik pierwotnej próby.'],
 'Already sent':['Already sent','Już wysłano','A prior send was recorded for this quote. Do not prepare a second draft.','Przy tej wycenie widnieje potwierdzenie wysyłki. Drugi szkic nie jest potrzebny.'],
 'Not due':['Not due','Za wcześnie','The reminder becomes eligible at 20:00 UTC. Check again then.','Termin upływa o 20:00 UTC. Wtedy trzeba ponownie sprawdzić wycenę.'],
 'Conflicting event ID':['Conflicting event ID','Konflikt danych','Two different records share the same source and event ID. The operator needs to verify the original event.','Dwa różne wpisy mają to samo źródło i identyfikator. Trzeba sprawdzić zdarzenie u źródła.'],
};
const tr = k => copy[k][lang === 'pl' ? 1 : 0];
const chosen = () => ({ ...SAMPLE, arrivals:SAMPLE.arrivals.filter(e=>get(e.kind==='booked'?'book':'reply').checked) });
function detail(r) {
  const offset = lang==='pl'?1:0;
  let text=notes[r.reason][offset+2];
  if (r.repeats) text+=' '+(offset?'Powtórzenie nie tworzy drugiego szkicu.':'The repeated event creates no extra draft.');
  const when=SAMPLE.quotes.find(q=>q.id===r.quote).due.slice(11,16);
  get('detail').innerHTML='<div class="detail-head"><span class="mono">'+r.quote+'</span><span class="pill '+r.status+'">'+tr(r.status)+'</span></div><h2>'+notes[r.reason][offset]+'</h2><p>'+text+'</p><dl><dt>'+tr('due')+'</dt><dd>'+when+' UTC</dd><dt>'+tr('id')+'</dt><dd>'+(r.draftKey||tr('no'))+'</dd></dl>';
}
function render() {
  const data = chosen();
  const results=reviewBatch(replaying?{...data,arrivals:[]}:data);
  const queued=results.filter(d=>d.previous==='DRAFT'), left=queued.filter(r=>!r.removed);
  get('open').textContent=queued.length;
  get('left').textContent=replaying?'…':left.length;
  get('verdict').textContent=replaying?tr('checking'):(left.length===queued.length?tr('zero'):tr('removed')+' · '+(queued.length-left.length));
  let n=0;
  get('strands').innerHTML='<svg viewBox="0 0 260 116" focusable="false">'+queued.map((d,i)=>{
    const y=18+i*40, to=d.removed?y:58+(n++-(left.length-1)/2)*29;
    const dest=d.removed?99:252, style=d.removed?'path-off':'path-on';
    return '<path class="curve '+style+'" d="M8 '+y+' C'+(d.removed?37:124)+' '+y+' '+(d.removed?70:126)+' '+to+' '+dest+' '+to+'"/><circle cx="7" cy="'+y+'" r="5" fill="#2458df"/>'+(d.removed?'<path stroke="#60789e" stroke-width="2.7" stroke-linecap="round" d="M106 '+(y-5)+'l10 10m0 -10l-10 10"/>':'<circle cx="253" cy="'+to+'" r="5" fill="#2458df"/>');
  }).join('')+'</svg>';
  const last = document.activeElement?.dataset?.q;
  get('rows').replaceChildren();
  for(const d of results){
    const row=document.createElement('button');
    row.className='row';row.dataset.q=d.quote;
    row.setAttribute('aria-pressed',String(selected===d.quote));
    const status = (k) => '<span class="pill '+k+'">'+tr(k)+'</span>';
    row.innerHTML='<span>'+d.quote+'</span>'+status(d.previous)+(replaying?'<span>…</span>':status(d.status))+'<span>'+notes[d.reason][lang==='pl'?1:0]+'</span>';
    row.addEventListener('click',()=>{selected=d.quote; render()});
    get('rows').append(row);
    if(last===d.quote) row.focus({preventScroll:true});
  }
  detail(results.find(r=>r.quote===selected));
}
function stopReplay(){
  clearTimeout(timer);get('strands').classList.remove('sweep');
  replaying=false;get('replay').disabled=false;get('export').disabled=false;
}
function setLocale(k){
  lang=k;document.documentElement.lang=k;
  for(const id of ['pl','en'])get(id).setAttribute('aria-pressed',String(id===k));
  for(const el of document.querySelectorAll('[data-t]'))el.textContent=tr(el.dataset.t);
  render();
}
for(const id of ['pl','en'])get(id).onclick=()=>setLocale(id);
for(const id of ['reply','book'])get(id).onchange=()=>{
  stopReplay();selected=id==='reply'?'Q-041':'Q-042';render();
};
get('replay').onclick=()=>{
  stopReplay();replaying=true; get('replay').disabled=true;get('export').disabled=true;
  get('strands').classList.remove('sweep');render();
  timer=setTimeout(()=>{stopReplay();get('strands').classList.add('sweep');render();timer=setTimeout(()=>get('strands').classList.remove('sweep'),1180)},930);
};
get('export').onclick=()=>{
  const data=chosen();
  const file=new Blob([JSON.stringify({input:data,decisions:reviewBatch(data)},null,2)+'\n'],{type:'application/json'});
  const el=document.createElement('a'); el.href=URL.createObjectURL(file);el.download='quote-review.json';
  document.body.append(el);el.click();el.remove();setTimeout(()=>URL.revokeObjectURL(el.href),5000);
};
setLocale(new URLSearchParams(location.search).get('lang')==='pl'?'pl':'en');
