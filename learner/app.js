/* Local educational evidence only. Responses never enter storage. */
'use strict';
(()=>{
  const E=LifeSkills,D=LEARNING_DATA,U=LearnerUI,RV=RoadmapView,OV=OnboardingView,SV=SimulationView,FV=FeedbackView,PV=ProfileView,T=PracticalTools,load=Catalog.create(D);
  const $=id=>document.getElementById(id),esc=U.esc,list=U.list;
  // Named learner profiles share one browser without sharing evidence. Each
  // profile keeps its own evidence slot; the index, the slots and the backup
  // stamps all live in localStorage, and switching never merges. The backend
  // object keeps the store testable outside the browser.
  const profilesBackend={getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)};
  let profileId='personal';
  const evidenceKey=()=>LearnerProfiles.evidenceKey(profileId);
  const legacyKey=()=>LearnerProfiles.EVIDENCE_PREFIX;
  const profileBackupKey=()=>'life-essential-skills-backup::'+profileId;
  const VIEWS=['today','roadmap','progress','practice','simulations','tools','pathways','profile','settings','assessor'];
  const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
  let state=E.emptyState(),blocked=false,current=null,token=0,view='today';
  // Practical tool drafts (budget builder, weekly review, decision
  // workspace) live outside the evidence state under a per-profile key, so
  // they can never affect validation or derivation. They are practice aids,
  // not evidence.
  const freshToolsDraft=()=>({budget:T.emptyBudget(),review:T.emptyReview(),decision:T.emptyDecision()});
  let toolsDraft=freshToolsDraft(),toolsProfile=null;
  const toolsKey=()=>T.storageKey(profileId);
  function loadTools(){try{const raw=localStorage.getItem(toolsKey());toolsDraft=raw?T.normalizeDraft(JSON.parse(raw)):freshToolsDraft();}catch{toolsDraft=freshToolsDraft();}toolsProfile=profileId;}
  function saveTools(){try{const stamp=new Date().toISOString();toolsDraft.budget.updated=stamp;toolsDraft.review.updated=stamp;toolsDraft.decision.updated=stamp;localStorage.setItem(toolsKey(),JSON.stringify(toolsDraft));}catch{}}
  window.ROADMAP_TODAY=today();
  // Offline-first: register the service worker when served over HTTP(S) so
  // the dashboard, guides and already-visited tasks open without
  // connectivity. Registration is silent and best-effort: file:// previews,
  // browsers without support, and registration failures all fall back to the
  // plain network path with no visible change. The worker never caches the
  // aggregate answer files (see sw.js NEVER_CACHE).
  try{if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)){navigator.serviceWorker.register('../sw.js',{scope:'/'}).catch(()=>{});}}catch{}
  // Optional AI adapter seam. A deployment may attach a conforming adapter to
  // window.AI_ASSISTANT; the boundary module strips anything that is not a
  // drafting capability (e.g. a 'grade' method) before it is offered. With no
  // adapter present — the shipped static site — AI_ADAPTER is null and nothing
  // about the learner flow changes: no button appears, no flag is set, and the
  // evidence rules are untouched.
  const AI_ADAPTER=window.AI_ASSISTANT?AIBoundary.sanitiseAdapter(window.AI_ASSISTANT):null;
  // Tracks whether an AI draft was used during the current attempt. Any use is
  // recorded as solving help by helpIfAIUsed() in attemptInput(), so an
  // AI-assisted attempt can never become independent evidence.
  let aiUsed=false;
  function notice(text){$('notice').textContent=text;$('notice').hidden=!text;}
  try{
    profileId=LearnerProfiles.ensure(profilesBackend).current;
    // Adopt pre-profile evidence once: the legacy single slot moves into the
    // Personal profile so an upgrade never strands existing evidence.
    try{const legacy=localStorage.getItem(legacyKey());if(legacy&&!localStorage.getItem(evidenceKey())){localStorage.setItem(evidenceKey(),legacy);localStorage.removeItem(legacyKey());}}catch{}
    const saved=localStorage.getItem(evidenceKey());if(saved)state=E.migrateState(JSON.parse(saved),D,today());
  }
  catch(e){blocked=true;notice('Stored evidence needs repair and will not be overwritten. Download the original from My setup. '+e.message);}
  function persist(next){state=next;try{if(!blocked)localStorage.setItem(evidenceKey(),JSON.stringify(next));}catch{notice('Browser storage is unavailable. Download a copy to keep this session’s evidence.');}render();}
  const skillName=cid=>D.skills.competencies.find(c=>c.id===cid).title.replace(' · independent','').replace(' · foundation',' · knowledge check').replace(' · adaptation',' · adapting to change');
  // Learner-facing wording for an error tag id. Raw ids like
  // 'assumes-missing-information' mean nothing to a learner, so every surface
  // that shows an error tag resolves it through here.
  const errorLabelMap=()=>{const m={};for(const t of D.skills.error_tags||[])m[t.id]=t.label;return m;};
  const errorLabels=tags=>(tags||[]).map(t=>errorLabelMap()[t]||t);
  const taskButton=(id,label='Try task')=>'<button type="button" data-task="'+esc(id)+'">'+esc(label)+'</button>';
  const localityLabel=()=>state.locality==='wales'?'Wales':'UK · nation unspecified';
  // Evidence lives only in this browser (localStorage), so a browser clear,
  // quota change or profile switch can silently wipe it. The product review
  // names this as a real risk; the honest response is to remind the learner to
  // keep a backup once they actually have something worth losing, and to stop
  // nagging once they have taken one. The stamp lives outside the evidence
  // state so it can never affect validation or derivation.
  // Backup stamps are per profile: a fresh profile with real evidence must
  // still be reminded even when another profile was backed up long ago.
  const backupKey=()=>profileBackupKey();
  const BACKUP_DAYS=30;
  const hasEvidence=()=>state.records.length||state.exposures.length||state.observations.length||state.reviews.length;
  function backupStamp(){const v=Number(localStorage.getItem(backupKey()));return Number.isFinite(v)&&v>0?v:0;}
  function backupOverdue(){const last=backupStamp();return !last||Math.floor((Date.now()-last)/86400000)>=BACKUP_DAYS;}
  function markBackedUp(){try{localStorage.setItem(backupKey(),String(Date.now()));}catch{}}
  function backupReminder(){
    if(blocked||!hasEvidence()||!backupOverdue())return '';
    const last=backupStamp();
    return '<div class="notice notice--info" id="backup-reminder"><p><strong>Keep a copy of your evidence.</strong> '+
      (last?'You last downloaded a copy more than '+BACKUP_DAYS+' days ago.':'It lives only in this browser, so a browser clear would lose it.')+
      ' </p><p><a href="#settings">Download a backup in My setup</a>.</p></div>';
  }
  function downloadText(name,text,type){const url=URL.createObjectURL(new Blob([text],{type:type||'application/json'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function download(name,value){downloadText(name,JSON.stringify(value,null,2)+'\n');}
  // Generate an iCalendar (.ics) string from retention-due and upcoming items.
  // Only includes dates that fall within a reasonable window (today + 1 year).
  // RFC 5545 compliance, so the file actually imports in calendar apps:
  //  - UID + DTSTAMP on every VEVENT (both REQUIRED);
  //  - DTSTART declared VALUE=DATE carries an all-day YYYYMMDD value, not a
  //    date-time "T" string (the old value silently misparsed or was rejected);
  //  - CRLF line endings, required by the standard;
  //  - SUMMARY/UID text escaped for commas, semicolons and line breaks.
  function icsExport(p) {
    const items = [...p.retention_due, ...p.retention_upcoming];
    if (!items.length) return '';
    const today = new Date();
    const maxDate = new Date(today); maxDate.setFullYear(today.getFullYear() + 1);
    const stamp = today.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    // All-day dates are calendar dates, not instants. Parse and format them
    // purely in UTC so an export does not gain or lose a day for learners at
    // extreme UTC offsets.
    const parseDay = v => new Date(v + 'T00:00:00Z');
    const dateOnly = v => { const d = parseDay(v); return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10).replace(/-/g, ''); };
    const escText = t => String(t).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\r?\n/g, '\\n');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//life-essential-skills//EN', 'CALSCALE:GREGORIAN'];
    for (const c of items) {
      const d = parseDay(c.next_review);
      if (Number.isNaN(d.getTime()) || d > maxDate) continue;
      const summary = c.domain_title ? c.title + ' (' + c.domain_title + ')' : c.title;
      // RFC 5545: all-day events span DTSTART (inclusive) to DTEND (exclusive).
      const end = new Date(d.getTime() + 86400000);
      lines.push('BEGIN:VEVENT',
        'UID:' + escText(c.id) + '-' + dateOnly(c.next_review) + '@life-essential-skills',
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + dateOnly(c.next_review),
        'DTEND;VALUE=DATE:' + dateOnly(end.toISOString().slice(0, 10)),
        'SUMMARY:Later check: ' + escText(summary),
        'END:VEVENT');
    }
    if (lines.length === 4) return '';
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }
  const assessor=AssessorMode({E,D,U,load,renderMaterials,state:()=>state,save:persist,today,notice,download});
  function teachingMarkdown(text,path){
    const base=new URL('../'+path,location.href);
    const inline=line=>line.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g).map(part=>{
      const match=part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if(match){try{const url=new URL(match[2],base);return ['http:','https:'].includes(url.protocol)?'<a href="'+esc(url.href)+'" rel="noopener noreferrer">'+esc(match[1])+'</a>':esc(match[1]);}catch{return esc(part);}}
      if(part.startsWith('**')&&part.endsWith('**'))return '<strong>'+esc(part.slice(2,-2))+'</strong>';
      if(part.startsWith('`')&&part.endsWith('`'))return '<code>'+esc(part.slice(1,-1))+'</code>';
      return esc(part);
    }).join('');
    const lines=text.split('\n'),out=[];let n=0;
    while(n<lines.length){
      const line=lines[n].trim();if(!line){n++;continue;}
      if(line.startsWith('```')){const code=[];n++;while(n<lines.length&&!lines[n].startsWith('```'))code.push(lines[n++]);out.push('<pre><code>'+esc(code.join('\n'))+'</code></pre>');n++;continue;}
      const heading=line.match(/^(#{1,6}) (.+)/);if(heading){out.push('<h3>'+inline(heading[2])+'</h3>');n++;continue;}
      if(line.startsWith('|')){const rows=[];while(n<lines.length&&lines[n].trim().startsWith('|'))rows.push(lines[n++].trim().slice(1,-1).split('|').map(s=>s.trim()));out.push('<div class="table-wrap"><table>'+rows.filter(r=>!r.every(c=>/^:?-+:?$/.test(c))).map((r,k)=>'<tr>'+r.map(c=>'<'+(k?'td':'th')+'>'+inline(c)+'</'+(k?'td':'th')+'>').join('')+'</tr>').join('')+'</table></div>');continue;}
      if(/^[-*] |^\d+\. /.test(line)){const ordered=/^\d+\. /.test(line),tag=ordered?'ol':'ul',rows=[];while(n<lines.length&&(ordered?/^\d+\. /:/^[-*] /).test(lines[n].trim()))rows.push('<li>'+inline(lines[n++].trim().replace(/^[-*] |^\d+\. /,''))+'</li>');out.push('<'+tag+'>'+rows.join('')+'</'+tag+'>');continue;}
      const paragraph=[];while(n<lines.length&&lines[n].trim()&&!/^(#|\||[-*] |\d+\. |```)/.test(lines[n].trim()))paragraph.push(lines[n++].trim());
      if(!paragraph.length){n++;continue;}out.push('<p>'+inline(paragraph.join(' '))+'</p>');
    }return out.join('');
  }

  function navigate(next,focus=true){
    view=VIEWS.includes(next)?next:'today';token++;current=null;assessor.cancel();
    $('workspace').replaceChildren();$('workspace').hidden=true;
    for(const id of VIEWS)$(id).hidden=id!==view;
    document.querySelectorAll('.nav a').forEach(a=>a.setAttribute('aria-current',a.hash==='#'+view?'page':'false'));
    render();if(focus)U.focus(view+'-title');
  }
  function renderToday(rec,p){
    const path=D.index.pathways.find(p=>p.id===state.pathway),upcoming=p.skills.filter(s=>s.next_review&&s.last_demonstrated&&s.next_review>today()).sort((a,b)=>a.next_review.localeCompare(b.next_review));
    const act=Roadmap.activity(state,today());
    const heading=rec.item?.title||(rec.kind==='complete'?'Choose your next focus':rec.kind==='locality-needed'?'Choose the relevant locality':rec.kind==='fresh-materials-needed'?rec.heading:'A fresh task is needed');
    const freshMsg = rec.kind === 'fresh-materials-needed'
      ? '<p>No unseen cases remain for ' + esc(rec.competency_title || 'this skill area') + '. An assessor must prepare new materials — repeating a known answer cannot prove transfer.</p><p>Choose another goal or a supported locality to find work that is available now, or ask an assessor for fresh materials for this skill.</p>'
      : rec.kind === 'complete'
      ? '<p>Every skill in your current focus is demonstrated. Browse the <a href="#progress">Profile</a> to see upcoming retention checks, or <a href="#pathways">choose a different pathway</a> to keep building.</p>'
      : '<p>Choose another goal, a supported locality, or ask an assessor for different materials.</p>';
    $('today-content').innerHTML=onboardingPrompt()+backupReminder()+'<div class="card streakcard">'+RV.streakRing(act)+'<p><strong>'+act.streak+' day'+(act.streak===1?'':'s')+' in a row</strong><span class="muted"> · '+act.active_days+' active days this year</span></p></div>'+'<div class="card feature"><p class="muted">'+esc(path.title)+' · '+esc(localityLabel())+'</p><h2>'+esc(heading)+'</h2>'+(rec.item?'<p class="time">About '+rec.estimated_time_minutes+' minutes</p>':'')+'<h3>Why this step?</h3>'+list(rec.reason.slice(0,2))+(rec.reason.length>2?'<details><summary>More about this recommendation</summary>'+list(rec.reason.slice(2))+'</details>':'')+(rec.item?'<div class="actions">'+taskButton(rec.item.id,rec.kind==='retention'?'Try a fresh review':'Start this task')+'<button type="button" class="secondary" data-learn="'+esc(rec.learn_path)+'">Learn the skill</button></div><p class="muted">Afterwards: compare your original response with the rubric, record help, and get a next step. Self-review is not independent verification.</p>':freshMsg)+'</div><div class="grid">'+
    (rec.blocked&&rec.blocked.length
      ?'<div class="card"><h3>Skills you need first</h3><p>These goals are in your pathway but wait on a prerequisite:</p><ul>'+rec.blocked.slice(0,4).map(b=>'<li><strong>'+esc(skillName(b.competency_id))+'</strong> — needs '+esc(b.missing.map(skillName).join(', '))+'</li>').join('')+(rec.blocked.length>4?'<li class="muted">'+esc((rec.blocked.length-4)+' more...')+'</li>':'')+'</ul><a href="#progress">Show all blocked skills</a></div>'
      :'')+
    '<div class="card"><h3>Make it useful to you</h3><p>Try → learn → practise → apply → review → return later.</p><a href="#pathways">Choose a pathway</a></div><div class="card"><h3>Return at the right time</h3><p>'+p.totals.due+(p.totals.due===1?' delayed check is due.':' delayed checks are due.')+'</p>'+(p.totals.due?'<p class="muted">These overdue checks need a fresh situation to confirm the skill stuck:</p><ul class="profilelist">'+p.skills.filter(s=>s.last_demonstrated&&s.next_review&&s.next_review<=today()).map(s=>{const c=D.skills.competencies.find(x=>x.id===s.competency_id),i=D.bank.items.find(x=>x.competencies.includes(c.id)&&E.eligible(x,state.locality)&&!E.seen(state,x,D));return '<li>'+esc(skillName(s.competency_id))+' — <span class="muted">'+esc(s.next_review)+'</span>'+(i?'<div class="actions" style="margin-top:4px"><button type="button" class="secondary" data-task="'+esc(i.id)+'" style="font-size:.8rem;padding:6px 12px">Start the later check</button></div>':'<span class="muted">No unseen variant left</span>')+'</li>';}).join('')+'</ul>':'<p>'+esc(upcoming.length?'Next: '+skillName(upcoming[0].competency_id)+' on '+upcoming[0].next_review:'A later fresh check is scheduled after you show a skill.')+'</p>')+'<a href="#progress">See your evidence</a></div></div>';
  }
  function renderProgress(p){
    const labels={self_reviewed:'Independent, self-reviewed',assessor_reviewed:'Independent, assessor-reviewed',assisted:'Completed with help',needs_work:'Needing practice',retention_passed:'Delayed checks passed',due:'Delayed checks due'};
    const act=Roadmap.activity(state,today());
    $('progress-content').innerHTML='<div class="metric-grid">'+Object.entries(labels).map(([k,l])=>'<div class="metric"><strong>'+p.totals[k]+'</strong><span>'+esc(l)+'</span></div>').join('')+'</div><p>'+p.totals.knowledge+' knowledge checks met. Written planning and judgement do not prove physical performance.</p><div class="card yearcard"><h2>Your year</h2>'+RV.activityGrid(act)+'<p class="muted">One dot per day. '+act.active_days+' active day'+(act.active_days===1?'':'s')+' · '+act.streak+' day'+(act.streak===1?'':'s')+' in a row.</p></div><div class="card"><h2>Practical checks</h2>'+D.practical.rubrics.map(r=>{const last=state.observations.filter(o=>o.kind===r.id).at(-1),gate=E.rollup(state,r.gate,D);return '<div class="row"><div><h3>'+esc(r.title)+'</h3><p>'+esc(last?U.statuses[last.outcome]+' · observed '+last.date:'Needs an observed practical check')+'</p><p class="muted">Written answers alone are insufficient. '+gate.practical_missing.length+' practical checks still needed for this domain gate.</p></div><a href="#assessor">Arrange an observed check</a></div>';}).join('')+'</div>'+p.domains.map(d=>'<div class="card"><h2>'+esc(d.title)+'</h2><p>'+d.demonstrated+' independent · '+d.assisted+' with help · '+d.due+' checks due</p><details><summary>Skills and next steps</summary>'+p.skills.filter(s=>s.domain===d.id).map(s=>{
      const c=D.skills.competencies.find(c=>c.id===s.competency_id);
      const isRetentionDue = s.last_demonstrated && s.next_review && s.next_review <= today();
      // A retention check must use material the learner has NOT seen: the
      // evidence model refuses an unseen-transfer claim on known material, and
      // picking a seen item silently recorded practice while the learner was
      // told they had taken a later check. Match every other surface (Today,
      // Profile, roadmap, engine.recommend) and offer an unseen variant only.
      const item = D.bank.items.find(i=>i.competencies.includes(c.id)&&E.eligible(i,state.locality)&&!E.seen(state,i,D));
      const next=s.status==='unassessed'?'Start with the guide and a skill check.':s.status==='not-yet'?'Practise the missing step, then try fresh materials.':s.status==='assisted'?'Try fresh materials without solving prompts.':s.next_review?'Try a different situation on '+s.next_review+'.':'Your current full performance covers this knowledge check.';
      return '<div class="skill-card"><h3>'+esc(skillName(c.id))+'</h3><p>'+esc(U.statuses[s.status])+(s.evidence_level?' · '+esc(U.levels[s.evidence_level]):'')+'</p><p class="muted">'+esc(s.retention_status==='retained'?'A delayed fresh check was passed.':s.retention_status==='needs-review'?'A delayed check needs more practice.':'Retention has not been checked.')+(s.recent_improvement?' Your latest attempt improved.':'')+'</p>'+(s.error_tags.length?'<p>Work on: '+esc(errorLabels(s.error_tags).join('; '))+'</p>':'')+'<p>'+esc(next)+'</p><div class="actions"><button type="button" class="secondary" data-learn="'+esc(c.learn_path)+'">Learn this skill</button>'+(item?taskButton(item.id,isRetentionDue?'Start the later check':'Try fresh materials'):'<span class="muted">'+esc(isRetentionDue?'A retention check is due — find a delayed check on Practice or ask an assessor for fresh material.':'Ask an assessor for fresh materials.')+'</span>')+'</div></div>';
    }).join('')+'</details></div>').join('');
  }
  function renderPractice(){
    const groups=Catalog.discover(state,D,E,today(),{mode:$('practice-filter').value,domain:$('domain-filter').value,search:$('practice-search').value});
    $('practice-content').innerHTML=groups.length?groups.map(g=>'<div class="card"><h2>'+esc(g.title)+'</h2>'+g.items.map(i=>{
      const known=E.seen(state,i,D),missing=i.prerequisites.filter(c=>E.summary(state,c,D).status!=='demonstrated');
      const errs=i.competencies.map(cid=>{const s=E.summary(state,cid,D);return s.status==='not-yet'||s.status==='assisted'?errorLabels(s.error_tags):'';}).filter(e=>e.length);
      const retentionDue=i.competencies.map(cid=>{const s=E.summary(state,cid,D);return s.last_demonstrated&&s.next_review&&s.next_review<=today()?s.next_review:null;}).filter(Boolean);const isRetention=retentionDue.length>0;return '<a class="row row--task" href="#practice" data-task="'+esc(i.id)+'"><div><h3>'+esc(i.title)+'</h3><p class="meta">'+(isRetention?'<span class="pill">Return check</span> · due '+esc(retentionDue.sort()[0])+' · ':'') +i.estimated_time_minutes+' minutes · '+(known?'Familiar material · practice with help':i.mode==='knowledge'?'Knowledge check':'Fresh situation')+(i.family==='capstone'?' · Tests '+esc(i.competencies.map(cid=>D.skills.competencies.find(c=>c.id===cid).title.split(' · ')[0]).join(', ')):'')+(missing.length?'<p class="muted">Build supporting skills first, or use this as a diagnostic.</p>':'')+(errs.length?'<p class="muted">Work on: '+esc(errs.join(', '))+'</p>':'')+'</div></a>';
    }).join('')+'</div>').join(''):('<p class="empty">'+($('practice-filter').value==='recommended'&&!state.records.length?'Start with the suggested task on Today, or switch to Fresh tasks or Browse all to find material to try.':$('practice-filter').value==='needs-work'?'Nothing needs work right now — every skill in this area has been demonstrated. Try a capstone, a retention check, or browse all tasks for more practice.':$('practice-filter').value==='review-due'?(E.progress(state,D,today()).totals.due?'Some retention checks are overdue but every unseen variant has been used. Open the Profile or Today page to see the checks, or ask an assessor for fresh materials.':'No retention checks are overdue. Open a skill on the progress page to see upcoming review dates, or try fresh tasks.'):'Choose fresh tasks, another skill area, or browse all.')+'</p>');
  }
  function renderRoadmap(precomp){
    const rm=precomp||Roadmap.roadmap(state,D,today());
    $('roadmap-content').innerHTML=RV.render(rm);
    // Lazy reveal: capability lists are only built when a domain is opened, so
    // first paint costs 12 collapsed rows instead of ~92 capability cards.
    const byId=new Map(rm.domains.map(d=>[d.id,d]));
    const loadBody=det=>{
      const body=det.querySelector('.domain__body'),d=byId.get(det.dataset.domain);
      if(d&&body&&!body.dataset.loaded){body.innerHTML=RV.domainBody(d);body.dataset.loaded='1';}
    };
    $('roadmap-content').querySelectorAll('details.domain').forEach(det=>{
      det.addEventListener('toggle',()=>{if(det.open)loadBody(det);});
      // A browser restores <details> open state on reload and back-navigation,
      // and may fire 'toggle' before this listener is attached. Load anything
      // that is already open so the placeholder text cannot get stuck.
      if(det.open)loadBody(det);
    });
  }
  function renderSimulations(){
    const sims=(D.simulations&&D.simulations.simulations)||[];
    const cards=sims.map(s=>{
      const item=D.bank.items.find(i=>i.id===s.capstone);
      const eligible=item&&E.eligible(item,state.locality);
      const known=item?E.seen(state,item,D):false;
      return '<div class="card simcard"><p class="sim__state">'+(eligible?(known?'FAMILIAR SITUATION':'FRESH SITUATION'):'CHOOSE THE RIGHT LOCALITY')+'</p>'+
        '<h2>'+esc(s.title)+'</h2><p class="sim__promise">'+esc(s.promise)+'</p>'+
        '<p class="muted">'+esc(s.setting)+'</p>'+
        '<p class="muted">Tests '+esc((item?item.competencies.length:0))+' skills · '+(item?'About '+item.estimated_time_minutes+' minutes':'—')+'</p>'+
        (eligible?'<div class="actions"><button type="button" data-sim="'+esc(s.id)+'">'+(known?'Go through it again':'Begin this situation')+'</button></div>':'<p class="muted">This situation depends on nation-specific guidance. Change locality in My setup if that applies to you.</p>')+
        '</div>';
    }).join('');
    $('simulations-content').innerHTML=cards||'<p class="empty">No simulations are available for the current guidance locality.</p>';
  }
  function renderProfile(precomp){
    const p=Roadmap.profile(state,D,today(),precomp);
    $('profile-content').innerHTML=PV.render(p,localityLabel())+'<div class="actions"><button type="button" class="secondary" id="print-profile">Print or save as PDF</button><button type="button" class="secondary" id="export-calendar">Download retention calendar</button></div>';
    $('print-profile').onclick=()=>window.print();
     $('export-calendar').onclick=()=>{const ics=icsExport(p);if(ics){downloadText('life-skills-retention.ics',ics,'text/calendar');notice('Retention calendar downloaded.');}else{notice('No upcoming retention checks to export.');}};
  }
  function onboardingPrompt(){
    const started=state.records.length||state.exposures.length;
    if(started||!D.goals)return '';
    return '<div class="card feature onboard">'+
      '<h2>What are you working towards?</h2>'+
      '<p>Pick the situation closest to your life. We will point you at the skills it needs and check you on them as you go.</p>'+
      OV.goalList(D.goals.goals,null)+
      '</div>';
  }
  function renderProfiles(){
    const sel=$('profile-switch');if(!sel)return;
    let list=[];try{list=LearnerProfiles.list(profilesBackend);}catch{sel.disabled=true;return;}
    sel.innerHTML=list.map(p=>'<option value="'+esc(p.id)+'"'+(p.current?' selected':'')+'>'+esc(p.name)+'</option>').join('');
    const cur=list.find(p=>p.current);
    // There is nobody else to switch to when only one learner exists, so the
    // removal action can never succeed; show it as unavailable rather than
    // letting a learner click through to an error.
    const rm=$('profile-remove');if(rm)rm.disabled=list.length<=1;
    $('profile-current').textContent=cur?('Showing evidence for '+cur.name+'. Switch to change learner; nothing is merged.') :'';
    const rn=$('profile-rename');if(rn&&document.activeElement!==rn)rn.value=cur?cur.name:'';
  }
  function loadProfileState(){
    blocked=false;
    // A new profile starts from the product defaults, never from the previous
    // learner's locality or pathway: those are part of that learner's evidence
    // state, so carrying them over would mix two learners without merging any
    // records. Existing profiles still load their own saved state unchanged.
    try{const saved=localStorage.getItem(evidenceKey());state=saved?E.migrateState(JSON.parse(saved),D,today()):E.emptyState();}
    catch(e){blocked=true;state=E.emptyState();notice('Stored evidence needs repair and will not be overwritten. Download the original from My setup. '+e.message);}
    persist(state);
  }
  // Chronological evidence log: one line per attempt bundle, review and
  // observed check, newest first — the same stored evidence the roadmap is
  // built from. Uses only existing styled classes. Exposures are excluded.
  function evidenceLogHtml(){
    const entries=T.logEntries(state);
    if(!entries.length)return '<div class="card"><h2>My evidence log</h2><p class="empty">No attempts recorded yet. Your first task on Today is the place to start.</p></div>';
    const kindLabel={attempt:'Attempt',review:'Assessor review',observation:'Practical observation'};
    const rows=entries.slice(-30).reverse().map(e=>'<li><strong>'+esc(e.date)+'</strong> · '+esc(kindLabel[e.kind]||e.kind)+' — '+esc(e.summary)+'</li>').join('');
    return '<div class="card"><h2>My evidence log</h2><p class="muted">Every attempt, review and observed check kept in this browser, newest first'+(entries.length>30?' (latest 30 of '+entries.length+')':'')+'.</p><ul class="profilelist">'+rows+'</ul></div>';
  }
  function readToolsFromDom(){
    const q=id=>{const el=document.getElementById(id);return el?el.value:'';};
    toolsDraft.budget.opening=q('t-opening');
    toolsDraft.budget.income.forEach((r,n)=>{r.amount=q('t-income-'+n);r.day=q('t-income-day-'+n);});
    toolsDraft.budget.outgoings.forEach((r,n)=>{r.amount=q('t-out-'+n);r.day=q('t-out-day-'+n);});
    toolsDraft.budget.irregularLabel=q('t-irr-label');toolsDraft.budget.irregularExpected=q('t-irr-expected');toolsDraft.budget.irregularMonths=q('t-irr-months');
    toolsDraft.review.practised=q('r-practised');toolsDraft.review.independent=q('r-independent');toolsDraft.review.forgot=q('r-forgot');
    toolsDraft.review.priorities.forEach((p,n)=>{p.action=q('r-p'+n+'-action');p.when=q('r-p'+n+'-when');p.barrier=q('r-p'+n+'-barrier');});
    toolsDraft.review.reviewDate=q('r-date');
    const dec=toolsDraft.decision;
    dec.question=q('d-question');dec.date=q('d-date');dec.deadline=q('d-deadline');
    dec.options.forEach((o,n)=>{o.name=q('d-opt-'+n+'-name');o.notes=q('d-opt-'+n+'-notes');});
    dec.importance=dec.importance.map((_,n)=>q('d-imp-'+n));
    dec.ratings=dec.ratings.map((row,n)=>row.map((_,o)=>q('d-rate-'+n+'-'+o)));
    dec.confidence=q('d-confidence');dec.baseRate=q('d-baserate');dec.talkTo=q('d-talkto');
    dec.choice=q('d-choice');dec.reason=q('d-reason');dec.reviewDate=q('d-review-date');
    dec.outcome=q('d-outcome');dec.reflection=q('d-reflection');
  }
  // Tools render without disturbing the evidence flow: inputs write through
  // to the per-profile draft on every keystroke, and only the budget result
  // panel (a separate div) re-renders live, so focus is never stolen.
  function renderTools(rebuild){
    if(!$('budget-tool'))return;
    if(toolsProfile!==profileId){loadTools();rebuild=true;}
    if(rebuild||!$('budget-tool').dataset.built){
      $('budget-tool').innerHTML=T.budgetForm(toolsDraft.budget);
      $('review-tool').innerHTML=T.reviewForm(toolsDraft.review);
      $('decision-tool').innerHTML=T.decisionForm(toolsDraft.decision);
      $('budget-tool').dataset.built='1';
    }
    $('budget-result').innerHTML=T.budgetResult(toolsDraft.budget);
    $('decision-result').innerHTML=T.decisionResult(toolsDraft.decision);
  }
  function render(){
    const rec=E.recommend(state,D,today()),p=E.progress(state,D,today());$('locality').value=state.locality;$('goal').value=state.goal_competencies[0]||'';renderProfiles();
    const rmOne=Roadmap.roadmap(state,D,today());renderToday(rec,p);renderRoadmap(rmOne);renderProgress(p);$('progress-content').insertAdjacentHTML('beforeend',evidenceLogHtml());renderPractice();renderSimulations();renderTools(false);renderProfile(rmOne);assessor.render();
    $('pathways-content').innerHTML='<div class="grid">'+D.index.pathways.map(p=>'<div class="card"><h2>'+esc(p.title)+'</h2><p>'+esc(p.domains.map(d=>D.index.domains.find(x=>x.id===d).title).join(', '))+'</p><p>30 suggested sessions, adjusted to your evidence. Finish with '+esc(D.index.capstones.find(c=>c.id===p.capstone).title)+'.</p><button type="button" data-pathway="'+esc(p.id)+'" '+(p.id===state.pathway?'disabled':'')+'>'+(p.id===state.pathway?'Your current pathway':'Choose this pathway')+'</button></div>').join('')+'</div>';
  }
  function showLoading(){current=null;$('workspace').hidden=false;$('workspace').innerHTML='<div class="card"><p class="muted" role="status" aria-live="polite">Loading…</p></div>';}
  function failLoading(e){$('workspace').hidden=true;$('workspace').replaceChildren();notice(e.message);}
  // Keep the failure where the learner is working; the top live region stays
  // for assistive tech, but a sighted user should not have to scroll to find it.
  function attemptError(message){const el=$('attempt-error');if(el){el.textContent=message;el.hidden=false;}notice(message);}
  function clearAttemptError(){const el=$('attempt-error');if(el){el.hidden=true;el.textContent='';}}
  async function showLesson(path){
    const n=++token;current=null;showLoading();
    try{const chunk=await load.lesson(path);if(n!==token)return;$('workspace').hidden=false;$('workspace').innerHTML='<div class="card"><h2 id="task-title">'+esc(D.index.domains.find(d=>d.path===path).title)+'</h2><p>Use the guide freely for practice. Close it before a fresh independent attempt.</p><div class="lesson">'+teachingMarkdown(chunk.lesson,path)+'</div><button type="button" class="secondary" id="close-task">Close the guide</button></div>';$('close-task').onclick=closeTask;U.focus('task-title');}catch(e){failLoading(e);}
  }
  function closeTask(){token++;current=null;$('workspace').replaceChildren();$('workspace').hidden=true;U.focus(view+'-title');}
  function renderMaterials(item){return item.family==='capstone'?item.materials.map(text=>teachingMarkdown(text,D.index.capstones.find(c=>c.id===item.id).path)).join(''):list(item.materials);}
  async function startTask(id){
    const n=++token;current=null;aiUsed=false;showLoading();
    try{const item=await load.item(id);if(n!==token||!E.eligible(item,state.locality))return;
      const known=E.seen(state,item,D),missing=item.prerequisites.filter(c=>E.summary(state,c,D).status!=='demonstrated');
      current={item,known,finished:false,attemptId:'a-'+Date.now()+'-'+state.exposures.length,phase:known?'practice':(!state.records.length||missing.length)?'diagnostic':undefined};
      // Preemptive guidance: show error-tag labels from the competency data
      // (available immediately) so the learner knows what to watch for while
      // writing. The feedback JSON contains solution answers and is never
      // loaded until the learner clicks "Finish attempt".
      const labels=errorLabelMap();
      const prepTags=[...new Set(item.competencies.map(cid=>D.skills.competencies.find(c=>c.id===cid).error_tags).flat())];
      const prepHtml=FV.preemptiveGuidance(prepTags.map(t=>t&&labels[t]).filter(Boolean));
      if(n!==token)return;$('workspace').hidden=false;$('workspace').innerHTML='<div class="card"><h2 id="task-title">'+esc(item.title)+'</h2><p class="time">About '+item.estimated_time_minutes+' minutes</p>'+(missing.length?'<p class="notice">Supporting skills still to check: '+esc(missing.map(skillName).join(', '))+'. This diagnostic will not award those supporting skills.</p>':'')+renderMaterials(item)+'<p class="task-text">'+esc(item.task)+'</p>'+prepHtml+'<details><summary>Safety and access</summary>'+list(item.safety_constraints)+'<p>Written performance cannot prove physical competence. Access adjustments do not reduce the outcome.</p></details><details><summary>Relevant guidance</summary>'+item.source_uses.filter(u=>u.role==='general-principle'||(u.jurisdictions||[]).some(j=>E.covers(j,state.locality))).map(u=>{const s=D.sources.find(s=>s.id===u.source_id);return '<p><a href="'+esc(s.url)+'" rel="noopener noreferrer" target="_blank">'+esc(s.title)+'</a></p><p class="muted">'+esc(u.justification||'Check the current source and its locality before using guidance.')+'</p>';}).join('')+'</details><label for="response">Your fictional response</label><textarea id="response" placeholder="Write your reasoning here, or use paper or speech. This answer is never saved."></textarea><p id="attempt-error" class="notice" role="alert" hidden></p><label><input type="checkbox" id="paper-attempt"> I completed a response on paper or by speaking.</label><div class="actions">'+(AI_ADAPTER&&AI_ADAPTER.coach_practice?'<button type="button" class="secondary" id="ai-hint">Get a practice coaching hint</button>':'')+'<button type="button" id="finish-attempt">Finish attempt & check feedback</button><button type="button" class="secondary" id="close-task">Close task</button></div><div id="ai-hint-body"></div><div id="feedback-area" hidden></div></div>';
      $('finish-attempt').onclick=finishAttempt;$('close-task').onclick=closeTask;if($('ai-hint'))$('ai-hint').onclick=aiHint;U.focus('task-title');
    }catch(e){failLoading(e);}
  }
  async function aiHint(){
    const n=token;
    try{
      const box=$('ai-hint-body');box.innerHTML='<p class="muted">Asking for a coaching hint…</p>';
      // Send only what a coaching hint needs. Passing the whole evidence state
      // would hand a network-backed adapter every record, date and error tag in
      // this browser — far more than the learner asked to share.
      const cid=current.item.competencies[0];
      const recent=state.records.filter(r=>r.competency_id===cid).at(-1);
      const draft=await AI_ADAPTER.coach_practice({competency_id:cid,task:current.item.task,error_tags:recent?recent.error_tags:[]});
      // asDraft wraps the result as an ai-assisted-draft that counts as help; render
      // it through FeedbackView.draft which escapes the content. This is practice
      // help, never the learner's own answer, and it forces help_used on save.
      box.innerHTML=FV.draft(draft.content||'',draft.warnings);aiUsed=true;
    }catch(e){if(n===token)notice('A coaching hint could not be loaded.');}
  }
  async function finishAttempt(){
    if(!current||current.finished)return;
    if(!$('response').value.trim()&&!$('paper-attempt').checked){attemptError('Complete a response, or confirm you used paper or speech, before opening feedback.');$('response').setAttribute('aria-invalid','true');$('response').setAttribute('aria-errormessage','attempt-error');$('response').focus();return;}
    const attempt=current,n=token,item=attempt.item;$('finish-attempt').disabled=true;
    try{
      const response=await fetch('../assessor/feedback/'+encodeURIComponent(item.id)+'.json');if(!response.ok)throw new Error('Feedback could not load. Please retry.');const answer=await response.json();if(n!==token)return;
      persist(E.recordExposure(state,D,item.id,attempt.attemptId,today()));attempt.finished=true;$('response').readOnly=true;$('response').removeAttribute('aria-invalid');clearAttemptError();$('paper-attempt').disabled=true;
      $('feedback-area').hidden=false;
      const modeLabel=item.mode==='knowledge'?'a knowledge check':item.mode==='adaptation'?'a situation that changes as you work':'a fresh situation';
      const errorControls=item.competencies.map((cid,n)=>'<h3>'+esc(skillName(cid))+'</h3>'+U.errors(D.skills.competencies.find(c=>c.id===cid).error_tags,D,'error-'+n,cid)).join('');
      $('feedback-area').innerHTML='<div class="materials feedback"><h3 id="feedback-title">Compare with your original answer</h3><p>'+esc(answer.solution)+'</p><p>'+esc(answer.explanation)+'</p></div>'+
        '<p>Judge <strong>your own original answer</strong>, not this reference. Reading it now is useful practice; it does not change this attempt. Self-reviewed evidence is not independently verified.</p>'+
        // An explainer only: it must not render a second copy of the rubric,
        // which would duplicate every judge-N id and put hidden controls ahead
        // of the real ones.
        '<details><summary>What am I being judged on, and what counts as help?</summary>'+
        '<ul class="critlist">'+item.scoring.map(s=>'<li>'+esc(s.criterion)+(s.essential?' <span class="pill">Essential</span>':'')+'</li>').join('')+'</ul>'+
        '<p class="muted">This was '+esc(modeLabel)+'. Answering without prompts, on material you had not seen, is what records independent evidence. Help you used is recorded honestly and never lowers a rating you earned — it simply describes the kind of practice it was.</p></details>'+
        U.rubric(item.scoring)+
        '<fieldset><legend>Solving help</legend><p class="muted">Practice with help is allowed and useful. Only answering on your own, on fresh material, counts as a demonstration.</p><label><input type="checkbox" id="help-used"> I used prompts, a checklist, a person or AI to solve the task.</label><label><input type="checkbox" id="solution-before" '+(attempt.known?'checked disabled':'')+'> I knew these materials or answers before this attempt.</label></fieldset>'+
        U.supports('attempt-access')+errorControls+
        '<p id="derived-result" role="status" aria-live="polite">Choose a judgement for every criterion to see the result.</p>'+(current.sim?SV.debrief(current.sim):'')+'<button type="button" id="save-attempt">Save evidence & find next task</button>';
      $('save-attempt').disabled=true;$('feedback-area').addEventListener('change',previewOutcome);$('save-attempt').onclick=saveAttempt;U.focus('feedback-title');
    }catch(e){if(n===token){$('finish-attempt').disabled=false;const msg=e.message.includes('Feedback could not load')?e.message:'Feedback could not load. Please retry. If the problem persists, ask an assessor to check the materials.';attemptError(msg);$('finish-attempt').focus();}}
  }
  function attemptInput(){
    const box=$('feedback-area'),errorsBy={};current.item.competencies.forEach(cid=>errorsBy[cid]=[...box.querySelectorAll('[data-error]:checked')].filter(c=>c.dataset.errorCid===cid).map(c=>c.dataset.error));
    // AI assistance is always solving help: it can never become independent
    // evidence. helpIfAIUsed() sets help_used and tags the record as ai_assisted
    // when an AI draft was used during this attempt; with no adapter the call is
    // a pass-through and behaviour is unchanged.
    return AIBoundary.helpIfAIUsed({attempt_id:current.attemptId,phase:current.phase,criteria_judgements:U.judgements(box),help_used:$('help-used').checked,solution_seen:current.known||$('solution-before').checked,access_supports:U.chosenSupports(box),errors_by_competency:errorsBy},aiUsed);
  }
  function previewOutcome(){
    const allJudged = ![...$('feedback-area').querySelectorAll('[data-criterion]')].some(c=>!c.value);
    $('save-attempt').disabled = !allJudged;
    if(!allJudged) return;
    try{const input=attemptInput(),rows=current.item.competencies.map(cid=>{const scoring=E.rubric(current.item,cid),judgements=input.criteria_judgements.filter(j=>scoring.some(s=>s.id===j.criterion_id)),outcome=E.deriveOutcome(scoring,judgements,input.help_used,input.solution_seen,input.errors_by_competency[cid]);return skillName(cid)+': '+U.statuses[outcome]+' · self-reviewed';});$('derived-result').textContent=rows.join('. ');}catch(e){notice(e.message);}
  }
  function saveAttempt(){
    try{
      const input=attemptInput();
      const before=state;
      const next=E.recordAttempt(state,D,current.item.id,input,today());
      // Build the post-attempt feedback from the judgements the learner just made,
      // so it names the case, the criterion and the skill they actually affected.
      // Read the phase off the records that were just written, not off the
      // schedule. Inferring it from next_review once told a learner "this was a
      // later check" for an attempt the engine actually recorded as practice,
      // because the offered item had already been seen.
      const wasRetention=next.records.slice(before.records.length).some(r=>r.phase==='retention');
      const rows=current.item.competencies.map(cid=>{
        const comp=D.skills.competencies.find(c=>c.id===cid);
        const scoring=E.rubric(current.item,cid);
        const judgements=input.criteria_judgements.filter(j=>scoring.some(s=>s.id===j.criterion_id));
        const map={};judgements.forEach(j=>map[j.criterion_id]=j.judgement);
        const outcome=E.deriveOutcome(scoring,judgements,input.help_used,input.solution_seen,input.errors_by_competency[cid]);
        return {cid:cid,title:skillName(cid),comp,scoring,judgements:map,error_tags:input.errors_by_competency[cid]||[],outcome};
      });
      persist(next);
      navigate('today');location.hash='today';
      const rm=Roadmap.roadmap(next,D,today());
      // Match the expected date by competency id. Matching on the display title
      // was ambiguous: "Budget and essential costs" is a prefix of "Budget and
      // essential costs · knowledge check", so an attempt on the independent
      // sibling also matched the foundation capability and could show the
      // earlier of the two dates as the learner's next fresh check.
      const nextReview=rm.capabilities.filter(c=>c.next_review&&rows.some(r=>r.cid===c.id)).map(c=>c.next_review).sort()[0];
      const retentionContext=wasRetention
        ? '<p class="fb__context">This was a later check — a new situation to confirm the skill stuck since your last demonstration.</p>'
        : current.phase === 'diagnostic'
        ? '<p class="fb__context">This was a first-look diagnostic. It narrows what to focus on but does not award evidence by itself.</p>'
        : '';
      $('today-content').insertAdjacentHTML('afterbegin','<div class="card feedback-summary">'+
        retentionContext+FV.perCompetency(rows,errorLabelMap())+FV.errorGuidance(rows,errorLabelMap(),answer)+FV.commonPitfalls(rows,errorLabelMap(),answer)+FV.nextPractice(rm.next)+FV.reassessment(nextReview,wasRetention&&rows.every(r=>r.outcome==='demonstrated'))+
        '<p class="muted">Saved as self-reviewed evidence. Your roadmap and milestones have updated.</p></div>');
      notice('Evidence saved. Your roadmap and milestones have updated.');
    }catch(e){notice(e.message);}
  }
  async function launchSimulation(simId){
    const sim=(D.simulations&&D.simulations.simulations||[]).find(s=>s.id===simId);if(!sim)return;
    const n=++token;current=null;showLoading();
    try{
      const item=await load.item(sim.capstone);if(n!==token||!E.eligible(item,state.locality))return;
      const known=E.seen(state,item,D),missing=item.prerequisites.filter(c=>E.summary(state,c,D).status!=='demonstrated');
      current={item,known,sim,stage:0,finished:false,attemptId:'a-'+Date.now()+'-'+state.exposures.length,phase:known?'practice':(!state.records.length||missing.length)?'diagnostic':undefined};aiUsed=false;
      $('workspace').hidden=false;
      $('workspace').innerHTML=SV.intro(sim,item);
      $('sim-begin').onclick=()=>{current.stage=0;$('workspace').innerHTML=SV.stage(sim,0);bindSim(sim,item);U.focus('task-title');};
      $('close-task').onclick=closeTask;U.focus('task-title');
    }catch(e){failLoading(e);}
  }
  function bindSim(sim,item){
    // Each stage re-renders the workspace, which discards handlers attached to
    // the previous close button. Re-bind close here (and on every re-render) so
    // "Not now" works on every stage, not just the intro and write-up.
    if($('close-task'))$('close-task').onclick=closeTask;
    const next=$('sim-next'),back=$('sim-back');
    if(back)back.onclick=()=>{current.stage--;$('workspace').innerHTML=SV.stage(sim,current.stage);bindSim(sim,item);U.focus('task-title');};
    if(next)next.onclick=()=>{
      if(current.stage<sim.stages.length-1){current.stage++;$('workspace').innerHTML=SV.stage(sim,current.stage);bindSim(sim,item);U.focus('task-title');}
      else{$('workspace').innerHTML=SV.writeUp(sim,item,renderMaterials(item));$('finish-attempt').onclick=finishAttempt;$('close-task').onclick=closeTask;offerAIHint();U.focus('task-title');}
    };
  }
  function offerAIHint(){
    // Inserts the coaching-hint button only when a conforming adapter exposes
    // coach_practice. No adapter -> no button -> the shipped product is changed
    // nowhere. The view never knows about the adapter; it always renders the
    // placeholder, and the draft is drawn through FeedbackView.draft (escaped).
    if(!AI_ADAPTER||!AI_ADAPTER.coach_practice)return;
    const actions=$('workspace').querySelector('.actions');if(!actions)return;
    const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.id='ai-hint';btn.textContent='Get a practice coaching hint';
    actions.insertBefore(btn,actions.firstChild);
    btn.onclick=aiHint;
  }
  function startOnboarding(goalId){
    const goal=D.goals.goals.find(g=>g.id===goalId);if(!goal)return;
    // Replace any previous step. Inserting again would duplicate every id in
    // the block (#onboard-form, each option, #onboard-error), leaving an
    // unreachable second form in the document.
    const host=$('today-content');
    host.querySelector('#onboard-step')?.remove();
    const step=document.createElement('div');
    step.className='card onboard';step.id='onboard-step';
    step.innerHTML=OV.situation(goal)+'<p class="blocker__ask">What is holding you back?</p>'+OV.blockers()+OV.questions(goal,null)+'<div id="onboard-error"></div>';
    step.querySelectorAll('[data-blocker]').forEach(b=>b.onclick=()=>{
      step.querySelectorAll('.blocker').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
      const host=step.querySelector('.blocker__payoff');if(host)host.remove();
      b.insertAdjacentHTML('afterend',OV.blockerPayoff(b.dataset.blocker));
    });
    host.insertAdjacentElement('afterbegin',step);
    const form=$('onboard-form');if(form)form.onsubmit=e=>{e.preventDefault();applyOnboarding(goalId,form);};
    // Move focus into the new step so a keyboard or screen-reader user is taken
    // to it instead of being left on the button they just pressed.
    const first=step.querySelector('input,button,select,textarea');
    if(first)first.focus();else U.focus('onboard-step');
    step.scrollIntoView({block:'start'});
  }
  function applyOnboarding(goalId,form){
    const answers={};new FormData(form).forEach((v,k)=>answers[k]=v);
    const plan=Roadmap.onboarding(D,goalId,answers);
    if(!plan){notice('That goal is not available.');return;}
    // Setting pathway + goal competencies is an evidence-free, validated state
    // change. It cannot create or alter evidence; it only focuses the engine's
    // existing recommendation logic.
    const next={...state,pathway:plan.pathway,goal_competencies:plan.goal_competencies};
    const errors=E.validateState(next,D,today());
    if(errors.length){$('onboard-error').textContent='That selection could not be applied: '+errors[0];return;}
    persist(next);
    // Show the learning sequence from the goal, then provide a direct path
    // to start the first task immediately, or go to the roadmap to explore.
    const onboardStep=$('today-content').querySelector('#onboard-step');
    if(onboardStep){
      const rec=E.recommend(next,D,today());
      onboardStep.innerHTML=OV.situation(plan.goal)+'<p>Your next steps, in order:</p>'+OV.sequence(plan)+(rec.item?'<div class="actions"><button type="button" data-task="'+esc(rec.item.id)+'" id="start-journey">'+(rec.kind==='retention'?'Start the later check':'Start your first task')+'</button><button type="button" class="secondary" id="view-roadmap">See your full roadmap</button></div>':'<div class="actions"><button type="button" id="view-roadmap">Go to your roadmap</button></div>');
      const goBtn=$('view-roadmap');if(goBtn)goBtn.onclick=()=>{navigate('roadmap');location.hash='roadmap';};
      const startBtn=$('start-journey');if(startBtn){if(rec.item){startBtn.onclick=()=>{closeTask();startTask(rec.item.id);};}else{startBtn.style.display='none';}}
      U.focus(rec.item?'start-journey':'view-roadmap');
    }else{navigate('roadmap');location.hash='roadmap';}
    notice('Your pathway and focus skills are set. Start with the highlighted next step.');
  }
  async function importEvidence(input){try{const file=input.files[0];if(!file)return;if(file.size>8000000)throw new Error('Evidence file is too large');const next=E.migrateState(JSON.parse(await file.text()),D,today());if(hasEvidence()&&!confirm('Replace this learner’s current evidence with the selected file? This cannot be undone. Download a backup first if you are unsure.'))return;closeTask();assessor.cancel();blocked=false;persist(next);notice('Valid educational evidence imported. Review labels are local claims, not authenticated certificates.');}catch(e){notice('Import refused: '+e.message);}finally{input.value='';}}
  $('domain-filter').innerHTML='<option value="all">All skill areas</option>'+D.index.domains.map(d=>'<option value="'+esc(d.id)+'">'+esc(d.title)+'</option>').join('');
  $('domain-filter').onchange=renderPractice;$('practice-filter').onchange=renderPractice;$('practice-search').oninput=renderPractice;
  $('goal').innerHTML+='<optgroup label="Skills">'+D.skills.competencies.filter(c=>c.mode==='independent').map(c=>'<option value="'+c.id+'">'+esc(skillName(c.id))+'</option>').join('')+'</optgroup>';
  $('goal').onchange=()=>persist({...state,goal_competencies:$('goal').value?[$('goal').value]:[]});
  $('locality').onchange=()=>{const next={...state,locality:$('locality').value},errors=E.validateState(next,D,today());if(errors.length){$('locality').value=state.locality;notice('Historical evidence uses nation-specific guidance. Download a copy and begin a separate profile to change locality.');}else{closeTask();persist(next);}};
  $('import-state').onchange=()=>importEvidence($('import-state'));$('import-state-button').onclick=()=>$('import-state').click();$('assessor-import').onchange=()=>importEvidence($('assessor-import'));
  $('export-state').onclick=()=>{try{markBackedUp();render();}catch{}if(blocked){try{const original=localStorage.getItem(evidenceKey());if(original){downloadText('life-skills-original-needs-repair.json',original);notice('Backup downloaded.');return;}}catch{notice('The original storage could not be downloaded.');return;}}download('life-skills-evidence-'+profileId+'.json',state);notice('Backup downloaded.');};
  // Passphrase-encrypted backup: the same evidence wrapped by CryptoBackup
  // (AES-GCM-256, PBKDF2-SHA256) so the file is opaque without the
  // passphrase. The passphrase never enters storage, state or telemetry —
  // it lives only in these inputs, which are cleared after a successful
  // export or import. A forgotten passphrase cannot be recovered.
  $('export-encrypted').onclick=async()=>{
    const p=$('backup-passphrase').value,q=$('backup-passphrase-confirm').value;
    if(p!==q){notice('The two passphrases do not match.');$('backup-passphrase-confirm').focus();return;}
    try{
      const envelope=await CryptoBackup.encryptJson(JSON.stringify(state),p);
      try{markBackedUp();render();}catch{}
      downloadText('life-skills-evidence-'+profileId+'.encrypted.json',JSON.stringify(envelope,null,2)+'\n');
      $('backup-passphrase').value='';$('backup-passphrase-confirm').value='';
      notice('Encrypted backup downloaded. Keep the passphrase somewhere safe.');
    }catch(e){notice(e.message);}
  };
  $('import-encrypted').onclick=async()=>{
    try{
      const file=$('encrypted-import').files[0];if(!file){notice('Choose an encrypted backup file first.');return;}
      if(file.size>8000000)throw new Error('Evidence file is too large');
      const plain=await CryptoBackup.decryptJson(await file.text(),$('decrypt-passphrase').value);
      const next=E.migrateState(JSON.parse(plain),D,today());closeTask();assessor.cancel();blocked=false;persist(next);
      $('decrypt-passphrase').value='';$('encrypted-import').value='';
      notice('Encrypted evidence imported. Review labels are local claims, not authenticated certificates.');
    }catch(e){notice(e.message==='Wrong passphrase or damaged file.'?'Import refused: wrong passphrase or damaged file.':'Import refused: '+e.message);}
  };
  $('export-evaluation').onclick=()=>download('life-skills-evaluation.json',{schema_version:2,locality:state.locality,pathway:state.pathway,results:E.evaluate(state,D),note:'Descriptive educational evidence, not a causal effectiveness study.'});
  $('reset-state').onclick=()=>{if(confirm('Clear this browser’s evidence? Download a backup first.')){blocked=false;persist(E.emptyState(state.locality,state.pathway));navigate('today');notice('Evidence cleared from this browser.');}};
  $('profile-switch').onchange=()=>{try{LearnerProfiles.switchTo(profilesBackend,$('profile-switch').value);profileId=LearnerProfiles.currentId(profilesBackend);closeTask();assessor.cancel();loadProfileState();notice('Switched learner. The evidence shown is theirs alone.');}catch(e){notice(e.message);render();}};
  $('profile-add').onclick=()=>{try{profileId=LearnerProfiles.create(profilesBackend,$('profile-new').value);$('profile-new').value='';closeTask();assessor.cancel();loadProfileState();notice('New learner added. This browser now keeps their evidence separately.');}catch(e){notice(e.message);}};
  $('profile-rename-save').onclick=()=>{try{LearnerProfiles.rename(profilesBackend,profileId,$('profile-rename').value);render();notice('Learner renamed.');}catch(e){notice(e.message);}};
  $('profile-remove').onclick=()=>{
    let list=[];try{list=LearnerProfiles.list(profilesBackend);}catch(e){notice(e.message);return;}
    const target=list.find(p=>p.id===profileId),others=list.filter(p=>p.id!==profileId);
    if(!others.length){notice('Keep at least one learner on this browser.');return;}
    if(!confirm('Remove '+(target?target.name:'this learner')+' and delete only their evidence on this browser? Download a backup first.'))return;
    try{
      LearnerProfiles.switchTo(profilesBackend,others[0].id);
      LearnerProfiles.remove(profilesBackend,target.id);
      // The store removes only the evidence slot. Tool drafts and the backup
      // reminder stamp are also per-profile; leaving them would hand a new
      // learner with the same name another learner's private draft and state.
      for(const key of [T.storageKey(target.id),'life-essential-skills-backup::'+target.id]){
        try{localStorage.removeItem(key);}catch{}
      }
      profileId=LearnerProfiles.currentId(profilesBackend);closeTask();assessor.cancel();loadProfileState();notice('Learner removed. Everyone else’s evidence is untouched.');
    }catch(e){notice(e.message);render();}
  };
  // Tool drafts autosave per keystroke into the active profile's slot; the
  // budget result panel updates live while review warnings refresh on
  // navigation, so typing never loses focus to a re-render.
  if($('budget-tool')){
    $('budget-tool').addEventListener('input',()=>{readToolsFromDom();saveTools();$('budget-result').innerHTML=T.budgetResult(toolsDraft.budget);});
    $('review-tool').addEventListener('input',()=>{readToolsFromDom();saveTools();});
    $('decision-tool').addEventListener('input',()=>{readToolsFromDom();saveTools();$('decision-result').innerHTML=T.decisionResult(toolsDraft.decision);});
    $('decision-tool').addEventListener('change',()=>{readToolsFromDom();saveTools();$('decision-result').innerHTML=T.decisionResult(toolsDraft.decision);});
    $('budget-download').onclick=()=>downloadText('budget-plan-'+profileId+'.md',T.budgetMarkdown(toolsDraft.budget),'text/markdown');
    $('budget-print').onclick=()=>{document.body.classList.add('printing-budget');const done=()=>{document.body.classList.remove('printing-budget');window.removeEventListener('afterprint',done);};window.addEventListener('afterprint',done);window.print();};
    $('budget-clear').onclick=()=>{if(confirm('Clear this budget draft? This cannot be undone.')){toolsDraft.budget=T.emptyBudget();saveTools();delete $('budget-tool').dataset.built;renderTools(true);notice('Budget draft cleared.');}};
    $('review-download').onclick=()=>downloadText('weekly-review-'+profileId+'.md',T.reviewMarkdown(toolsDraft.review),'text/markdown');
    $('decision-download').onclick=()=>downloadText('decision-'+profileId+'.md',T.decisionMarkdown(toolsDraft.decision),'text/markdown');
    $('decision-clear').onclick=()=>{if(confirm('Clear this decision draft? This cannot be undone.')){toolsDraft.decision=T.emptyDecision();saveTools();delete $('budget-tool').dataset.built;renderTools(true);notice('Decision draft cleared.');}};
    $('review-clear').onclick=()=>{if(confirm('Clear this review draft? This cannot be undone.')){toolsDraft.review=T.emptyReview();saveTools();delete $('budget-tool').dataset.built;renderTools(true);notice('Review draft cleared.');}};
  }
  document.addEventListener('click',event=>{const b=event.target.closest('[data-task],[data-sim],[data-goal],[data-learn],[data-pathway]');if(!b)return;if(b.tagName==='A')event.preventDefault();if(b.dataset.task)startTask(b.dataset.task);if(b.dataset.sim)launchSimulation(b.dataset.sim);if(b.dataset.goal)startOnboarding(b.dataset.goal);if(b.dataset.learn)showLesson(b.dataset.learn);if(b.dataset.pathway){persist({...state,pathway:b.dataset.pathway});notice('Pathway changed. Today now uses your chosen direction.');}});
  window.addEventListener('hashchange',()=>navigate(location.hash.slice(1)));navigate(location.hash.slice(1),false);
})();
