const API_BASE = '/api';
let tickets = [];
let currentTicketId = null;

const prioColorVar = { 'Baixa':'--pr-baixa','Média':'--pr-media','Alta':'--pr-alta','Crítica':'--pr-critica' };
const statusColorVar = { 'Aberto':'--st-aberto','Em andamento':'--st-andamento','Aguardando':'--st-aguardando','Resolvido':'--st-resolvido','Fechado':'--st-fechado' };

function pad(n){ return String(n).padStart(4,'0'); }
function fmtId(n){ return 'TI-' + pad(n); }
function fmtDateTime(iso){
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
}
function fmtHoras(h){
  if(h === null || h === undefined) return '—';
  if(h < 1) return Math.round(h*60) + ' min';
  if(h < 48) return h.toFixed(1) + ' h';
  return (h/24).toFixed(1) + ' dias';
}
function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}
function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast._tm);
  showToast._tm = setTimeout(()=> t.classList.remove('show'), 2600);
}
function openOverlay(id){ document.getElementById(id).classList.add('show'); }
function closeOverlay(id){ document.getElementById(id).classList.remove('show'); }
document.querySelectorAll('[data-close]').forEach(btn=>{
  btn.addEventListener('click', ()=> closeOverlay(btn.getAttribute('data-close')));
});
document.querySelectorAll('.overlay').forEach(ov=>{
  ov.addEventListener('click', (e)=>{ if(e.target===ov) ov.classList.remove('show'); });
});

