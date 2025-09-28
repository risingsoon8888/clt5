// ===== Config =====
const CONFIG = {
  MODE: 'gas',
  GAS_ENDPOINT: {
    POST: 'https://script.google.com/macros/s/AKfycbzEy46Acn3IvDLbS9UqeeFVr0MmLPcippFNZxLGCCvi0RGg1SWTXI9vtsM8upBdTF3UdA/exec',
    GET:  'https://script.google.com/macros/s/AKfycbzEy46Acn3IvDLbS9UqeeFVr0MmLPcippFNZxLGCCvi0RGg1SWTXI9vtsM8upBdTF3UdA/exec'
  },
  STORAGE_KEYS: { VOTES: 'th_votes_v1' }
};
const ADMIN_PASS = '654321';

// ===== Utils =====
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const fmtTime = (ts) => {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}.${pad(d.getMonth()+1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function escapeHtml(str=''){
  return String(str).replace(/[&<>"]/g, (s) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[s] || s));
}

// ===== Local vote record =====
function getVotesLocal(){ try { return JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEYS.VOTES) || '{}'); } catch { return {}; } }
function localMarkVoted(id){ const v=getVotesLocal(); v[id]=true; localStorage.setItem(CONFIG.STORAGE_KEYS.VOTES, JSON.stringify(v)); }
function hasVotedLocal(id){ return !!getVotesLocal()[id]; }

// ===== GAS backend (CORS-safe: no custom headers) =====
async function readPostsRemote(){ const r=await fetch(CONFIG.GAS_ENDPOINT.GET, {method:'GET'}); if(!r.ok) throw new Error('GET failed'); return r.json(); }
async function writePostRemote(post){ const r=await fetch(CONFIG.GAS_ENDPOINT.POST,{method:'POST',body:JSON.stringify({action:'add',post})}); if(!r.ok) throw new Error('POST failed'); }
async function voteRemote(id){ const r=await fetch(CONFIG.GAS_ENDPOINT.POST,{method:'POST',body:JSON.stringify({action:'vote',id})}); if(!r.ok) throw new Error('VOTE failed'); }
async function adminRemote(action, payload){ const b=Object.assign({action}, payload||{}); b.admin_pass=ADMIN_PASS; const r=await fetch(CONFIG.GAS_ENDPOINT.POST,{method:'POST',body:JSON.stringify(b)}); if(!r.ok) throw new Error('ADMIN failed'); }

// ===== Repo interface =====
async function loadPosts(){ return await readPostsRemote(); }
async function addPost(text){ const p={ id:uid(), text, ts:Date.now(), votes:0, pinned:false }; await writePostRemote(p); return p; }
async function votePost(id){ if(hasVotedLocal(id)) return {ok:false}; await voteRemote(id); localMarkVoted(id); return {ok:true}; }
async function setPinned(id,pinned){ await adminRemote('pin',{id,pinned}); }
async function removePost(id){ await adminRemote('delete',{id}); }

// ===== Sorting =====
function sortPosts(list, mode='hot'){
  return list.slice().sort((a,b)=>{
    if(!!b.pinned-!!a.pinned) return (!!b.pinned-!!a.pinned);
    if(mode==='new') return (b.ts||0)-(a.ts||0);
    const v=(b.votes||0)-(a.votes||0); if(v!==0) return v; return (b.ts||0)-(a.ts||0);
  });
}

// ===== UI: Public =====
async function renderPublic(){
  if(!$('#postList')) return;
  // 오프라인 QR: index.html의 <img src="qr.png">가 자동 표시됨.
  // 파일이 없으면 큰 URL 텍스트 폴백이 보임.
  const btn = $('#btnOpenLink');
  if (btn) btn.addEventListener('click', () => window.open(window.location.href,'_blank'));

  let sortMode='hot';
  const listEl=$('#postList'); const emptyEl=$('#emptyState');

  async function refresh(){
    try{
      const posts=sortPosts(await loadPosts(), sortMode);
      listEl.innerHTML='';
      if(!posts.length) emptyEl.style.display='block'; else emptyEl.style.display='none';
      posts.forEach(p=>{
        const li=document.createElement('li'); li.className='post';
        li.innerHTML=`
          <div class="vote">
            <button class="btn" data-up="${p.id}" ${hasVotedLocal(p.id)?'disabled':''}>▲</button>
            <div class="count">${p.votes||0}</div>
          </div>
          <div class="body">
            ${escapeHtml(p.text)}
            <div class="meta">
              <span class="muted">${fmtTime(p.ts)}</span>
              ${p.pinned?'<span class="badge pin">상단 고정</span>':''}
            </div>
          </div>
          <div></div>`;
        listEl.appendChild(li);
      });
      listEl.querySelectorAll('button[data-up]').forEach(btn=>btn.addEventListener('click', async (e)=>{
        const id=e.currentTarget.getAttribute('data-up');
        const r=await votePost(id); if(r.ok) refresh();
      }));
    }catch(err){ console.error(err); }
  }

  $$('input[name="sort"]').forEach(r=>r.addEventListener('change', ()=>{ sortMode=document.querySelector('input[name="sort"]:checked').value; refresh(); }));
  $('#askForm')?.addEventListener('submit', async (e)=>{ e.preventDefault(); const text=$('#askInput').value.trim(); if(text.length<2) return; await addPost(text); $('#askInput').value=''; refresh(); });

  refresh();
  setInterval(refresh,3000);
}

// ===== UI: Admin =====
async function renderAdmin(){
  if(!$('#adminList')) return;
  const modeLabel=$('#modeLabel'); if(modeLabel) modeLabel.textContent=CONFIG.MODE;

  let sortMode='hot';
  const listEl=$('#adminList'); const emptyEl=$('#emptyState');

  async function refresh(){
    try{
      const posts=sortPosts(await loadPosts(), sortMode);
      listEl.innerHTML='';
      if(!posts.length) emptyEl.style.display='block'; else emptyEl.style.display='none';
      posts.forEach(p=>{
        const li=document.createElement('li'); li.className='post';
        li.innerHTML=`
          <div class="body">${escapeHtml(p.text)}
            <div class="meta"><span class="muted">${fmtTime(p.ts)}</span> · <b>${p.votes||0}</b>표 ${p.pinned?'<span class="badge pin">상단 고정</span>':''}</div>
          </div>
          <div class="admin-actions">
            <button class="btn pin" data-pin="${p.id}">${p.pinned?'고정해제':'상단고정'}</button>
            <button class="btn danger" data-del="${p.id}">삭제</button>
          </div>
          <div></div><div></div>`;
        listEl.appendChild(li);
      });
      listEl.querySelectorAll('button[data-pin]').forEach(btn=>btn.addEventListener('click', async (e)=>{
        const id=e.currentTarget.getAttribute('data-pin');
        const willPin = e.currentTarget.textContent.includes('상단고정');
        await setPinned(id, willPin); refresh();
      }));
      listEl.querySelectorAll('button[data-del]').forEach(btn=>btn.addEventListener('click', async (e)=>{
        const id=e.currentTarget.getAttribute('data-del');
        if(!confirm('정말 삭제할까요?')) return;
        await removePost(id); refresh();
      }));
    }catch(err){ console.error(err); }
  }

  $('#btnSortHot')?.addEventListener('click', ()=>{ sortMode='hot'; refresh(); });
  $('#btnSortNew')?.addEventListener('click', ()=>{ sortMode='new'; refresh(); });
  $('#btnExport')?.addEventListener('click', async ()=>{
    const posts=sortPosts(await loadPosts(),'new');
    const rows=[['id','timestamp','text','votes','pinned']].concat(posts.map(p=>[p.id,fmtTime(p.ts),p.text.replace(/\\n/g,' '),p.votes||0,p.pinned?1:0]));
    const csv=rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='questions.csv'; document.body.appendChild(a); a.click(); a.remove();
  });

  refresh();
  setInterval(refresh,3000);
}

// ===== Boot =====
document.addEventListener('DOMContentLoaded', ()=>{ renderPublic(); renderAdmin(); });
