/* ضع رابط Supabase ومفتاح anon هنا بعد إعداد الجداول وسياسات RLS.
   لا تضع service_role في المتصفح. الجداول: users(full_name,age,created_at),
   suggestions(full_name,type,message), lessons(title,teacher_id,hijri_month,hijri_day,week,video_url,summary). */
const SUPABASE_URL = "https://kdcsqpeoxweglofnxwii.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_FO6NbKsMWvqYy-7PpXUHpA_3RR3Wzp6";
const K = {
  user:"rafiq.user.v1", theme:"rafiq.theme.v1", done:"rafiq.done.v1", counts:"rafiq.adhkar.v1",
  reflections:"rafiq.reflections.v1", suggestions:"rafiq.suggestions.v1", lessons:"rafiq.lessons.v1",
  customAdhkar:"rafiq.customAdhkar.v1", daily:"rafiq.dailyContent.v1", weeks:"rafiq.openedWeeks.v1",
  teacher:"rafiq.selectedTeacher.v1", watched:"rafiq.watched.v1", khatma:"rafiq.khatma.v1",
  quranPage:"rafiq.quranPage.v1", quranPlan:"rafiq.quranPlan.v1", quranCurrentPage:"rafiq.quranCurrentPage.v1", quranStartInitialized:"rafiq.quranStartInitialized.v1",
  fasting:"rafiq.fastDays.v1", city:"rafiq.city.v1", localUsers:"rafiq.localUsers.v1", prayerLogs:"rafiq.prayerLogs.v1",
  deletedLessons:"rafiq.deletedLessons.v1", lessonWeek:"rafiq.lessonWeek.v1",
  lessonDay:"rafiq.lessonDay.v2", afterPrayer:"rafiq.afterPrayer.v1"
};
const D = window.RAFIQ_DATA;
const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const MONTHS = ["محرم","صفر","ربيع الأول","ربيع الآخر","جمادى الأولى","جمادى الآخرة","رجب","شعبان","رمضان","شوال","ذو القعدة","ذو الحجة"];
const MONTH_EN = {7:"Rajab",8:"Sha'ban",9:"Ramadan"};
const TASK_SCHEDULE = {"adhkar-morning":300,quran:420,deed:600,lesson:720,"adhkar-after-prayer":780,"adhkar-evening":1020,"adhkar-sleep":1320};
const PRAYERS = [["Fajr","الفجر"],["Sunrise","الشروق"],["Dhuhr","الظهر"],["Asr","العصر"],["Maghrib","المغرب"],["Isha","العشاء"]];
let db = null, adminUser = null, adhkarTab = "morning", prayerList = [], ytPromise = null, installPrompt = null, lastTimeAdhkarCategory = null, lastTimePrayerStatusKey = null, prayerReminderStatus = "", prayerReminderTimer = null;
let quranPlanRequest = 0, surahRequest = 0, surahAudioRequest = 0, dailyPageRequest = 0, tafsirRequest = 0, dailyAudioRequest = 0, dailyAudioLoading = false, dailyAudioContext = null, dailyAudioSources = [], dailyAudioBufferController = null, dailyAudioWebPlayback = false;
let dailyPageAyahs = [], dailyPageLoadedNumber = 0, dailyAudioPages = [], dailyAudioPlaylist = [], dailyAudioIndex = 0;