async function api(path, options = {}){
  const res = await fetch(API_BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if(res.status === 401){
    window.location.href = '/login.html';
    throw new Error('Não autenticado');
  }
  const data = await res.json().catch(()=>({}));
  if(!res.ok){
    throw new Error(data.error || 'Erro na requisição.');
  }
  return data;
}

async function checkSession(){
  try{
    const data = await api('/session');
    if(!data.authenticated){
      window.location.href = '/login.html';
      return false;
    }
    const badge = document.getElementById('userBadge');
    if(badge) badge.textContent = data.nome || data.usuario || '';
    const navAdmin = document.getElementById('navAdmin');
    if(navAdmin && data.role === 'admin') navAdmin.style.display = '';
    return true;
  }catch(e){
    window.location.href = '/login.html';
    return false;
  }
}

document.getElementById('btnLogout')?.addEventListener('click', async ()=>{
  try{ await api('/logout', { method:'POST' }); }catch(e){}
  window.location.href = '/login.html';
});

function renderBars(containerId, dict, colorMap){
  const el = document.getElementById(containerId);
  el.innerHTML = '';
  const entries = Object.entries(dict);
  const max = Math.max(1, ...entries.map(([,v])=>v));
  if(entries.every(([,v])=> v===0)){
    el.innerHTML = '<div style="color:var(--text-faint); font-size:13px;">Sem dados no momento.</div>';
    return;
  }
  entries.forEach(([label, val])=>{
    const color = colorMap && colorMap[label] ? `var(${colorMap[label]})` : 'var(--accent)';
    const row = document.createElement('div');
    row.className = 'bar-row';
    row.innerHTML = `
      <div class="lbl">${escapeHtml(label)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${(val/max*100).toFixed(0)}%; background:${color}"></div></div>
      <div class="val">${val}</div>
    `;
    el.appendChild(row);
  });
}

async function loadDashboard(){
  try{
    const d = await api('/dashboard');
    document.getElementById('statAtivos').textContent = d.chamadosAtivos;
    document.getElementById('statResolvidosHoje').textContent = d.resolvidosHoje;
    document.getElementById('statTempoMedio').textContent = fmtHoras(d.tempoMedioResolucaoHoras);
    document.getElementById('statMaisAntigo').textContent = d.maisAntigoAberto ? fmtDateTime(d.maisAntigoAberto) : 'nenhum';

    renderBars('barsPrioridade', d.porPrioridadeAtiva, {
      'Baixa':'--pr-baixa','Média':'--pr-media','Alta':'--pr-alta','Crítica':'--pr-critica'
    });
    renderBars('barsCategoria', d.porCategoria);
    renderBars('barsTecnico', d.porTecnico);
  }catch(e){
    showToast('Erro ao carregar indicadores.');
    console.error(e);
  }
}

async function loadTickets(){
  try{
    const data = await api('/tickets');
    tickets = data.tickets || [];
  }catch(e){
    showToast('Erro ao carregar chamados.');
    console.error(e);
    tickets = [];
  }
  renderListas();
}

function renderListas(){
  const pendentes = tickets
    .filter(t=> t.status !== 'Resolvido' && t.status !== 'Fechado')
    .sort((a,b)=> new Date(a.criado_em) - new Date(b.criado_em));

  const wrap = document.getElementById('listaParaFinalizar');
  const empty = document.getElementById('finalizarEmpty');
  wrap.innerHTML = '';
  if(pendentes.length === 0){
    empty.style.display = 'block';
  }else{
    empty.style.display = 'none';
    pendentes.forEach(t=>{
      const div = document.createElement('div');
      div.className = 'finalizar-item';
      div.innerHTML = `
        <div class="info">
          <div class="ttl">${escapeHtml(t.titulo)} <span class="sub">${fmtId(t.id)}</span></div>
          <div class="sub">${escapeHtml(t.solicitante)}${t.setor ? ' · '+escapeHtml(t.setor) : ''} · <span class="badge" style="color:var(${statusColorVar[t.status]}); border-color:var(${statusColorVar[t.status]})">${t.status}</span></div>
        </div>
        <div class="actions">
          <button class="btn-primary" data-id="${t.id}">Finalizar</button>
        </div>
      `;
      div.querySelector('button').addEventListener('click', ()=> abrirFinalizar(t.id));
      wrap.appendChild(div);
    });
  }

  const finalizados = tickets
    .filter(t=> t.finalizado_em)
    .sort((a,b)=> new Date(b.finalizado_em) - new Date(a.finalizado_em))
    .slice(0, 8);
  const wrap2 = document.getElementById('listaFinalizados');
  wrap2.innerHTML = '';
  if(finalizados.length === 0){
    wrap2.innerHTML = '<div style="color:var(--text-faint); font-size:13px;">Nenhum chamado finalizado ainda.</div>';
  }else{
    finalizados.forEach(t=>{
      const div = document.createElement('div');
      div.className = 'finalizar-item';
      div.innerHTML = `
        <div class="info">
          <div class="ttl">${escapeHtml(t.titulo)} <span class="sub">${fmtId(t.id)}</span></div>
          <div class="sub">${escapeHtml(t.finalizado_por || '—')} · ${fmtDateTime(t.finalizado_em)} · <span class="badge" style="color:var(${statusColorVar[t.status]}); border-color:var(${statusColorVar[t.status]})">${t.status}</span></div>
        </div>
      `;
      wrap2.appendChild(div);
    });
  }
}

function abrirFinalizar(id){
  const t = tickets.find(x=>x.id===id);
  if(!t) return;
  currentTicketId = id;
  document.getElementById('fzTitulo').textContent = t.titulo;
  document.getElementById('fzSub').textContent = `${fmtId(t.id)} · solicitado por ${t.solicitante}`;
  document.getElementById('fzStatus').value = 'Resolvido';
  document.getElementById('fzResolucao').value = '';
  openOverlay('overlayFinalizar');
  setTimeout(()=> document.getElementById('fzResolucao').focus(), 50);
}

document.getElementById('btnConfirmarFinalizar').addEventListener('click', async ()=>{
  const resolucao = document.getElementById('fzResolucao').value.trim();
  if(!resolucao){
    showToast('Descreva como o chamado foi resolvido.');
    return;
  }
  try{
    await api(`/tickets/${currentTicketId}/finalizar`, {
      method:'PATCH',
      body: JSON.stringify({ status: document.getElementById('fzStatus').value, resolucao })
    });
    closeOverlay('overlayFinalizar');
    showToast('Chamado finalizado com sucesso.');
    await Promise.all([loadDashboard(), loadTickets()]);
  }catch(e){
    showToast('Erro ao finalizar chamado.');
    console.error(e);
  }
});

function tickClock(){
  const now = new Date();
  document.getElementById('clockText').textContent = now.toLocaleDateString('pt-BR') + ' · ' + now.toLocaleTimeString('pt-BR');
}
tickClock();
setInterval(tickClock, 1000);

async function init(){
  const ok = await checkSession();
  if(!ok) return;
  await Promise.all([loadDashboard(), loadTickets()]);
}
init();