function get(key, fallback) { try { const v=localStorage.getItem(key); return v===null?fallback:JSON.parse(v); } catch(e) { console.error("تعذر قراءة التخزين المحلي",key,e); return fallback; } }
function put(key,value) { try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch(e) { console.error("تعذر الحفظ",key,e); toast("تعذر الحفظ على هذا الجهاز. تحقق من مساحة التخزين."); return false; } }
function esc(value) { return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function toast(text,kind="") { const node=document.createElement("div"); node.className=`toast ${kind}`; node.textContent=text; $("#toastRegion").append(node); setTimeout(()=>node.remove(),4800); }
function profile(){return get(K.user,null)}
function firstName(){return profile()?.name?.trim().split(/\s+/)[0]||"رفيق الخير"}
function name(){return profile()?.name||"رفيق الخير"}
function dateKey(date=new Date()){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`}
function hijri(date=new Date()) {
  try { const p=Object.fromEntries(new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn",{day:"numeric",month:"numeric",year:"numeric"}).formatToParts(date).map(x=>[x.type,x.value])); return {day:+p.day,month:+p.month,year:+p.year}; }
  catch(e){console.error("التقويم الهجري غير مدعوم",e);return null}
}
function hijriKey(){const h=hijri();return h?`${h.year}-${h.month}-${h.day}`:dateKey()}
function hName(n){return MONTHS[(n-1+12)%12]}
function studyWeek(day){return day<=10?1:day<=17?2:day<=24?3:4}
function weekRange(week){return week===1?[3,10]:week===2?[11,17]:week===3?[18,24]:[25,30]}
function normalizedMonth(m){const s=String(m||"").toLowerCase();return s.includes("ramadan")||s.includes("رمضان")?"ramadan":s.includes("sha")||s.includes("شعبان")?"shaban":s.includes("rajab")||s.includes("رجب")?"rajab":s}
function monthLabel(m){const x=normalizedMonth(m);return x==="rajab"?"رجب":x==="shaban"?"شعبان":x==="ramadan"?"رمضان":m}
function currentTasks(){return [
  ["adhkar-morning","أذكار الصباح","adhkar"],["adhkar-evening","أذكار المساء","adhkar"],["adhkar-sleep","أذكار ما قبل النوم","adhkar"],["adhkar-after-prayer","أذكار بعد الصلاة","adhkar"],
  ["quran","الورد القرآني اليومي","quran"],["deed","تحدّي العمل الصالح","home"],["lesson","درس اليوم","lessons"]
].sort((a,b)=>TASK_SCHEDULE[a[0]]-TASK_SCHEDULE[b[0]])}
function currentPrayerInfo(date=new Date()){
 const minute=date.getHours()*60+date.getMinutes(),prayers=prayerList.filter(item=>item.name!=="الشروق"&&Number.isFinite(item.min));
 let active=null;
 if(prayers.length){
  active=prayers.filter(item=>item.min<=minute).pop()||prayers[prayers.length-1]
 }else{
  const slots=[["fajr","الفجر",300],["dhuhr","الظهر",720],["asr","العصر",900],["maghrib","المغرب",1080],["isha","العشاء",1200]];
  const selected=slots.filter(([, ,time])=>time<=minute).pop()||slots[slots.length-1];
  return {key:selected[0],name:selected[1]}
 }
 const keys={"الفجر":"fajr","الظهر":"dhuhr","العصر":"asr","المغرب":"maghrib","العشاء":"isha"};
 return {key:keys[active.name]||"isha",name:active.name}
}
function currentAdhkarCategory(prayer=currentPrayerInfo()){
 return ({fajr:"morning",dhuhr:"after-prayer",asr:"evening",maghrib:"after-prayer",isha:"sleep"})[prayer.key]||"morning"
}
function adhkarCategoryLabel(category){
 return ({morning:"أذكار الصباح",evening:"أذكار المساء",sleep:"أذكار ما قبل النوم","after-prayer":"أذكار ما بعد الصلاة"})[category]||"أذكاري"
}
function currentAdhkarItems(category,prayer){
 return [...D.adhkar,...get(K.customAdhkar,[])].filter(item=>item.category===category&&(!item.prayersOnly||item.prayersOnly.includes(prayer)))
}
function updateTimeCompanion(){
 const prayer=currentPrayerInfo(),category=currentAdhkarCategory(prayer),items=currentAdhkarItems(category,prayer.key),counts=get(K.counts,{}),label=adhkarCategoryLabel(category);
 const incomplete=items.filter(item=>{
  const target=item.countsByPrayer?.[prayer.key]||item.count,key=`${dateKey()}-${category==="after-prayer"?`${prayer.key}-`:""}${item.id}`;
  return (counts[key]||0)<target
 });
 $("#timeAdhkarTag").textContent=label;
 $("#timeAdhkarTitle").textContent=category==="after-prayer"?`${label} · ${prayer.name}`:label;
 $("#timeAdhkarPreview").textContent=incomplete.slice(0,2).map(item=>item.text).join(" · ")||(items.length?"أتممت أذكار هذا الوقت، تقبّل الله منك.":"افتح أذكارك لمتابعة ما يناسب هذا الوقت.");
 $("#openTimeAdhkar").textContent=`افتح ${label} ←`;
 const statusKey=`${dateKey()}-${prayer.key}`;
 if(statusKey!==lastTimePrayerStatusKey){lastTimePrayerStatusKey=statusKey;prayerReminderStatus=""}
 const logged=prayerLogged(prayer.key);
 $("#timePrayerLabel").textContent=`صلاة ${prayer.name}`;
 $("#timePrayerQuestion").textContent=`هل أديت صلاة ${prayer.name}؟`;
 $("#logCurrentPrayer").disabled=logged;
 $("#logCurrentPrayer").classList.toggle("is-complete",logged);
 $("#logCurrentPrayer").textContent=logged?"تم تسجيلها":"نعم، أديتها";
 $("#timePrayerStatus").textContent=logged?`سجّلت أداء صلاة ${prayer.name} اليوم، تقبّل الله.`:prayerReminderStatus;
 if(category!==lastTimeAdhkarCategory){
  lastTimeAdhkarCategory=category;
  if($("#page-adhkar")?.classList.contains("active")&&adhkarTab!==category){
   adhkarTab=category;
   if(category==="after-prayer"){put(K.afterPrayer,prayer.key);$("#afterPrayerSelect").value=prayer.key}
   renderAdhkar()
  }
 }
}
function done(id){return !!(get(K.done,{})[dateKey()]||{})[id]}
function prayerLogged(key){return !!(get(K.prayerLogs,{})[dateKey()]||{})[key]}
function complete(id,message){const all=get(K.done,{});all[dateKey()]??={};all[dateKey()][id]=true;put(K.done,all);updateProgress();notifyContent();if(message)toast(message,"success")}
function updateProfile(){const p=profile();$("#profileName").textContent=p?.name||"زائرنا الكريم";$(".profile-avatar").textContent=p?.name?.[0]||"م";$("#welcomeLine").textContent=p?`أهلاً بك يا ${firstName()}، كل خطوةٍ صادقة تقرّبك إلى الله.`:"أهلاً بك في رحلةٍ تقرّبك إلى الله، خطوةً بعد خطوة.";$("#achievementWelcome").textContent=p?`هذه خطواتك المباركة يا ${firstName()}.`:"اجعل القليل دائماً خيراً من المنقطع."}
function dailyContent(){const o=get(K.daily,{}),n=Math.floor((Date.now()-new Date(new Date().getFullYear(),0,0))/86400000);return {verse:{...D.dailyReminders[n%D.dailyReminders.length],...(o.verse||{})},deed:{...D.deeds[n%D.deeds.length],...(o.deed||{})}}}
function updateDaily(){const {verse,deed}=dailyContent();$("#dailyVerse").textContent=`﴿ ${verse.text} ﴾`;$("#verseSource").textContent=verse.source;$("#verseExplanation").textContent=verse.explanation;$("#goodDeedTitle").textContent=deed.title;$("#goodDeedDescription").textContent=deed.description;$("#goodDeedButton").classList.toggle("is-complete",done("deed"));$("#goodDeedButtonText").textContent=done("deed")?"تمّ بحمد الله":"أتممت العمل"}
function updateDates(){
  const h=hijri(),now=new Date();$("#gregorianDate").textContent=new Intl.DateTimeFormat("ar-EG",{dateStyle:"long"}).format(now);
  if(h){$("#hijriDate").textContent=`${h.day} ${hName(h.month)} ${h.year} هـ`;$("#lessonMonthTitle").textContent=`${hName(h.month)} ${h.year} هـ`;$("#lessonWeekMessage").textContent=`الأسبوع ${studyWeek(h.day)} · ${MONTH_EN[h.month]||"رحلتك الإيمانية"}`;
    $$(".journey-step").forEach((el,i)=>el.classList.toggle("current",i===(h.month===7?0:h.month===8?1:h.month===9?2:0)));
  } else $("#hijriDate").textContent="التاريخ الهجري غير متاح";
  let countdown=null;for(let i=0;i<371;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i),x=hijri(d);if(x?.month===9&&x.day===1){countdown=i;break}}
  $("#ramadanCountdown").textContent=countdown===null?"—":countdown===0?"اليوم":`${countdown} يوم`;
  $("#countdownCaption").textContent=h?.month===9?"رمضان كريم، تقبّل الله طاعتك":"يوم حتى بداية الشهر المبارك تقريباً";
}
function setTheme(){const light=!document.body.classList.contains("light-mode");document.body.classList.toggle("light-mode",light);put(K.theme,light?"light":"dark");$("#themeIcon").textContent=light?"☾":"☼"}
function nav(page){const el=$(`#page-${page}`);if(!el)return;$$(".page").forEach(x=>x.classList.toggle("active",x===el));$$("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));window.scrollTo({top:0,behavior:"smooth"});if(page==="lessons")renderLessons();if(page==="adhkar"){adhkarTab=currentAdhkarCategory();if(adhkarTab==="after-prayer"){put(K.afterPrayer,currentPrayerInfo().key);$("#afterPrayerSelect").value=currentPrayerInfo().key}renderAdhkar()}if(page==="quran")updateQuranPortion();if(page==="reflection")renderReflection();if(page==="achievements")updateProgress();if(page==="suggestions")renderSuggestions();if(page==="admin"&&!$("#adminDashboard").hidden&&adminUser)void refreshAdminDashboard()}
function renderTeachers(){ $("#scholarCards").innerHTML=D.teachers.map(t=>`<article class="scholar-card" data-teacher-card="${t.id}" role="button" tabindex="0"><img src="${esc(t.image)}" alt="${esc(t.name)}" loading="lazy"><div class="scholar-info"><h3>${esc(t.name)}</h3><p>${esc(t.role)}</p></div><span class="scholar-link">←</span></article>`).join("")}
function progressDays(){
  const today=new Date(),start=new Date(today.getFullYear(),today.getMonth(),today.getDate()-((today.getDay()+6)%7)),all=get(K.done,{});
  $("#weeklyProgress").innerHTML=Array.from({length:7},(_,i)=>{const d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i),row=all[dateKey(d)]||{},percent=Math.round(Object.values(row).filter(Boolean).length/currentTasks().length*100);return `<div class="day-progress ${percent===100?"done":""}"><span>${new Intl.DateTimeFormat("ar-EG",{weekday:"short"}).format(d)}</span><b>${percent}%</b></div>`}).join("")
}
function updateProgress(){
  autoUnlockWeek();
  const tasks=currentTasks(),finished=tasks.filter(t=>done(t[0])).length,pct=Math.round(finished/tasks.length*100);
  $("#progressRing")?.style.setProperty("--progress",`${pct}%`);if($("#progressPercent"))$("#progressPercent").textContent=`${pct}%`;
  if($("#completedCount"))$("#completedCount").textContent=finished;
  if($("#achievementTitle"))$("#achievementTitle").textContent=pct===100?"أتممت مهام اليوم، بارك الله فيك":pct?"أحسنت، واصل خطاك":"بداية مباركة";
  if($("#achievementCaption"))$("#achievementCaption").textContent=pct===100?`تقبّل الله منك يا ${firstName()}.`:"أكمل ما تيسر من مهامك، فكل خطوة خير.";
  if($("#todayTaskList"))$("#todayTaskList").innerHTML=tasks.map(t=>`<div class="task-row ${done(t[0])?"done":""}"><span class="task-status">${done(t[0])?"✓":""}</span><span>${esc(t[1])}</span><button class="text-button" data-go="${t[2]}" type="button">اذهب</button></div>`).join("");
  progressDays();updateDaily();updateQuranDone()
}
function autoUnlockWeek(){
  const h=hijri(),week=h?studyWeek(h.day):0,[start,end]=weekRange(week);
  if(!h||week===4||h.day!==end)return;
  const opened=new Set(get(K.weeks,[1]));
  if(opened.has(week+1))return;
  const all=get(K.done,{}),completeWeek=Array.from({length:end-start+1},(_,offset)=>{
    const date=new Date();date.setDate(date.getDate()-offset);
    const record=all[dateKey(date)]||{};
    return currentTasks().every(task=>Boolean(record[task[0]]));
  }).every(Boolean);
  if(completeWeek){opened.add(week+1);put(K.weeks,[...opened].sort((a,b)=>a-b));toast(`ما شاء الله، فُتح الأسبوع ${week+1} لثباتك على العمل.`,"success")}
}
function lessons(){
  const built=D.videos.flatMap(group=>{
    const teacher=D.teachers.find(t=>t.id===group.teacherId);
    const months=["Rajab",teacher.id==="mostafa"?"Ramadan":teacher.id==="ahmed"?"Sha'ban":"Sha'ban"];
    return months.flatMap(month=>group.urls.map((url,i)=>({id:`${teacher.id}-${normalizedMonth(month)}-${i+3}`,title:`رفيق القلب — اليوم ${i+3}`,teacherId:teacher.id,month,day:i+3,week:studyWeek(i+3),url,summary:"شاهد الدرس بقلب حاضر، ثم اختر فكرةً واحدة تحوّلها إلى عملٍ صالح في يومك.",points:["أنصت للمعنى قبل التفاصيل.","دوّن فائدةً في دفتر التدبر.","اختر تطبيقاً عملياً لهذا اليوم."]})))
  });
  const deleted=new Set(get(K.deletedLessons,[]));
  const rows=[...built,...get(K.lessons,[]),...get("rafiq.remoteLessons.v1",[])].filter(item=>!deleted.has(item.id)),unique=new Map();
  rows.forEach(item=>unique.set(`${item.teacherId}|${normalizedMonth(item.month)}|${item.day}`,item));
  return [...unique.values()]
}
function lessonTeachers(){return D.teachers}
function renderWeeks(current){
 const month=hijri()?.month||7;
 $("#weekStrip").innerHTML=Array.from({length:4},(_,i)=>{
  const n=i+1,open=get(K.weeks,[1]).includes(n),[lo,hi]=weekRange(n);
  return `<button type="button" class="week-button ${open?"open":"locked"} ${n===current?"selected":""}" data-week="${n}" ${open?"":"disabled"}><span class="week-index">${open?n:"⌑"}</span><span><strong>الأسبوع ${n}</strong><small>${lo}–${hi} ${esc(hName(month))}</small></span></button>`
 }).join("")
}
function renderLessons(){
  const h=hijri();if(!h){$("#dailyLesson").innerHTML='<div class="empty-message"><h2>تعذّر قراءة التاريخ الهجري</h2><p>تحقق من دعم المتصفح للتقويم الهجري.</p></div>';return}
  const currentWeek=studyWeek(h.day),storedWeek=Number(get(K.lessonWeek,currentWeek)),week=Math.max(currentWeek,Math.max(1,Math.min(4,storedWeek)));
  if(week!==storedWeek)put(K.lessonWeek,week);
  const [dayStart,dayEnd]=weekRange(week),availableStart=week===1?3:dayStart,weekDays=Array.from({length:dayEnd-dayStart+1},(_,i)=>dayStart+i),availableDays=weekDays.filter(day=>day>=availableStart),defaultDay=h.day>=availableStart&&h.day<=dayEnd?h.day:availableStart,storedDay=Number(get(K.lessonDay,defaultDay)),day=availableDays.includes(storedDay)?storedDay:defaultDay;
  if(day!==storedDay)put(K.lessonDay,day);
  renderWeeks(week);
  $("#weekStrip").querySelectorAll("[data-week]").forEach(button=>button.classList.toggle("selected",+button.dataset.week===week));
  $("#lessonMonthTitle").textContent=`${hName(h.month)} ${h.year} هـ`;
  $("#lessonWeekMessage").textContent=`الأسبوع ${week} · اختر يوماً من أيام الأسبوع المتاحة`;
  $("#lessonDaySelect").innerHTML=availableDays.length?availableDays.map(n=>`<option value="${n}" ${n===day?"selected":""}>اليوم ${n} · ${esc(hName(h.month))}</option>`).join(""):'<option value="">لا توجد أيام متبقية</option>';
  $("#lessonDaySelect").disabled=availableDays.length===0;
  const teachers=lessonTeachers(),previous=get(K.teacher,""),selected=teachers.some(t=>t.id===previous)?previous:(h.month===9?"mostafa":teachers[0]?.id);
  $("#teacherSelect").innerHTML=teachers.map(t=>`<option value="${t.id}" ${selected===t.id?"selected":""}>${esc(t.name)}</option>`).join("");$("#teacherSelect").disabled=teachers.length<2;
  if(!get(K.weeks,[1]).includes(week)){ $("#dailyLesson").innerHTML=`<div class="locked-message"><span class="lock-symbol">⌑</span><h2>هذا الأسبوع لم يُفتح بعد يا ${esc(firstName())}</h2><p>تُضاف الدروس أسبوعاً بأسبوع. يمكن للمشرف فتح الأسبوع ${week} من لوحة الإدارة.</p></div>`;return}
  if(!availableDays.length){$("#dailyLesson").innerHTML=`<div class="empty-message"><span class="lock-symbol">۞</span><h2>لا توجد أيام متاحة في هذا الأسبوع يا ${esc(firstName())}</h2><p>اختر أسبوعاً مفتوحاً لعرض دروسه.</p></div>`;return}
  const m=MONTH_EN[h.month]||"",l=lessons().find(x=>x.teacherId===selected&&Number(x.day)===day&&normalizedMonth(x.month)===normalizedMonth(m));
  if(!l){
    const reason=day===10?"الروابط الأصلية المتاحة تغطي الأيام ٣–٩ فقط؛ لم يُرسل رابط لليوم العاشر.":"لم يُضَف فيديو لهذا اليوم والداعية بعد. يمكن للمشرف إضافته من لوحة الإدارة.";
    $("#dailyLesson").innerHTML=`<div class="empty-message"><span class="lock-symbol">۞</span><h2>لا يوجد فيديو لهذا اليوم يا ${esc(firstName())}</h2><p>${esc(reason)}</p><p>اليوم المختار: ${day} ${esc(hName(h.month))} · ${esc(teachers.find(t=>t.id===selected)?.name||"")}</p></div>`;return
  }
  renderLesson(l)
}
function videoId(url){try{const u=new URL(url),host=u.hostname.replace(/^www\./,"").toLowerCase();let id="";if(host==="youtu.be")id=u.pathname.split("/").filter(Boolean)[0]||"";else if(["youtube.com","m.youtube.com","youtube-nocookie.com"].includes(host)){if(u.pathname==="/watch")id=u.searchParams.get("v")||"";else if(/^\/(embed|shorts|live)\//.test(u.pathname))id=u.pathname.split("/")[2]||""}return /^[\w-]{11}$/.test(id)?id:null}catch{return null}}
function loadYT(){if(window.YT?.Player)return Promise.resolve(window.YT);if(ytPromise)return ytPromise;ytPromise=new Promise((resolve,reject)=>{const old=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{if(old)old();resolve(window.YT)};const s=document.createElement("script");s.src="https://www.youtube.com/iframe_api";s.onerror=()=>reject(Error("تعذر تحميل مشغل الفيديو"));document.head.append(s)});return ytPromise}
function renderLesson(l){
  const t=D.teachers.find(x=>x.id===l.teacherId),id=videoId(l.url),key=`${dateKey()}-${l.id}`,saved=get(K.watched,{})[key]?.seconds||0;
  if(!id){$("#dailyLesson").innerHTML='<div class="empty-message"><h2>رابط الفيديو غير صالح</h2></div>';return}
  const fallback=`<a class="video-fallback ${location.protocol==="file:"?"visible":""}" href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer" title="فتح الفيديو على يوتيوب مباشرةً عند تعذّر تشغيله داخل الصفحة">فتح الفيديو مباشرةً (خيار احتياطي) ↗</a>`;
  const monthName=hName(hijri().month);
  const playerMarkup=location.protocol==="file:"
    ?`<div class="video-access-notice" role="status">يتطلب تضمين YouTube تشغيل الموقع عبر خادم محلي مثل Live Server؛ الفتح المباشر كملف لا يرسل عنوان الصفحة الذي يحتاجه المشغّل.</div>`
    :`<div class="video-frame"><iframe id="dailyFrame" title="${esc(l.title)}" src="https://www.youtube.com/embed/${id}?enablejsapi=1&origin=${encodeURIComponent(location.origin)}&widget_referrer=${encodeURIComponent(location.href)}&rel=0&playsinline=1" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="origin" allowfullscreen></iframe></div>`;
  $("#dailyLesson").innerHTML=`<article class="lesson-card glass-card"><header class="lesson-card-head"><div><span class="eyebrow">اليوم ${Number(l.day)} ${monthName} · درس الرحلة</span><h2>${esc(l.title)}</h2></div><div class="teacher-badge"><img src="${esc(t.image)}" alt=""><span>${esc(t.name)}</span></div></header>${playerMarkup}${fallback}<div class="lesson-details"><span class="eyebrow">خلاصة نافعة وتدرّج عملي</span><h3>خذ من الدرس خطوةً إلى يومك</h3><p>${esc(l.summary||"شاهد الدرس بقلب حاضر واكتب فائدةً واحدة.")}</p><ul>${(l.points||["أنصت للمعنى.","دوّن فائدة.","حوّلها إلى عمل."]).map(x=>`<li>${esc(x)}</li>`).join("")}</ul><div class="lesson-actions"><div class="watch-progress"><span id="watchText">مشاهدة فعلية: ${Math.floor(saved)} ثانية</span><div><i id="watchBar" style="width:${done("lesson")?100:0}%"></i></div></div><button id="lessonDone" class="complete-button ${done("lesson")?"is-complete":""}"><span class="check-mark">✓</span><span>${done("lesson")?"أُنجز الدرس":"تأكيد إتمام الدرس"}</span></button></div></div></article>`;
  const frame=$("#dailyFrame"),fallbackElement=$(".video-fallback");
  $("#lessonDone").onclick=()=>{if(!done("lesson"))complete("lesson",`تم إنجاز المهمة اليوم، بارك الله فيك يا ${firstName()}`);$("#lessonDone").classList.add("is-complete");$("#lessonDone").lastElementChild.textContent="أُنجز الدرس"};
  if(location.protocol==="file:")return;
  loadYT().then(YT => {
    if (!frame?.isConnected || $("#dailyFrame")!==frame) return;
    let seconds = Number(saved), duration = 0, previousTime = null, timer = null;
    const player = new YT.Player(frame, {
      events: {
        onReady: event => { duration = event.target.getDuration(); },
        onStateChange: event => {
          if (event.data === YT.PlayerState.PLAYING && !timer) {
            previousTime = event.target.getCurrentTime();
            timer = window.setInterval(() => {
              if (!frame.isConnected || $("#dailyFrame")!==frame) { window.clearInterval(timer); timer=null; return; }
              const now = event.target.getCurrentTime();
              const delta = Math.max(0, Math.min(1.5, now - (previousTime ?? now)));
              previousTime = now;
              if (!delta) return;
              seconds += delta;
              duration = event.target.getDuration() || duration;
              const watched = get(K.watched, {});
              watched[key] = { seconds };
              put(K.watched, watched);
              const percent = duration ? Math.min(100, Math.round(seconds / duration * 100)) : 0;
              $("#watchText").textContent = done("lesson") ? "تم إنجاز درس اليوم" : `مشاهدة فعلية: ${Math.floor(seconds)} ثانية (${percent}٪)`;
              $("#watchBar").style.width = `${percent}%`;
              if (duration && seconds >= duration * .5 && !done("lesson")) {
                complete("lesson", `تم إنجاز الدرس تلقائياً يا ${firstName()}، بارك الله فيك!`);
                $("#lessonDone").classList.add("is-complete");
                $("#lessonDone").lastElementChild.textContent = "أُنجز الدرس";
              }
            }, 1000);
          } else if (timer) {
            window.clearInterval(timer);
            timer = null;
            previousTime = null;
          }
        },
        onError: () => {
          if(!frame.isConnected || $("#dailyFrame")!==frame)return;
          fallbackElement?.classList.add("visible");
          toast("حظر YouTube تضمين هذا الفيديو. استخدم رابط المشاهدة المباشرة أسفل المشغل.");
        }
      }
    });
    void player;
  }).catch(error => {
    console.error(error);
    fallbackElement?.classList.add("visible");
    toast("تعذر تحميل مشغل يوتيوب. استخدم رابط المشاهدة المباشرة أسفل المشغل.");
  });
}
function renderAdhkar(){
 const prayer=adhkarTab==="after-prayer"?$("#afterPrayerSelect").value||get(K.afterPrayer,"fajr"):get(K.afterPrayer,"fajr"),counts=get(K.counts,{});
 const all=currentAdhkarItems(adhkarTab,prayer),priority=currentAdhkarCategory();
 const categoryOrder=[priority,...["morning","evening","after-prayer","sleep"].filter(category=>category!==priority)];
 const tabRoot=$(".adhkar-tabs"),tabButtons=$$(".filter-chip[data-adhkar]",tabRoot);
 tabButtons.sort((a,b)=>categoryOrder.indexOf(a.dataset.adhkar)-categoryOrder.indexOf(b.dataset.adhkar)).forEach(button=>tabRoot.append(button));
 tabButtons.forEach(button=>button.classList.toggle("active",button.dataset.adhkar===adhkarTab));
 all.sort((a,b)=>{
  const progress=item=>{const target=item.countsByPrayer?.[prayer]||item.count,key=`${dateKey()}-${item.category==="after-prayer"?`${prayer}-`:""}${item.id}`;return (counts[key]||0)>=target?1:0};
  return progress(a)-progress(b)
 });
 $("#prayerDhikrContext").hidden=adhkarTab!=="after-prayer";
 if(adhkarTab==="after-prayer")$("#afterPrayerSelect").value=prayer;
 $("#adhkarList").innerHTML=all.length?all.map((x,index)=>{
  const target=x.countsByPrayer?.[prayer]||x.count,key=`${dateKey()}-${x.category==="after-prayer"?`${prayer}-`:""}${x.id}`;
  const n=Math.min(target,counts[key]||0),complete=n>=target,percent=Math.min(100,Math.round(n/target*100));
  return `<article class="dhikr-card ${complete?"completed":""}"><div><div class="dhikr-text">${esc(x.text)}</div><div class="dhikr-source">${esc(x.source||"")} · المطلوب ${target} ${esc(x.note||"")}</div></div><div class="dhikr-counter"><button type="button" class="dhikr-ring tone-${index%4} ${complete?"is-complete":""}" data-count="1" data-id="${esc(x.id)}" style="--ring-progress:${percent}%" aria-label="${complete?"مكتمل. ":""}ردّد الذكر ${n} من ${target} مرة" ${complete?"disabled":""}><span class="ring-value">${complete?"✓":n}</span><small>${complete?"تم":"من "+target}</small></button><button type="button" class="counter-undo" data-count="-1" data-id="${esc(x.id)}" aria-label="تراجع عن تكرار" ${n===0||complete?"disabled":""}>−</button></div></article>`
 }).join(""):'<div class="empty-message"><p>لا توجد أذكار لهذا الوقت.</p></div>'
}
function countDhikr(id,delta){
 const item=[...D.adhkar,...get(K.customAdhkar,[])].find(x=>x.id===id);if(!item)return;
 const prayer=get(K.afterPrayer,"fajr"),target=item.countsByPrayer?.[prayer]||item.count;
 const counts=get(K.counts,{}),key=`${dateKey()}-${item.category==="after-prayer"?`${prayer}-`:""}${id}`;
 counts[key]=Math.max(0,Math.min(target,(counts[key]||0)+delta));put(K.counts,counts);
 const categoryRows=[...D.adhkar,...get(K.customAdhkar,[])].filter(x=>x.category===item.category&&(!x.prayersOnly||x.prayersOnly.includes(prayer)));
 const categoryDone=categoryRows.every(x=>(counts[`${dateKey()}-${item.category==="after-prayer"?`${prayer}-`:""}${x.id}`]||0)>=(x.countsByPrayer?.[prayer]||x.count));
 if(item.category==="after-prayer"){
  const prayers=["fajr","dhuhr","asr","maghrib","isha"];
  const dayComplete=prayers.every(p=>[...D.adhkar,...get(K.customAdhkar,[])].filter(x=>x.category==="after-prayer"&&(!x.prayersOnly||x.prayersOnly.includes(p))).every(x=>(counts[`${dateKey()}-${p}-${x.id}`]||0)>=(x.countsByPrayer?.[p]||x.count)));
  if(dayComplete&&!done("adhkar-after-prayer"))complete("adhkar-after-prayer",`أتممت أذكار الصلوات الخمس اليوم، تقبّل الله منك يا ${firstName()}.`);
  else if(!dayComplete&&done("adhkar-after-prayer")){const allDone=get(K.done,{});allDone[dateKey()]["adhkar-after-prayer"]=false;put(K.done,allDone)}
 }else if(categoryDone&&!done(`adhkar-${item.category}`)){
  const label=item.category==="morning"?"الصباح":item.category==="evening"?"المساء":"النوم";
  complete(`adhkar-${item.category}`,`أتممت أذكار ${label}، تقبّل الله منك يا ${firstName()}`)
 }
 renderAdhkar();updateProgress();updateTimeCompanion()
}
function initQuran(){
 const dailyReciters=D.reciters.map((reciter,index)=>({reciter,index})).filter(({reciter})=>(reciter.edition||D.reciterEditions?.[reciter.server])===D.dailyWirdReciter);
 $("#reciterSelect").innerHTML=dailyReciters.map(({reciter,index})=>`<option value="${index}">${esc(reciter.name)}</option>`).join("");
 $("#surahReciterSelect").innerHTML=D.surahReciters.map((reciter,index)=>`<option value="${index}">${esc(reciter.name)}</option>`).join("");
 $("#surahSelect").innerHTML=D.surahs.map(x=>`<option value="${x.number}">${esc(x.name)}</option>`).join("");
 $("#khatmahCount").value=get(K.khatma,1);updateQuranPortion();updateQuranDone()
}
function daysUntilRamadan(date=new Date()){
 const current=hijri(date);if(!current||current.month>=9)return null;
 const today=new Date(date.getFullYear(),date.getMonth(),date.getDate());
 for(let offset=0;offset<=370;offset++){
  const candidate=new Date(today);candidate.setDate(candidate.getDate()+offset);
  const part=hijri(candidate);
  if(part?.year===current.year&&part.month===9&&part.day===1)return offset
 }
 return null
}
function hijriMonthLength(year,month,date=new Date()){
 const today=new Date(date.getFullYear(),date.getMonth(),date.getDate());let firstDay=null;
 for(let offset=0;offset<=30;offset++){
  const candidate=new Date(today);candidate.setDate(candidate.getDate()-offset);
  const part=hijri(candidate);
  if(part?.year===year&&part.month===month&&part.day===1){firstDay=candidate;break}
 }
 if(!firstDay)return 30;
 for(let offset=0;offset<31;offset++){
  const candidate=new Date(firstDay);candidate.setDate(candidate.getDate()+offset);
  const part=hijri(candidate);
  if(part?.year!==year||part.month!==month)return offset
 }
 return 30
}
function quranRange(date=new Date()){
 const h=hijri(date),count=Math.max(1,Math.min(10,+$("#khatmahCount").value||1)),isRamadan=h?.month===9;
 if(isRamadan){
  const daysInMonth=hijriMonthLength(h.year,h.month,date),day=Math.max(1,Math.min(daysInMonth,h.day));
  return {start:Math.floor((day-1)*604/daysInMonth)+1,end:Math.floor(day*604/daysInMonth),count,isRamadan,isPreparation:false,daysInMonth}
 }
 const isPreparation=h?.month===7||h?.month===8;
 if(isPreparation){
  if(!get(K.quranStartInitialized,false)){
   put(K.quranPage,1);put(K.quranCurrentPage,1);put(K.quranPlan,null);put(K.quranStartInitialized,true)
  }
  const todayKey=dateKey(date),cached=get(K.quranPlan,null);
  if(cached?.date===todayKey&&Number.isInteger(cached.start)&&Number.isInteger(cached.end)){
   return {...cached,count:1,isRamadan:false,isPreparation:true}
  }
  const daysRemaining=daysUntilRamadan(date),start=Math.max(1,Math.min(604,Number(get(K.quranPage,1))||1));
  const pagesRemaining=605-start,portion=Math.max(1,Math.ceil(pagesRemaining/Math.max(1,daysRemaining||1)));
  const plan={date:todayKey,start,end:Math.min(604,start+portion-1),daysRemaining:daysRemaining||1};
  put(K.quranPlan,plan);
  return {...plan,count:1,isRamadan:false,isPreparation:true}
 }
 const start=Math.max(1,Math.min(604,Number(get(K.quranPage,1))||1));
 return {start,end:start===604?1:start+1,count,isRamadan:false,isPreparation:false,daysRemaining:0}
}
function quranPageCount(start,end){return end>=start?end-start+1:604-start+1+end}
function isPageInRange(page,start,end){return end>=start?page>=start&&page<=end:page>=start||page<=end}
function quranPages(start,end){
 const pages=[];
 for(let page=start;pages.length<604;page=page===604?1:page+1){
  pages.push(page);
  if(page===end)break;
 }
 return pages
}
function updateQuranPortion(){
 const {start,end,count,isRamadan,isPreparation,daysRemaining,daysInMonth}=quranRange(),pagesPerKhatmah=quranPageCount(start,end),pages=isRamadan?pagesPerKhatmah*count:isPreparation?pagesPerKhatmah:2,format=n=>new Intl.NumberFormat("ar-EG").format(n),range=end>=start?`${format(start)}–${format(end)}`:`${format(start)} ثم ${format(end)}`;
 const goalControls=$("#goalControls");goalControls.hidden=!isRamadan;goalControls.style.display=isRamadan?"":"none";
 $("#quranPortion").textContent=`${format(pages)} صفحة`;
 $("#quranGoalText").textContent=isRamadan?`لختم ${format(count)} ختمة في رمضان خلال ${format(daysInMonth)} يوماً، اقرأ المقدار المحدد يومياً.`:isPreparation?`باقٍ ${format(daysRemaining)} يوماً حتى رمضان. وُزّعت الختمة على الأيام المتبقية، ويتوازن وردك تلقائياً مع تقدمك.`:"وردك المقترح اليوم صفحتان، ويتقدم موضعك بعد تأكيد إتمام الورد.";
 $("#dailyPageRange").textContent=isRamadan?`صفحات كل ختمة: ${range} · ${format(pagesPerKhatmah)} صفحة لكل ختمة × ${format(count)} ختمات = ${format(pages)} صفحة يومياً.`:isPreparation?`صفحات ورد اليوم: ${range} · ${format(pages)} صفحة · المتبقي حتى رمضان: ${format(daysRemaining)} يوماً.`:`وردك المقترح اليوم: الصفحات ${range} · ${format(pages)} صفحة.`;
 const currentPage=Number(get(K.quranCurrentPage,start));
 if(!isPageInRange(currentPage,start,end))put(K.quranCurrentPage,start);
 if($("#page-quran").classList.contains("active"))void loadDailyQuranPage();
 void updateDailyQuranPortion()
}
async function loadDailyQuranPage(){
 const {start,end}=quranRange(),pageCount=quranPageCount(start,end),storedPage=Number(get(K.quranCurrentPage,start)),page=isPageInRange(storedPage,start,end)?storedPage:start;
 if(page!==storedPage)put(K.quranCurrentPage,page);
 const format=n=>new Intl.NumberFormat("ar-EG").format(n),offset=end>=start?page-start:page>=start?page-start:604-start+page;
 $("#dailyPageLabel").textContent=`الصفحة ${format(offset+1)} من ${format(pageCount)} في ورد اليوم`;
 $("#dailyPagePrev").disabled=page===start;$("#dailyPageNext").disabled=page===end;
 $("#quranTafsirButton").disabled=true;dailyPageAyahs=[];dailyPageLoadedNumber=0;
 const request=++dailyPageRequest,root=$("#dailyPageText");root.innerHTML="<p>جارٍ تحميل صفحة الورد…</p>";
 try{
  const response=await fetch(`https://api.alquran.cloud/v1/page/${page}/quran-uthmani`);
  if(!response.ok)throw Error(`تعذر تحميل الصفحة (${response.status})`);
  const result=await response.json();
  if(result.code!==200||!Array.isArray(result.data?.ayahs)||!result.data.ayahs.length)throw Error("استجابة صفحة المصحف غير صالحة");
  if(request!==dailyPageRequest)return;
  dailyPageAyahs=result.data.ayahs;dailyPageLoadedNumber=page;$("#quranTafsirButton").disabled=false;
  root.replaceChildren();
  result.data.ayahs.forEach(ayah=>{const span=document.createElement("span");span.className="quran-ayah";span.textContent=`${ayah.text} ۝${new Intl.NumberFormat("ar-EG").format(ayah.numberInSurah)} `;root.append(span)});
 }catch(error){
  if(request!==dailyPageRequest)return;
  console.error("تعذر تحميل صفحة الورد",error);
  root.innerHTML="<p>تعذر تحميل صفحة الورد. تحقق من اتصال الإنترنت ثم أعد المحاولة.</p>";
 }
}
async function showQuranTafsir(){
 const page=Number(get(K.quranCurrentPage,quranRange().start)),dialog=$("#quranTafsirDialog"),content=$("#quranTafsirContent"),request=++tafsirRequest;
 if(!dialog.open)dialog.showModal();
 content.innerHTML="<p>جارٍ تحميل تفسير الآيات…</p>";
 if(page!==dailyPageLoadedNumber||!dailyPageAyahs.length){
  content.innerHTML="<p>حمّل صفحة الورد أولاً ثم أعد طلب التفسير.</p>";return
 }
 try{
  const response=await fetch(`https://api.alquran.cloud/v1/page/${page}/ar.muyassar`);
  if(!response.ok)throw Error(`تعذر تحميل التفسير (${response.status})`);
  const result=await response.json(),explanations=result.data?.ayahs;
  if(result.code!==200||!Array.isArray(explanations)||explanations.length!==dailyPageAyahs.length)throw Error("استجابة تفسير الصفحة غير مكتملة");
  if(request!==tafsirRequest)return;
  content.replaceChildren();
  dailyPageAyahs.forEach((verse,index)=>{
   const explanation=explanations[index];
   if(Number(verse.number)!==Number(explanation.number)||!String(explanation.text||"").trim())throw Error("تعذر مطابقة تفسير آيات الصفحة");
   const surahName=D.surahs.find(surah=>Number(surah.number)===Number(verse.surah.number))?.name||verse.surah.name;
   const item=document.createElement("article");item.className="quran-tafsir-entry";
   const heading=document.createElement("h3");heading.textContent=`سورة ${surahName} · الآية ${new Intl.NumberFormat("ar-EG").format(verse.numberInSurah)}`;
   const ayahText=document.createElement("p");ayahText.className="quran-tafsir-verse";ayahText.textContent=`﴿ ${verse.text} ﴾`;
   const tafsirText=document.createElement("p");tafsirText.className="quran-tafsir-explanation";tafsirText.textContent=explanation.text;
   item.append(heading,ayahText,tafsirText);content.append(item)
  })
 }catch(error){
  if(request!==tafsirRequest)return;
  console.error("تعذر تحميل تفسير صفحة الورد",error);
  content.innerHTML="<p>تعذر تحميل تفسير الآيات. تحقق من اتصال الإنترنت ثم أعد المحاولة.</p>"
 }
}
function moveDailyPage(direction){
 const {start,end}=quranRange(),current=Number(get(K.quranCurrentPage,start)),next=(current-1+direction+604)%604+1;
 if(isPageInRange(next,start,end)){put(K.quranCurrentPage,next);void loadDailyQuranPage()}
}
async function updateDailyQuranPortion(){
 const request=++quranPlanRequest,{start,end}=quranRange();
 const fetchPage=async page=>{const response=await fetch(`https://api.alquran.cloud/v1/page/${page}/quran-uthmani`);if(!response.ok)throw Error(`تعذر تحميل صفحة الورد ${page} (${response.status})`);const result=await response.json();if(result.code!==200||!Array.isArray(result.data?.ayahs)||!result.data.ayahs.length)throw Error("استجابة بيانات الورد غير صالحة");return result.data.ayahs};
 try{
  const [first,last]=await Promise.all([fetchPage(start),end===start?fetchPage(start):fetchPage(end)]);
  if(request!==quranPlanRequest)return;
  const firstNumber=first[0].surah.number,lastNumber=last[last.length-1].surah.number;
  const firstSurah=D.surahs.find(s=>Number(s.number)===firstNumber),lastSurah=D.surahs.find(s=>Number(s.number)===lastNumber);
  $("#dailySurahRange").textContent=firstNumber===lastNumber?`سورة ${firstSurah.name}`:`من سورة ${firstSurah.name} إلى سورة ${lastSurah.name}`;
  stopDailyWirdAudio();
  dailyAudioPages=quranPages(start,end);
 }catch(error){
  if(request!==quranPlanRequest)return;
  console.error("تعذر تحديد سور الورد اليومي",error);
  $("#dailySurahRange").textContent="تعذر تحديد السور تلقائياً؛ اختر سورة من المصحف الكامل.";
  $("#dailySurahRange").textContent="تعذر تحديد سور الورد تلقائياً؛ أعد المحاولة بعد التحقق من الاتصال.";
 }
}
function updateQuranDone(){if(!$("#quranCompleteButton"))return;$("#quranCompleteButton").classList.toggle("is-complete",done("quran"));$("#quranCompleteText").textContent=done("quran")?"تمّ الورد بحمد الله":"أتممت ورد اليوم"}
function stopDailyWirdAudio(){
 dailyAudioRequest++;dailyAudioPlaylist=[];dailyAudioIndex=0;dailyAudioLoading=false;
 if(dailyAudioBufferController)dailyAudioBufferController.abort();
 closeDailyAudioContext();
 [$("#quranAudio"),$("#quranAudioNext")].forEach(audio=>{audio.pause();audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load()});
 $("#dailyWirdAudioButton").disabled=false;$("#dailyWirdAudioButton").textContent="تشغيل ورد اليوم كاملاً";
 $("#dailyAudioStatus").textContent="تبدأ التلاوة بالفاتحة ثم تتابع صفحات الورد بالترتيب."
}
function stopSurahAudio(){
 const audio=$("#quranSurahAudio");if(!audio)return;
 surahAudioRequest++;
 audio.pause();audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load();
 $("#surahAudioButton").textContent="استمع إلى السورة كاملة";
 $("#surahAudioStatus").textContent="تُشغّل السورة كاملة بتلاوة متصلة للقارئ المختار."
}
async function playSurahAudioByAyah(surah,reciter,audio,button,status,request){
 status.textContent=`جارٍ تجهيز تلاوة سورة ${surah.name} بصوت ${reciter.name}…`;
 try{
  const response=await fetch(`https://api.alquran.cloud/v1/surah/${Number(surah.number)}/${reciter.edition}`);
  if(!response.ok)throw Error(`تعذر تحميل التلاوة (${response.status})`);
  const result=await response.json(),ayahs=result.data?.ayahs;
  if(result.code!==200||!Array.isArray(ayahs)||!ayahs.length||ayahs.some(ayah=>typeof ayah.audio!=="string"||!ayah.audio))throw Error("ملفات تلاوة السورة غير مكتملة");
  if(request!==surahAudioRequest)return;
  let index=0;
  let playbackFailed=false;
  const fail=(error)=>{
   if(playbackFailed||request!==surahAudioRequest)return;
   playbackFailed=true;
   audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load();
   button.textContent="إعادة المحاولة";status.textContent="تعذر تشغيل تلاوة السورة. تحقق من اتصال الإنترنت ثم أعد المحاولة.";
   console.error("تعذر تشغيل آيات السورة",error)
  };
  const playAyah=()=>{
   if(request!==surahAudioRequest)return;
   if(index>=ayahs.length){
    audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load();
    button.textContent="استمع إلى السورة كاملة";status.textContent=`اكتملت تلاوة سورة ${surah.name}.`;return
   }
   const ayah=ayahs[index],fallback=ayah.audioSecondary?.[0];
   let sourceAttempt=0;
   const failSource=(attempt,error)=>{
    if(attempt!==sourceAttempt||request!==surahAudioRequest)return;
    if(attempt===0&&fallback){sourceAttempt=1;playSource(fallback,1);return}
    fail(error)
   };
   const playSource=(source,attempt)=>{
    audio.src=source;audio.load();
    audio.onended=()=>{index++;playAyah()};
    audio.onerror=()=>failSource(attempt,audio.error);
    audio.play().catch(error=>failSource(attempt,error))
   };
   button.textContent="إيقاف التلاوة مؤقتاً";status.textContent=`تُتلى سورة ${surah.name} بصوت ${reciter.name}.`;
   playSource(ayah.audio,0)
  };
  playAyah()
 }catch(error){
  if(request!==surahAudioRequest)return;
  button.textContent="إعادة المحاولة";status.textContent="تعذر تجهيز تلاوة السورة. تحقق من اتصال الإنترنت ثم أعد المحاولة.";
  console.error("تعذر تجهيز تلاوة السورة من مصدر الآيات",error)
 }
}
async function playSurahAudio(){
 const audio=$("#quranSurahAudio"),button=$("#surahAudioButton"),status=$("#surahAudioStatus");
 if(audio.src&&!audio.ended){
  if(audio.paused){
   try{await audio.play();button.textContent="إيقاف التلاوة مؤقتاً";status.textContent="تتواصل تلاوة السورة كاملة."}
   catch(error){console.error("تعذر استئناف تلاوة السورة",error);toast("تعذر استئناف التلاوة. تحقق من اتصال الإنترنت.","error")}
  }else{audio.pause();button.textContent="متابعة تلاوة السورة";status.textContent="توقفت التلاوة مؤقتاً؛ اضغط للمتابعة."}
  return
 }
 stopDailyWirdAudio();
 const request=++surahAudioRequest;
 const surah=D.surahs.find(item=>Number(item.number)===Number($("#surahSelect").value)),reciter=D.surahReciters[Number($("#surahReciterSelect").value)];
 if(!surah||!reciter?.edition){toast("اختر سورة وشيخاً صالحين للاستماع.");return}
 if(["ar.husary","ar.minshawi"].includes(reciter.edition)){void playSurahAudioByAyah(surah,reciter,audio,button,status,request);return}
 const surahFile=`${String(Number(surah.number)).padStart(3,"0")}.mp3`,cdnSource=`https://cdn.islamic.network/quran/audio-surah/128/${reciter.edition}/${Number(surah.number)}.mp3`;
 const sources=reciter.server?[`${reciter.server}${surahFile}`]:[cdnSource];
 let sourceIndex=0,failedSourceIndex=-1;
 const failSource=(index,error)=>{
  if(index!==sourceIndex||failedSourceIndex===index)return;
  failedSourceIndex=index;
  if(index+1<sources.length){sourceIndex++;status.textContent=`جارٍ تجربة مصدر بديل لتلاوة ${reciter.name}…`;startSource();return}
  audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load();
  button.textContent="إعادة المحاولة";status.textContent="تعذر تحميل التلاوة من المصادر المتاحة. تحقق من اتصال الإنترنت ثم أعد المحاولة.";
  console.error("تعذر تحميل تلاوة السورة",error)
 };
 let startSource;
 startSource=()=>{
  const index=sourceIndex;
  audio.src=sources[index];audio.load();
  button.textContent="إيقاف التلاوة مؤقتاً";status.textContent=`جارٍ تشغيل سورة ${surah.name} كاملة بصوت ${reciter.name}.`;
  audio.onended=()=>{button.textContent="استمع إلى السورة كاملة";status.textContent=`اكتملت تلاوة سورة ${surah.name}.`;audio.onended=null;audio.onerror=null;audio.removeAttribute("src");audio.load()};
  audio.onerror=()=>failSource(index,audio.error);
  audio.play().catch(error=>failSource(index,error))
 };
 startSource()
}
function waitForAudioReady(audio){
 if(audio.readyState>=3)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  let timeout;
  const cleanup=()=>{clearTimeout(timeout);audio.removeEventListener("canplay",onReady);audio.removeEventListener("error",onError)};
  const finish=error=>{cleanup();error?reject(error):resolve()};
  const onReady=()=>finish();
  const onError=()=>finish(audio.error||Error("تعذر تجهيز المقطع الصوتي"));
  timeout=setTimeout(()=>finish(Error("انتهت مهلة تجهيز المقطع الصوتي")),15000);
  audio.addEventListener("canplay",onReady,{once:true});
  audio.addEventListener("error",onError,{once:true});
 })
}
function isMobileQuranPlayback(){
 return /Android|iPhone|iPad|iPod|IEMobile|Windows Phone/i.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)
}
function closeDailyAudioContext(){
 const context=dailyAudioContext;
 dailyAudioContext=null;dailyAudioSources=[];dailyAudioBufferController=null;dailyAudioWebPlayback=false;
 if(context&&context.state!=="closed")void context.close().catch(error=>console.error("تعذر إغلاق مشغل الورد",error))
}
async function playMobileDailyWirdAudio(context,resumePromise,controller,request,button,status){
 let nextIndex=0,nextStartTime=0,activeSources=0,settled=false;
 const batchSize=6;
 const formatCount=value=>new Intl.NumberFormat("ar-EG").format(value);
 const finish=()=>{
  if(settled||request!==dailyAudioRequest)return;
  settled=true;closeDailyAudioContext();dailyAudioPlaylist=[];dailyAudioIndex=0;
  button.disabled=false;button.textContent="تشغيل ورد اليوم كاملاً";status.textContent="اكتملت تلاوة ورد اليوم.";
  toast("انتهت تلاوة ورد اليوم، بارك الله فيك.","success")
 };
 const fail=error=>{
  if(settled||request!==dailyAudioRequest)return;
  settled=true;controller.abort();closeDailyAudioContext();dailyAudioPlaylist=[];dailyAudioIndex=0;dailyAudioLoading=false;
  button.disabled=false;button.textContent="إعادة تشغيل الورد";status.textContent="تعذر تجهيز التلاوة المتصلة على الهاتف؛ تحقق من الاتصال أو اختر قارئاً آخر.";
  console.error("تعذر تشغيل تلاوة الورد المتصلة على الهاتف",error);
  toast("تعذر تشغيل تلاوة الورد المتصلة. تحقق من الاتصال أو جرّب قارئاً آخر.","error")
 };
 const loadTrack=async track=>{
  const loadSource=async url=>{
   const response=await fetch(url,{signal:controller.signal});
   if(!response.ok)throw Error(`تعذر تحميل مقطع التلاوة (${response.status})`);
   return context.decodeAudioData(await response.arrayBuffer())
  };
  try{return await loadSource(track.url)}
  catch(error){
   if(controller.signal.aborted||!track.fallback)throw error;
   return loadSource(track.fallback)
  }
 };
 const scheduleBatch=async()=>{
  if(settled||request!==dailyAudioRequest)return;
  const batchStart=nextIndex,tracks=dailyAudioPlaylist.slice(batchStart,batchStart+batchSize);
  if(!tracks.length)return;
  let prepared=0;
  status.textContent=`جارٍ تجهيز التلاوة المتصلة على الهاتف (${formatCount(batchStart)} من ${formatCount(dailyAudioPlaylist.length)})…`;
  const buffers=await Promise.all(tracks.map(async track=>{
   const buffer=await loadTrack(track);prepared++;
   status.textContent=`جارٍ تجهيز التلاوة المتصلة على الهاتف (${formatCount(batchStart+prepared)} من ${formatCount(dailyAudioPlaylist.length)})…`;
   return buffer
  }));
  if(settled||request!==dailyAudioRequest)return;
  if(batchStart===0&&context.state!=="running")await context.resume();
  nextStartTime=Math.max(nextStartTime,context.currentTime+0.03);
  buffers.forEach(buffer=>{
   const source=context.createBufferSource();
   source.buffer=buffer;source.connect(context.destination);activeSources++;dailyAudioSources.push(source);
   source.onended=()=>{
    source.onended=null;source.disconnect();source.buffer=null;
    const sourceIndex=dailyAudioSources.indexOf(source);if(sourceIndex!==-1)dailyAudioSources.splice(sourceIndex,1);
    if(settled||request!==dailyAudioRequest)return;
    activeSources--;dailyAudioIndex++;
    if(nextIndex>=dailyAudioPlaylist.length&&activeSources===0)finish()
   };
   source.start(nextStartTime);nextStartTime+=buffer.duration
  });
  nextIndex=batchStart+buffers.length;
  if(batchStart===0){
   dailyAudioLoading=false;button.disabled=false;button.textContent="إيقاف التلاوة مؤقتاً";
   status.textContent="تُتلى آيات الورد متصلةً، ويمكن إيقافها مؤقتاً ثم المتابعة."
  }
  if(nextIndex<dailyAudioPlaylist.length)void scheduleBatch().catch(fail)
 };
 try{
  if(!await resumePromise)throw Error("تعذر تفعيل الصوت في المتصفح");
  await scheduleBatch()
 }catch(error){fail(error)}
}
async function playDailyWirdAudio(){
 if(!dailyAudioPages.length){toast("لم يُحدَّد نطاق صفحات ورد اليوم بعد.");return}
 if(dailyAudioLoading)return;
 const players=[$("#quranAudio")],audio=players[0],reciter=D.reciters[Number($("#reciterSelect").value)||0],edition=reciter?.edition||D.reciterEditions?.[reciter?.server];
 const button=$("#dailyWirdAudioButton"),status=$("#dailyAudioStatus");
 if(dailyAudioPlaylist.length){
  if(dailyAudioWebPlayback&&dailyAudioContext){
   try{
    if(dailyAudioContext.state==="running"){await dailyAudioContext.suspend();button.textContent="متابعة تلاوة الورد";status.textContent="توقفت التلاوة مؤقتاً؛ اضغط للمتابعة."}
    else{await dailyAudioContext.resume();button.textContent="إيقاف التلاوة مؤقتاً";status.textContent="تُتلى آيات الورد متصلةً، ويمكن إيقافها مؤقتاً ثم المتابعة."}
   }catch(error){console.error("تعذر إيقاف أو استئناف تلاوة الورد",error);toast("تعذر إيقاف التلاوة أو استئنافها.","error")}
   return
  }
  if(audio.paused){
   audio.play().then(()=>{button.textContent="إيقاف التلاوة مؤقتاً";status.textContent="تتابع تلاوة صفحات ورد اليوم بالترتيب."}).catch(error=>{console.error("تعذر استئناف تلاوة الورد",error);toast("تعذر استئناف الصوت. تحقق من اتصال الإنترنت.","error")})
  }else{
   audio.pause();button.textContent="متابعة تلاوة الورد";status.textContent="توقفت التلاوة مؤقتاً؛ اضغط للمتابعة."
  }
  return
 }
 stopSurahAudio();
 if(!edition){
  status.textContent=`لا يتوفر مصدر تلاوة متتابعة للقارئ ${reciter?.name||"المختار"}.`;
  toast("لا يتوفر مصدر تلاوة متتابعة لهذا القارئ. استمع إلى سورة كاملة أو اختر قارئاً آخر.");
  return
 }
 const request=++dailyAudioRequest;
 players.forEach(player=>{player.pause();player.onended=null;player.onerror=null;player.removeAttribute("src");player.load()});
 dailyAudioPlaylist=[];dailyAudioIndex=0;
 dailyAudioLoading=true;button.disabled=true;button.textContent="جارٍ تجهيز التلاوة…";status.textContent="جارٍ تجهيز تلاوة ورد اليوم كاملة.";
 let mobileContext=null,mobileResumePromise=null,mobileController=null;
 try{
  const AudioContextConstructor=window.AudioContext||window.webkitAudioContext;
  if(isMobileQuranPlayback()&&AudioContextConstructor){
   mobileContext=new AudioContextConstructor();dailyAudioContext=mobileContext;dailyAudioWebPlayback=true;
   mobileResumePromise=mobileContext.resume().then(()=>true,error=>{console.error("تعذر تفعيل صوت الورد على الهاتف",error);return false});
   mobileController=new AbortController();dailyAudioBufferController=mobileController
  }
  const pageResponses=await Promise.all(dailyAudioPages.map(async page=>{
   const response=await fetch(`https://api.alquran.cloud/v1/page/${page}/${edition}`,mobileController?{signal:mobileController.signal}:undefined);
   if(!response.ok)throw Error(`تعذر تحميل التلاوة للصفحة ${page} (${response.status})`);
   const result=await response.json();
   if(result.code!==200||!Array.isArray(result.data?.ayahs))throw Error("تعذر الحصول على آيات التلاوة للصفحة");
   if(!result.data.ayahs.length||result.data.ayahs.some(ayah=>typeof ayah.audio!=="string"||!ayah.audio))throw Error("ملفات التلاوة غير مكتملة لهذه الصفحة");
   return result.data.ayahs.map(ayah=>({url:ayah.audio,fallback:ayah.audioSecondary?.[0]||""}))
  }));
  if(request!==dailyAudioRequest)return;
  dailyAudioPlaylist=pageResponses.flat();
  if(!dailyAudioPlaylist.length)throw Error("لا تتوفر ملفات صوتية لهذا القارئ ضمن الصفحات المحددة");
  if(mobileContext){
   await playMobileDailyWirdAudio(mobileContext,mobileResumePromise,mobileController,request,button,status);
   return
  }
  dailyAudioIndex=0;dailyAudioLoading=false;button.disabled=false;
  const clearPlayer=player=>{player.pause();player.onended=null;player.onerror=null;player.removeAttribute("src");player.load()};
  let playbackFailed=false;
  const failPlayback=error=>{
   if(playbackFailed||request!==dailyAudioRequest)return;
   playbackFailed=true;
   players.forEach(clearPlayer);dailyAudioPlaylist=[];dailyAudioIndex=0;
   button.disabled=false;
   button.textContent="إعادة تشغيل الورد";status.textContent="تعذر تحميل التلاوة؛ تحقق من الاتصال أو اختر قارئاً آخر.";
   console.error("تعذر تشغيل تلاوة الورد",error);toast("تعذر تحميل التلاوة. تحقق من اتصال الإنترنت أو جرّب قارئاً آخر.","error")
  };
  const playCurrentTrack=async()=>{
   if(request!==dailyAudioRequest)return;
   if(dailyAudioIndex>=dailyAudioPlaylist.length){
    players.forEach(clearPlayer);dailyAudioIndex=0;dailyAudioPlaylist=[];
    button.disabled=false;
    button.textContent="تشغيل ورد اليوم كاملاً";status.textContent="اكتملت تلاوة ورد اليوم.";toast("انتهت تلاوة ورد اليوم، بارك الله فيك.","success");return
   }
   const current=players[0],track=dailyAudioPlaylist[dailyAudioIndex];
   button.disabled=true;button.textContent="جارٍ تجهيز المقطع الصوتي…";
   let triedFallback=false;
   const startFallback=error=>{
    if(triedFallback)return;
    if(!track.fallback){failPlayback(error);return}
    triedFallback=true;button.disabled=true;current.src=track.fallback;current.load();
    waitForAudioReady(current).then(()=>{
     if(request!==dailyAudioRequest)return;
     return current.play()
    }).then(()=>{
     if(request===dailyAudioRequest){button.disabled=false;button.textContent="إيقاف التلاوة مؤقتاً";status.textContent="تُتلى صفحات الورد متتابعةً، ويمكن إيقافها مؤقتاً ثم المتابعة."}
    }).catch(error=>{if(request===dailyAudioRequest)failPlayback(error)})
   };
   current.onended=()=>{
    current.onended=null;current.onerror=null;
    dailyAudioIndex++;
    if(dailyAudioIndex>=dailyAudioPlaylist.length){playCurrentTrack();return}
    playCurrentTrack()
   };
   current.onerror=()=>{if(triedFallback)failPlayback(current.error);else startFallback(current.error)};
   if(!current.src||current.src!==track.url){current.src=track.url;current.load()}
   try{
    await waitForAudioReady(current);
    if(request!==dailyAudioRequest)return;
    await current.play();
    if(request!==dailyAudioRequest)return;
    button.disabled=false;
    button.textContent="إيقاف التلاوة مؤقتاً";status.textContent="تُتلى صفحات الورد متتابعةً، ويمكن إيقافها مؤقتاً ثم المتابعة."
   }catch(error){if(request===dailyAudioRequest&&!triedFallback)startFallback(error)}
  };
  playCurrentTrack()
 }catch(error){
  if(request!==dailyAudioRequest)return;
  if(mobileController?.signal.aborted===false)mobileController.abort();
  closeDailyAudioContext();
  dailyAudioLoading=false;button.disabled=false;button.textContent="إعادة المحاولة";
  status.textContent="تعذر تجهيز تلاوة الورد لهذا القارئ.";
  console.error("تعذر تجهيز تلاوة صفحات الورد",error);
  toast("تعذر تجهيز تلاوة الصفحات لهذا القارئ. جرّب قارئاً آخر أو تحقق من اتصال الإنترنت.","error")
 }
}
async function loadSurah(){
 const request=++surahRequest;
 const number=Number($("#surahSelect").value),surah=D.surahs.find(item=>Number(item.number)===number);
 if(!surah)return;
 $("#quranSurahTitle").textContent=`سورة ${surah.name}`;
 $("#quranText").innerHTML="<p>جارٍ تحميل السورة…</p>";
 try{
  const response=await fetch(`https://api.alquran.cloud/v1/surah/${number}`);
  if(!response.ok)throw new Error(`تعذر تحميل السورة (${response.status})`);
  const result=await response.json();
  if(result.code!==200||!Array.isArray(result.data?.ayahs))throw new Error("بيانات السورة غير صالحة");
  if(request!==surahRequest)return;
  const root=$("#quranText");
  root.replaceChildren();
  let currentPage=null,pageContent=null;
  result.data.ayahs.forEach(ayah=>{
   if(ayah.page!==currentPage){
    currentPage=ayah.page;
    const heading=document.createElement("p");
    heading.className="muted-copy";
    heading.textContent=`صفحة ${new Intl.NumberFormat("ar-EG").format(currentPage)}`;
    root.append(heading);
    pageContent=document.createElement("div");
    root.append(pageContent);
   }
   const span=document.createElement("span");
   span.className="quran-ayah";
   span.textContent=`${ayah.text} ۝${new Intl.NumberFormat("ar-EG").format(ayah.numberInSurah)} `;
   pageContent.append(span);
  });
 }catch(error){
  if(request!==surahRequest)return;
  console.error("تعذر تحميل نص السورة",error);
  $("#quranText").innerHTML="<p>تعذر تحميل السورة. تحقق من اتصال الإنترنت ثم أعد المحاولة.</p>";
 }
}
function renderReflection(){const entries=get(K.reflections,[]);$("#reflectionDate").textContent=new Intl.DateTimeFormat("ar-EG",{dateStyle:"medium"}).format(new Date());$("#reflectionEntries").innerHTML=entries.length?entries.slice().reverse().map(x=>`<article class="reflection-entry"><time>${esc(x.date)}</time><p>${esc(x.text)}</p></article>`).join(""):'<div class="empty-message"><p>لم تدوّن خاطرة بعد. ابدأ بأول معنى لامس قلبك.</p></div>'}
function suggestionLabel(t){return t==="content"?"نقص في المحتوى":t==="issue"?"مشكلة تقنية":"اقتراح تطوير"}
function renderSuggestions(){const a=get(K.suggestions,[]);$("#mySuggestions").innerHTML=a.length?a.slice().reverse().map(x=>`<article class="reflection-entry"><time>${esc(x.date)} · ${esc(suggestionLabel(x.type))}</time><p>${esc(x.message)}</p><small>${x.synced?"تمت المزامنة":"محفوظة على هذا الجهاز"}</small></article>`).join(""):'<div class="empty-message"><p>لا توجد رسائل سابقة.</p></div>'}
function notifyContent(){
 const p=hijri(),tasks=currentTasks(),pending=tasks.filter(t=>!done(t[0])),completeTasks=tasks.filter(t=>done(t[0])),fast=get(K.fasting,{});
 const showWhiteDays=p?.month===7&&[12,13,14,15].includes(p.day);
 const fastReminder=showWhiteDays?`<section class="notification-section fast-card"><h3>اليوم يوم صيام من الأيام البيض</h3><p>تذكير صيام الأيام البيض لشهر رجب: ١٣ و١٤ و١٥. يبدأ التنبيه من ١٢ رجب تهيئةً لليوم التالي.</p><blockquote>«صيام ثلاثة أيام من كل شهر صيام الدهر كله» — صحيح البخاري ومسلم</blockquote><blockquote>«أوصاني خليلي ﷺ بثلاث: صيام ثلاثة أيام من كل شهر، وركعتي الضحى، وأن أوتر قبل أن أنام» — متفق عليه</blockquote><button class="complete-button ${fast[hijriKey()]?"is-complete":""}" id="fastButton"><span class="check-mark">✓</span><span>${fast[hijriKey()]?"تم بحمد الله":"نويت الصيام"}</span></button></section>`:"";
 $("#notificationTitle").textContent=`المطلوب منك اليوم يا ${firstName()}`;
 $("#notificationContent").innerHTML=`<section class="notification-section"><h3>المطلوب منك اليوم يا ${esc(firstName())}</h3>${pending.length?`<ul>${pending.map(x=>`<li>${esc(x[1])}</li>`).join("")}</ul>`:"<p>أكملت مهام اليوم، بارك الله فيك!</p>"}<p>الورد: ${esc($("#quranPortion")?.textContent||"وردك اليومي")} · الدرس: ${done("lesson")?"تم بحمد الله":"بانتظار خطوتك"}</p>${p?.month===9?"<p>تركيز رمضان: ورد القرآن، القيام، الدعاء، وإحياء القلب.</p>":""}</section><section class="notification-section"><h3>ما تم إنجازه اليوم</h3>${completeTasks.length?`<ul>${completeTasks.map(x=>`<li>✓ ${esc(x[1])}</li>`).join("")}</ul>`:"<p>كل بداية صادقة إنجاز.</p>"}</section><section class="notification-section"><h3>تذكير لطيف</h3><p>أذكار الصباح والمساء، ولا تنس أذكار النوم عند ختام يومك.</p><button class="text-button" data-go="adhkar">افتح أذكاري ←</button></section>${fastReminder}<section class="notification-section"><h3>إشعارات الجهاز</h3><p>التنبيهات المحلية تعمل أثناء فتح الموقع. الإشعارات عند إغلاقه تحتاج خدمة Push على الخادم.</p><button class="secondary-button" id="enableNotifications">تفعيل إشعارات هذا الجهاز</button></section>`;
 $("#notificationDot").hidden=!pending.length&&!showWhiteDays;
}
function notificationActions(){
 $("#fastButton")?.addEventListener("click",()=>{const f=get(K.fasting,{});f[hijriKey()]=true;put(K.fasting,f);notifyContent();notificationActions();toast(`نويت الصيام، تقبّل الله منك يا ${firstName()}.`,"success")});
 $("#enableNotifications")?.addEventListener("click",async()=>{if(!("Notification"in window)){toast("متصفحك لا يدعم إشعارات الويب.");return}try{const p=await Notification.requestPermission();if(p!=="granted"){toast("لم يتم منح إذن الإشعارات.");return}if(navigator.serviceWorker?.controller)navigator.serviceWorker.controller.postMessage({type:"SHOW_NOTIFICATION",title:"رفيق الصائم",body:`تذكير لطيف يا ${firstName()}، حيّ على الذكر والعمل الصالح.`});else new Notification("رفيق الصائم",{body:`تذكير لطيف يا ${firstName()}، حيّ على الذكر والعمل الصالح.`});toast("تم تفعيل الإشعارات على هذا الجهاز.","success")}catch(e){console.error(e);toast("تعذر تفعيل الإشعارات.","error")}})
}
async function prayerTimes(city="Cairo",country="Egypt",coords=null){
 const saved=get(K.city,null);if(!coords&&saved&&city==="Cairo"){city=saved.city;country=saved.country}
 const url=coords?`https://api.aladhan.com/v1/timings?latitude=${coords.latitude}&longitude=${coords.longitude}&method=5`:`https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=5`;
 if($("#cityInput")&&!coords)$("#cityInput").value=city;
 try{const r=await fetch(url);if(!r.ok)throw Error(`Prayer API ${r.status}`);const j=await r.json();if(j.code!==200||!j.data?.timings)throw Error("Invalid prayer response");prayerList=PRAYERS.map(([key,label])=>({name:label,time:j.data.timings[key],min:parseTime(j.data.timings[key])}));$("#prayerCity").textContent=coords?"موقعك الحالي":`${city}، ${country==="Egypt"?"مصر":country}`;put(K.city,{city:city||"موقعي",country});$("#prayerTimes").innerHTML=prayerList.map(x=>`<div class="prayer-time" data-prayer="${esc(x.name)}"><span>${esc(x.name)}</span><b>${esc(x.time)}</b></div>`).join("");prayerTick();if(window.prayerTimer)clearInterval(window.prayerTimer);window.prayerTimer=setInterval(prayerTick,1000)}catch(e){console.error("تعذر تحميل المواقيت",e);$("#prayerTimes").innerHTML='<div class="empty-message"><p>تعذر تحميل المواقيت. تحقق من المدينة والاتصال.</p></div>';$("#nextPrayerTimer").textContent="غير متاح"}
}
function parseTime(t){const m=String(t).match(/(\d{1,2}):(\d{2})/);return m?+m[1]*60+ +m[2]:0}
function prayerTick(){if(!prayerList.length){updateTimeCompanion();return}const now=new Date(),minute=now.getHours()*60+now.getMinutes();let next=prayerList.find(x=>x.min>minute),offset=0;if(!next){next=prayerList[0];offset=1}const target=new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset,Math.floor(next.min/60),next.min%60),s=Math.max(0,Math.floor((target-now)/1000)),hh=String(Math.floor(s/3600)).padStart(2,"0"),mm=String(Math.floor(s%3600/60)).padStart(2,"0"),ss=String(s%60).padStart(2,"0");$("#nextPrayerLabel").textContent=`الصلاة القادمة: ${next.name}`;$("#nextPrayerTimer").textContent=`${hh}:${mm}:${ss}`;$$(".prayer-time").forEach(x=>x.classList.toggle("next",x.dataset.prayer===next.name));updateTimeCompanion()}
function connectDB(){if(!SUPABASE_URL||!SUPABASE_ANON_KEY)return;if(!window.supabase?.createClient){toast("تعذر تحميل مكتبة Supabase.");return}db=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY)}
function setAdminAuthMessage(message){
 const messageNode=$("#adminAuthMessage");messageNode.textContent=message;messageNode.hidden=!message
}
async function getVerifiedAdminUser(){
 if(!db)return {user:null,reason:"unavailable"};
 const {data,error}=await db.auth.getUser();
 if(error){console.error("Supabase admin auth verification failed",error);return {user:null,reason:"verification"}}
 if(!data.user)return {user:null,reason:"signed-out"};
 if(data.user.app_metadata?.role!=="admin")return {user:null,reason:"not-admin"};
 return {user:data.user,reason:null}
}
async function requireAdminAccess(){
 let result;
 try{result=await getVerifiedAdminUser()}
 catch(error){console.error("Supabase admin auth verification failed",error);result={user:null,reason:"verification"}}
 if(result.user){adminUser=result.user;return true}
 adminUser=null;$("#adminDashboard").hidden=true;$("#adminLogin").hidden=false;
 if(result.reason==="not-admin"&&db){
  try{const {error}=await db.auth.signOut();if(error)console.error("Supabase unauthorized session sign-out failed",error)}
  catch(error){console.error("Supabase unauthorized session sign-out failed",error)}
 }
 const messages={
  unavailable:"تعذر الاتصال بخدمة المصادقة في Supabase. تحقق من الإعدادات ثم أعد المحاولة.",
  verification:"تعذر التحقق من الحساب لدى Supabase. تحقق من الاتصال ثم أعد المحاولة.",
  "signed-out":"انتهت جلسة الدخول. سجّل الدخول مرة أخرى.",
  "not-admin":"تم تسجيل الدخول، لكن هذا الحساب لا يحمل صلاحية الأدمن."
 };
 setAdminAuthMessage(messages[result.reason]||"تعذر التحقق من صلاحية الأدمن.");
 return false
}
function showAdminDashboard(){
 $("#adminLogin").hidden=true;$("#adminDashboard").hidden=false;setAdminAuthMessage("");renderAdmin()
}
async function refreshAdminDashboard(){
 $("#adminDashboard").hidden=true;
 if(await requireAdminAccess()){showAdminDashboard()}
}
async function restoreAdminSession(){
 if(!db)return;
 try{
  const {data,error}=await db.auth.getSession();
  if(error)throw error;
  if(!data.session)return;
  if(await requireAdminAccess())showAdminDashboard()
 }catch(error){console.error("Supabase admin session restore failed",error);setAdminAuthMessage("تعذر التحقق من جلسة الأدمن. سجّل الدخول مجدداً.")}
}
async function logoutAdmin(){
 const button=$("#adminLogoutButton");button.disabled=true;adminUser=null;$("#adminDashboard").hidden=true;$("#adminLogin").hidden=false;
 try{
  if(!db)throw Error("Supabase is unavailable");
  const {error}=await db.auth.signOut();
  if(error)throw error;
  $("#adminLoginForm").reset();setAdminAuthMessage("تم تسجيل الخروج من لوحة الأدمن.")
 }catch(error){console.error("Supabase admin sign-out failed",error);setAdminAuthMessage("تم إخفاء لوحة الأدمن، لكن تعذر تأكيد تسجيل الخروج من Supabase. تحقق من الاتصال وأعد المحاولة.")}
 finally{button.disabled=false}
}
async function addToDB(table,row){if(!db)return false;const {error}=await db.from(table).insert(row);if(error){console.error(`Supabase insert ${table} failed`,error);toast(`حُفظ محلياً، لكن تعذرت المزامنة مع Supabase. راجع جدول ${table} وسياسات RLS.`,"error");return false}return true}
async function saveLessonToDB(lesson){
 if(!await requireAdminAccess())return null;
 const {data,error}=await db.from("lessons").insert({
  title:lesson.title,teacher_id:lesson.teacherId,hijri_month:lesson.month,
  hijri_day:lesson.day,week:lesson.week,video_url:lesson.url,summary:lesson.summary
 }).select("id").single();
 if(error){console.error("Supabase lesson insert failed",error);toast("حُفظ الدرس محلياً، لكن تعذرت مزامنته. راجع جدول lessons وسياسات RLS.","error");return null}
 return data.id;
}
function renderAdmin(){
 if(!adminUser)return;
 const weeks=get(K.weeks,[1]);$("#adminWeekToggles").innerHTML=Array.from({length:4},(_,i)=>i+1).map(n=>`<label class="week-toggle"><input type="checkbox" data-admin-week="${n}" ${weeks.includes(n)?"checked":""}> فتح الأسبوع ${n}</label>`).join("");
 const users=get(K.localUsers,[]),sugs=get(K.suggestions,[]);
 $("#adminUsers").innerHTML=`<p>مستخدمون مسجلون على هذا الجهاز: <b>${users.length}</b></p>`+users.map(x=>`<div class="admin-record"><strong>${esc(x.name)}</strong><small>العمر: ${esc(x.age)} · التسجيل: ${esc(x.createdAt)}</small></div>`).join("");
 $("#adminSuggestions").innerHTML=sugs.length?sugs.slice().reverse().map(x=>`<div class="admin-record"><strong>${esc(x.name)} · ${esc(suggestionLabel(x.type))}</strong><small>${esc(x.date)}</small><p>${esc(x.message)}</p></div>`).join(""):"<p>لا توجد اقتراحات محلية.</p>";
 const doneMap=get(K.done,{}),today=doneMap[dateKey()]||{};
 $("#adminAchievements").innerHTML=`<div class="admin-record"><strong>${esc(name())}</strong><small>اليوم: ${esc(dateKey())} · المهام المكتملة ${Object.values(today).filter(Boolean).length} من ${currentTasks().length}</small><p>${Object.entries(today).filter(([,value])=>value).map(([id])=>esc(currentTasks().find(task=>task[0]===id)?.[1]||id)).join("، ")||"لا توجد إنجازات مسجلة لهذا اليوم."}</p></div>`;
 renderAdminVideos();
 loadAdminRemote()
}
function renderAdminVideos(){
 const deleted=new Set(get(K.deletedLessons,[]));
 const available=lessons();
 $("#adminVideoList").innerHTML=available.length?available.map(x=>{const teacher=D.teachers.find(t=>t.id===x.teacherId);return `<div class="admin-record video-admin-record"><span><strong>${esc(x.title)}</strong><small>${esc(teacher?.name||x.teacherId)} · ${esc(monthLabel(x.month))} · يوم ${esc(x.day)}</small></span><button type="button" class="delete-video-button" data-delete-lesson="${esc(x.id)}" aria-label="حذف ${esc(x.title)}">حذف</button></div>`}).join(""):"<p>لا توجد دروس.</p>";
}
async function deleteLesson(id){
 if(!await requireAdminAccess())return;
 const deleted=new Set(get(K.deletedLessons,[]));deleted.add(id);put(K.deletedLessons,[...deleted]);
 const localLesson=get(K.lessons,[]).find(item=>item.id===id),remoteLesson=get("rafiq.remoteLessons.v1",[]).find(item=>item.id===id);
 const databaseId=localLesson?.supabaseId||remoteLesson?.supabaseId||(id.startsWith("remote-")?id.slice(7):null);
 if(databaseId&&db){const {error}=await db.from("lessons").delete().eq("id",databaseId);if(error){console.error("Supabase lesson delete failed",error);toast("أُخفي الدرس محلياً، لكن تعذر حذفه من Supabase. تحقق من صلاحيات RLS.","error")}}
 put(K.lessons,get(K.lessons,[]).filter(x=>x.id!==id));
 put("rafiq.remoteLessons.v1",get("rafiq.remoteLessons.v1",[]).filter(x=>x.id!==id));
 renderAdminVideos();renderLessons();toast("تم حذف الدرس من القائمة.","success")
}
async function loadRemoteLessons(){
 if(!db)return;
 const {data,error}=await db.from("lessons").select("id,title,teacher_id,hijri_month,hijri_day,week,video_url,summary").order("hijri_day",{ascending:true});
 if(error){console.error("Supabase lessons select failed",error);toast("تعذر تحميل الدروس من Supabase. راجع مخطط lessons وسياسات القراءة RLS.","error");return}
 const rows=(data||[]).map(x=>({id:`remote-${x.id}`,supabaseId:x.id,title:x.title,teacherId:x.teacher_id,month:x.hijri_month,day:x.hijri_day,week:x.week,url:x.video_url,summary:x.summary||"",points:["أنصت للمعنى.","دوّن فائدةً في دفتر التدبر.","اختر تطبيقاً عملياً لهذا اليوم."]}));
 put("rafiq.remoteLessons.v1",rows);
 if($("#page-lessons").classList.contains("active"))renderLessons();
}
async function loadAdminRemote(){
 if(!await requireAdminAccess())return;
 const [usersResult,suggestionsResult]=await Promise.all([
  db.from("users").select("full_name,age,created_at").order("created_at",{ascending:false}).limit(100),
  db.from("suggestions").select("full_name,type,message,created_at").order("created_at",{ascending:false}).limit(100)
 ]);
 if(usersResult.error){console.error("Supabase users select failed",usersResult.error);toast("تعذر جلب المستخدمين من Supabase. راجع سياسات القراءة RLS.","error")}
 else{
  const rows=usersResult.data||[];
  $("#adminUsers").innerHTML=`<p>المستخدمون في Supabase: <b>${rows.length}</b> (آخر ١٠٠ سجل كحد أقصى)</p>`+rows.map(x=>`<div class="admin-record"><strong>${esc(x.full_name)}</strong><small>العمر: ${esc(x.age)} · التسجيل: ${esc(x.created_at)}</small></div>`).join("");
 }
 if(suggestionsResult.error){console.error("Supabase suggestions select failed",suggestionsResult.error);toast("تعذر جلب اقتراحات Supabase. راجع سياسات القراءة RLS.","error")}
 else{
  const rows=suggestionsResult.data||[];
  $("#adminSuggestions").innerHTML=rows.length?rows.map(x=>`<div class="admin-record"><strong>${esc(x.full_name)} · ${esc(suggestionLabel(x.type))}</strong><small>${esc(x.created_at)}</small><p>${esc(x.message)}</p></div>`).join(""):"<p>لا توجد اقتراحات في Supabase.</p>";
 }
}
function registerSW(){if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(e=>console.error("تعذر تسجيل SW",e))}
function events(){
 document.addEventListener("click",async e=>{
  const n=e.target.closest("[data-page]");if(n){e.preventDefault();nav(n.dataset.page)}
  const go=e.target.closest("[data-go]");if(go){e.preventDefault();nav(go.dataset.go)}
  const scholar=e.target.closest("[data-teacher-card]");if(scholar){put(K.teacher,scholar.dataset.teacherCard);nav("lessons")}
  const c=e.target.closest("[data-count]");if(c)countDhikr(c.dataset.id,+c.dataset.count);
  const weekButton=e.target.closest("[data-week]");if(weekButton&&!weekButton.disabled){const week=+weekButton.dataset.week,[start,end]=weekRange(week),current=Number(get(K.lessonDay,hijri()?.day||start));put(K.lessonWeek,week);put(K.lessonDay,current>=start&&current<=end?current:start);renderLessons()}
  const w=e.target.closest("[data-admin-week]");if(w){if(!await requireAdminAccess())return;const s=new Set(get(K.weeks,[1]));w.checked?s.add(+w.dataset.adminWeek):s.delete(+w.dataset.adminWeek);put(K.weeks,[...s].sort((a,b)=>a-b));renderLessons()}
  const at=e.target.closest("[data-admin-tab]");if(at){$$("[data-admin-tab]").forEach(x=>x.classList.toggle("active",x===at));$$(".admin-pane").forEach(x=>x.classList.toggle("active",x.id===`admin-pane-${at.dataset.adminTab}`))}
  const removeLesson=e.target.closest("[data-delete-lesson]");if(removeLesson)await deleteLesson(removeLesson.dataset.deleteLesson);
  if(e.target.closest("[data-close-dialog]"))$("#profileDialog").close()
 });
 $("#themeToggle").onclick=setTheme;
 $("#notificationsButton").onclick=()=>{const p=$("#notificationPanel");p.hidden=!p.hidden;$("#notificationsButton").setAttribute("aria-expanded",String(!p.hidden));if(!p.hidden){notifyContent();notificationActions()}};
 $("#closeNotifications").onclick=()=>{$("#notificationPanel").hidden=true;$("#notificationsButton").setAttribute("aria-expanded","false")};
 $("#profileButton").onclick=()=>{const p=profile();if(!p){$("#registrationDialog").showModal();return}$("#editName").value=p.name;$("#editAge").value=p.age;$("#profileDialog").showModal()};
 $("#profileEditForm").onsubmit=e=>{e.preventDefault();const p={...profile(),name:$("#editName").value.trim(),age:+$("#editAge").value};if(p.name.split(/\s+/).length<4||p.age<5||p.age>120){toast("تحقق من الاسم الرباعي والعمر.");return}put(K.user,p);updateProfile();$("#profileDialog").close();notifyContent()};
 $("#goodDeedButton").onclick=()=>{if(!done("deed"))complete("deed",`بارك الله في عملك يا ${firstName()}.`)};
 $("#newVerseButton").onclick=()=>{const day=Math.floor((Date.now()-new Date(new Date().getFullYear(),0,0))/86400000),v=D.dailyReminders[(day+1)%D.dailyReminders.length];$("#dailyVerse").textContent=`﴿ ${v.text} ﴾`;$("#verseSource").textContent=v.source;$("#verseExplanation").textContent=v.explanation};
 $("#teacherSelect").onchange=()=>{put(K.teacher,$("#teacherSelect").value);renderLessons()};
 $("#lessonDaySelect").onchange=()=>{put(K.lessonDay,+$("#lessonDaySelect").value);renderLessons()};
 $("#afterPrayerSelect").onchange=()=>{put(K.afterPrayer,$("#afterPrayerSelect").value);renderAdhkar()};
 $("#quranCompleteButton").onclick=()=>{
  if(done("quran"))return;
  const {start,end,isRamadan}=quranRange();
  if(!isRamadan)put(K.quranPage,end===604?1:end+1);
  complete("quran",`أتممت وردك اليوم، نوّر الله قلبك يا ${firstName()}.`);
  updateQuranPortion()
 };
 $("#saveKhatmahButton").onclick=()=>{const c=Math.max(1,Math.min(10,+$("#khatmahCount").value||1));$("#khatmahCount").value=c;put(K.khatma,c);updateQuranPortion();toast("تم تحديث وردك المقترح لرمضان.","success")};
 $("#dailyPagePrev").onclick=()=>moveDailyPage(-1);
 $("#dailyPageNext").onclick=()=>moveDailyPage(1);
 $("#quranTafsirButton").onclick=showQuranTafsir;
 $("#closeQuranTafsir").onclick=()=>{$("#quranTafsirDialog").close()};
 $("#reciterSelect").onchange=stopDailyWirdAudio;
 $("#surahReciterSelect").onchange=stopSurahAudio;
 $("#dailyWirdAudioButton").onclick=playDailyWirdAudio;
 $("#loadSurahButton").onclick=loadSurah;
 $("#surahAudioButton").onclick=playSurahAudio;
 $("#surahSelect").onchange=stopSurahAudio;
 $("#openTimeAdhkar").onclick=()=>{adhkarTab=currentAdhkarCategory();if(adhkarTab==="after-prayer"){$("#afterPrayerSelect").value=currentPrayerInfo().key;put(K.afterPrayer,$("#afterPrayerSelect").value)}nav("adhkar")};
 $("#logCurrentPrayer").onclick=()=>{const prayer=currentPrayerInfo(),logs=get(K.prayerLogs,{});logs[dateKey()]??={};logs[dateKey()][prayer.key]=true;put(K.prayerLogs,logs);prayerReminderStatus="";updateTimeCompanion();toast(`تقبّل الله صلاة ${prayer.name} يا ${firstName()}.`,"success")};
 $("#snoozeCurrentPrayer").onclick=()=>{const prayer=currentPrayerInfo();if(prayerReminderTimer)clearTimeout(prayerReminderTimer);const scheduledDate=dateKey();prayerReminderStatus=`سيظهر تذكير بصلاة ${prayer.name} بعد عشر دقائق ما دامت الصفحة مفتوحة.`;$("#timePrayerStatus").textContent=prayerReminderStatus;prayerReminderTimer=setTimeout(()=>{if(dateKey()===scheduledDate&&currentPrayerInfo().key===prayer.key&&!prayerLogged(prayer.key))toast(`تذكير لطيف: هل أديت صلاة ${prayer.name} يا ${firstName()}؟`,"success")},10*60*1000)};
 $("#reflectionForm").onsubmit=e=>{e.preventDefault();const text=$("#reflectionText").value.trim();if(!text)return;const a=get(K.reflections,[]);a.push({text,date:new Intl.DateTimeFormat("ar-EG",{dateStyle:"full",timeStyle:"short"}).format(new Date())});put(K.reflections,a);$("#reflectionText").value="";renderReflection();toast("حُفظت خاطرتك.","success")};
 $("#suggestionForm").onsubmit=async e=>{e.preventDefault();const entry={name:name(),type:$("#suggestionType").value,message:$("#suggestionText").value.trim(),date:new Intl.DateTimeFormat("ar-EG",{dateStyle:"medium",timeStyle:"short"}).format(new Date()),synced:false};if(!entry.message)return;const a=get(K.suggestions,[]);a.push(entry);put(K.suggestions,a);const ok=await addToDB("suggestions",{full_name:name(),type:entry.type,message:entry.message});if(ok){a[a.length-1].synced=true;put(K.suggestions,a)}$("#suggestionText").value="";renderSuggestions();toast("وصلنا اقتراحك، شكراً لمساهمتك.","success")};
 $("#registrationForm").onsubmit=async e=>{e.preventDefault();const n=$("#fullName").value.trim().replace(/\s+/g," "),age=+$("#userAge").value;if(n.split(" ").length<4||age<5||age>120){toast("اكتب الاسم الرباعي وأدخِل عمراً صحيحاً.");return}const p={name:n,age,createdAt:new Date().toISOString()};put(K.user,p);const users=get(K.localUsers,[]);users.push(p);put(K.localUsers,users);updateProfile();$("#registrationDialog").close();toast(`أهلاً بك يا ${n.split(/\s+/)[0]}، نورت رحلتك.`,"success");await addToDB("users",{full_name:n,age,created_at:p.createdAt});notifyContent()};
 $("#adminLoginForm").onsubmit=async e=>{
  e.preventDefault();
  const button=$("#adminLoginForm").querySelector('button[type="submit"]');
  if(!db){setAdminAuthMessage("تعذر الاتصال بخدمة المصادقة في Supabase. تحقق من الإعدادات ثم أعد المحاولة.");return}
  button.disabled=true;setAdminAuthMessage("");
  try{
   const {data,error}=await db.auth.signInWithPassword({email:$("#adminEmail").value.trim(),password:$("#adminPassword").value});
   if(error||!data.user){
    if(error)console.error("Supabase admin sign-in failed",error);
    setAdminAuthMessage("لم يتم العثور على حساب مسجل بهذه البيانات، أو أن البريد الإلكتروني/كلمة المرور غير صحيحة.");
    return
   }
   if(await requireAdminAccess()){showAdminDashboard();toast("تم تسجيل الدخول إلى لوحة الأدمن.","success")}
  }catch(error){console.error("Supabase admin sign-in failed",error);setAdminAuthMessage("تعذر تسجيل الدخول إلى Supabase. تحقق من الاتصال ثم أعد المحاولة.")}
  finally{button.disabled=false}
 };
 $("#adminLogoutButton").onclick=logoutAdmin;
 $("#adminTeacher").innerHTML=D.teachers.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join("");
 $("#adminLessonForm").onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget;
  if(!await requireAdminAccess())return;
  const f=new FormData(form),url=String(f.get("url")).trim();if(!videoId(url)){toast("أدخل رابط يوتيوب صحيحاً.");return}
  const l={id:`custom-${Date.now()}`,title:String(f.get("title")).trim(),teacherId:String(f.get("teacherId")),month:String(f.get("month")),day:+f.get("day"),week:+f.get("week"),url,summary:String(f.get("summary")).trim(),points:["أنصت للمعنى.","دوّن فائدةً.","حوّلها إلى عمل."]},a=get(K.lessons,[]);
  a.push(l);put(K.lessons,a);const supabaseId=await saveLessonToDB(l);
  if(supabaseId){a[a.length-1].supabaseId=supabaseId;put(K.lessons,a)}
  form.reset();toast("تم حفظ الدرس.","success");renderLessons();renderAdminVideos()
 };
 $("#dailyContentForm").onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget;
  if(!await requireAdminAccess())return;
  const f=new FormData(form);put(K.daily,{verse:{text:String(f.get("verse")).trim(),source:String(f.get("source")).trim(),explanation:String(f.get("explanation")).trim()},deed:{title:String(f.get("deedTitle")).trim(),description:String(f.get("deedDescription")).trim()}});
  updateDaily();toast("تم تحديث المحتوى المحلي.","success")
 };
 $("#adminAdhkarForm").onsubmit=async e=>{
  e.preventDefault();const form=e.currentTarget;
  if(!await requireAdminAccess())return;
  const f=new FormData(form),a=get(K.customAdhkar,[]);
  a.push({id:`custom-${Date.now()}`,text:String(f.get("text")).trim(),count:+f.get("count"),category:String(f.get("category")),source:String(f.get("source")).trim()});
  put(K.customAdhkar,a);form.reset();toast("تمت إضافة الذكر لهذا الجهاز.","success")
 };
 $("#citySearchButton").onclick=()=>{const city=$("#cityInput").value.trim();if(city)prayerTimes(city,"Egypt")};
 $("#cityInput").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("#citySearchButton").click()}};
 $("#locationButton").onclick=()=>{if(!navigator.geolocation){toast("متصفحك لا يدعم تحديد الموقع.");return}navigator.geolocation.getCurrentPosition(p=>prayerTimes("","",p.coords),e=>{console.error(e);toast("تعذر تحديد موقعك. أدخل المدينة يدوياً.")},{timeout:10000})};
 $$(".filter-chip[data-adhkar]").forEach(b=>b.onclick=()=>{adhkarTab=b.dataset.adhkar;if(adhkarTab==="after-prayer"){const prayer=currentPrayerInfo().key;put(K.afterPrayer,prayer);$("#afterPrayerSelect").value=prayer}renderAdhkar()});
 window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("#installButton").hidden=false});
 $("#installButton").onclick=async()=>{if(!installPrompt)return;installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("#installButton").hidden=true}
}
function init(){
 db=(()=>{if(!SUPABASE_URL||!SUPABASE_ANON_KEY)return null;if(!window.supabase?.createClient){toast("تعذر تحميل مكتبة Supabase.");return null}return window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY)})();
 events();void restoreAdminSession();if(get(K.theme,"dark")==="light")document.body.classList.add("light-mode");$("#themeIcon").textContent=document.body.classList.contains("light-mode")?"☾":"☼";
 updateProfile();updateDates();renderTeachers();updateProgress();initQuran();adhkarTab=currentAdhkarCategory();updateTimeCompanion();notifyContent();prayerTimes();window.timeCompanionTimer=setInterval(updateTimeCompanion,60*1000);registerSW();loadRemoteLessons();
 if(!profile())$("#registrationDialog").showModal();
 let last=dateKey();setInterval(()=>{if(dateKey()!==last){last=dateKey();updateDates();renderLessons();renderAdhkar();updateProgress();if($("#page-quran").classList.contains("active"))updateQuranPortion();notifyContent();prayerTimes()}},30000)
}
function registerSW(){if("serviceWorker"in navigator)navigator.serviceWorker.register("./sw.js").catch(e=>console.error("تعذر تسجيل Service Worker",e))}
document.addEventListener("DOMContentLoaded",init);
