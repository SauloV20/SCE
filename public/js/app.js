const API_BASE = '/api';
let state = { tickets: [] };
let currentTicketId = null;
let activeStatusFilter = 'todos';
let activePrioFilter = null;

const catShort = { 'Acesso / Senha':'Acesso' };
const prioColorVar = { 'Baixa':'--pr-baixa','Média':'--pr-media','Alta':'--pr-alta','Crítica':'--pr-critica' };
const statusColorVar = { 'Aberto':'--st-aberto','Em andamento':'--st-andamento','Aguardando':'--st-aguardando','Resolvido':'--st-resolvido','Fechado':'--st-fechado' };
const prioRank = { 'Crítica':4,'Alta':3,'Média':2,'Baixa':1 };

function pad(n){ return String(n).padStart(4,'0'); }
function fmtId(n){ return 'TI-' + pad(n); }
function fmtDateTime(iso){
  const d = new Date(iso);
  return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
}
function isToday(iso){
  const d = new Date(iso), t = new Date();
  return d.getDate()===t.getDate() && d.getMonth()===t.getMonth() && d.getFullYear()===t.getFullYear();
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
    if(badge) badge.textContent = data.nome || data.usuario ? `${data.nome || data.usuario}` : '';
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

async function loadData(){
  const ok = await checkSession();
  if(!ok) return;
  try{
    const data = await api('/tickets');
    state.tickets = data.tickets || [];
  }catch(e){
    showToast('Erro ao carregar chamados do servidor.');
    console.error(e);
    state.tickets = [];
  }
  render();
}

function getFilteredTickets(){
  let list = [...state.tickets];
  if(activeStatusFilter !== 'todos') list = list.filter(t=> t.status === activeStatusFilter);
  if(activePrioFilter) list = list.filter(t=> t.prioridade === activePrioFilter);
  const cat = document.getElementById('filterCategoria').value;
  if(cat) list = list.filter(t=> t.categoria === cat);
  const q = document.getElementById('searchInput').value.trim().toLowerCase();
  if(q){
    list = list.filter(t=>
      t.titulo.toLowerCase().includes(q) ||
      t.solicitante.toLowerCase().includes(q) ||
      fmtId(t.id).toLowerCase().includes(q)
    );
  }
  const sort = document.getElementById('sortSelect').value;
  if(sort === 'recentes') list.sort((a,b)=> new Date(b.atualizado_em) - new Date(a.atualizado_em));
  else if(sort === 'antigos') list.sort((a,b)=> new Date(a.atualizado_em) - new Date(b.atualizado_em));
  else if(sort === 'prioridade') list.sort((a,b)=> prioRank[b.prioridade]-prioRank[a.prioridade]);
  return list;
}

function render(){
  const tickets = state.tickets;
  document.getElementById('cnt-todos').textContent = tickets.length;
  ['Aberto','Em andamento','Aguardando','Resolvido','Fechado'].forEach(s=>{
    document.getElementById('cnt-'+s).textContent = tickets.filter(t=>t.status===s).length;
  });
  document.getElementById('cnt-pr-Crítica').textContent = tickets.filter(t=>t.prioridade==='Crítica' && t.status!=='Fechado' && t.status!=='Resolvido').length;
  document.getElementById('cnt-pr-Alta').textContent = tickets.filter(t=>t.prioridade==='Alta' && t.status!=='Fechado' && t.status!=='Resolvido').length;

  document.getElementById('statAbertos').textContent = tickets.filter(t=>t.status==='Aberto').length;
  document.getElementById('statAndamento').textContent = tickets.filter(t=>t.status==='Em andamento').length;
  document.getElementById('statResolvidosHoje').textContent = tickets.filter(t=> (t.status==='Resolvido') && isToday(t.atualizado_em)).length;
  document.getElementById('statTotal').textContent = tickets.length;

  const list = getFilteredTickets();
  const body = document.getElementById('ticketsBody');
  const empty = document.getElementById('emptyState');
  body.innerHTML = '';
  if(list.length === 0){
    empty.style.display = 'block';
  } else {
    empty.style.display = 'none';
    list.forEach(t=>{
      const tr = document.createElement('tr');
      tr.addEventListener('click', ()=> openDetalhe(t.id));
      tr.innerHTML = `
        <td data-label="Chamado">
          <div class="id-badge">
            <span class="prio-strip" style="background:var(${prioColorVar[t.prioridade]})"></span>
            <div>
              <div class="ttl">${escapeHtml(t.titulo)}</div>
              <div class="sub">${fmtId(t.id)}</div>
            </div>
          </div>
        </td>
        <td data-label="Solicitante">${escapeHtml(t.solicitante)}${t.setor ? '<div class="sub">'+escapeHtml(t.setor)+'</div>' : ''}</td>
        <td data-label="Categoria">${escapeHtml(t.categoria)}</td>
        <td data-label="Prioridade"><span class="badge" style="color:var(${prioColorVar[t.prioridade]}); border-color:var(${prioColorVar[t.prioridade]})"><span class="bdot" style="background:var(${prioColorVar[t.prioridade]})"></span>${t.prioridade}</span></td>
        <td data-label="Status"><span class="badge" style="color:var(${statusColorVar[t.status]}); border-color:var(${statusColorVar[t.status]})"><span class="bdot" style="background:var(${statusColorVar[t.status]})"></span>${t.status}</span></td>
        <td data-label="Técnico">${t.tecnico ? escapeHtml(t.tecnico) : '<span style="color:var(--text-faint)">não atribuído</span>'}</td>
        <td data-label="Atualizado" class="mono" style="color:var(--text-faint); font-size:12px;">${fmtDateTime(t.atualizado_em)}</td>
      `;
      body.appendChild(tr);
    });
  }
}

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// ---------- Sidebar filters ----------
document.querySelectorAll('.side-item[data-status]').forEach(el=>{
  el.addEventListener('click', ()=>{
    document.querySelectorAll('.side-item[data-status]').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.side-item[data-prio]').forEach(x=>x.classList.remove('active'));
    el.classList.add('active');
    activeStatusFilter = el.getAttribute('data-status');
    activePrioFilter = null;
    render();
  });
});
document.querySelectorAll('.side-item[data-prio]').forEach(el=>{
  el.addEventListener('click', ()=>{
    document.querySelectorAll('.side-item[data-status]').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.side-item[data-prio]').forEach(x=>x.classList.remove('active'));
    el.classList.add('active');
    activePrioFilter = el.getAttribute('data-prio');
    activeStatusFilter = 'todos';
    render();
  });
});
document.getElementById('searchInput').addEventListener('input', render);
document.getElementById('filterCategoria').addEventListener('change', render);
document.getElementById('sortSelect').addEventListener('change', render);

// ---------- Novo chamado ----------
function abrirNovoChamado(){
  ['fTitulo','fSolicitante','fSetor','fDescricao','fTecnico'].forEach(id=> document.getElementById(id).value='');
  document.getElementById('fCategoria').value = 'Hardware';
  document.getElementById('fPrioridade').value = 'Média';
  openOverlay('overlayNovo');
  setTimeout(()=> document.getElementById('fTitulo').focus(), 50);
}
document.getElementById('btnNovo').addEventListener('click', abrirNovoChamado);
document.getElementById('fabNovo')?.addEventListener('click', abrirNovoChamado);

document.getElementById('btnSalvarNovo').addEventListener('click', async ()=>{
  const titulo = document.getElementById('fTitulo').value.trim();
  const solicitante = document.getElementById('fSolicitante').value.trim();
  if(!titulo || !solicitante){
    showToast('Preencha ao menos o título e o solicitante.');
    return;
  }
  const payload = {
    titulo,
    solicitante,
    setor: document.getElementById('fSetor').value.trim(),
    categoria: document.getElementById('fCategoria').value,
    prioridade: document.getElementById('fPrioridade').value,
    descricao: document.getElementById('fDescricao').value.trim(),
    tecnico: document.getElementById('fTecnico').value.trim(),
  };
  try{
    const data = await api('/tickets', { method:'POST', body: JSON.stringify(payload) });
    closeOverlay('overlayNovo');
    await loadData();
    showToast(`Chamado ${fmtId(data.ticket.id)} registrado com sucesso.`);
  }catch(e){
    showToast('Erro ao registrar chamado.');
    console.error(e);
  }
});

// ---------- Detalhe ----------
function openDetalhe(id){
  const t = state.tickets.find(x=>x.id===id);
  if(!t) return;
  currentTicketId = id;
  document.getElementById('dTitulo').textContent = t.titulo;
  document.getElementById('dSub').textContent = `${fmtId(t.id)} · atualizado em ${fmtDateTime(t.atualizado_em)}`;
  document.getElementById('dSolicitante').textContent = t.solicitante;
  document.getElementById('dSetor').textContent = t.setor || '—';
  document.getElementById('dCategoria').textContent = t.categoria;
  document.getElementById('dCriado').textContent = fmtDateTime(t.criado_em);
  document.getElementById('dDescricao').textContent = t.descricao || 'Sem descrição fornecida.';
  document.getElementById('dStatusSelect').value = t.status;
  document.getElementById('dPrioridadeSelect').value = t.prioridade;
  document.getElementById('dTecnicoInput').value = t.tecnico || '';
  renderComentarios(t);
  document.getElementById('dComentarioInput').value = '';
  openOverlay('overlayDetalhe');
}

function renderComentarios(t){
  const wrap = document.getElementById('dComentarios');
  wrap.innerHTML = '';
  if(!t.comentarios || t.comentarios.length === 0){
    wrap.innerHTML = '<div style="color:var(--text-faint); font-size:13px; margin-bottom:10px;">Nenhum comentário ainda.</div>';
    return;
  }
  [...t.comentarios].reverse().forEach(c=>{
    const div = document.createElement('div');
    div.className = 'comment';
    div.innerHTML = `<div class="cmeta"><span>${escapeHtml(c.autor || 'Sistema')}</span><span>${fmtDateTime(c.data)}</span></div><div class="ctext">${escapeHtml(c.texto)}</div>`;
    wrap.appendChild(div);
  });
}

document.getElementById('btnAddComentario').addEventListener('click', async ()=>{
  const t = state.tickets.find(x=>x.id===currentTicketId);
  if(!t) return;
  const val = document.getElementById('dComentarioInput').value.trim();
  if(!val) return;
  try{
    const data = await api(`/tickets/${t.id}/comentarios`, {
      method:'POST',
      body: JSON.stringify({ texto: val, autor: t.tecnico || 'Equipe TI' })
    });
    const idx = state.tickets.findIndex(x=>x.id===t.id);
    if(idx>-1) state.tickets[idx] = data.ticket;
    renderComentarios(data.ticket);
    document.getElementById('dComentarioInput').value = '';
    document.getElementById('dSub').textContent = `${fmtId(data.ticket.id)} · atualizado em ${fmtDateTime(data.ticket.atualizado_em)}`;
    render();
  }catch(e){
    showToast('Erro ao adicionar comentário.');
    console.error(e);
  }
});

document.getElementById('btnSalvarDetalhe').addEventListener('click', async ()=>{
  const t = state.tickets.find(x=>x.id===currentTicketId);
  if(!t) return;
  const payload = {
    status: document.getElementById('dStatusSelect').value,
    prioridade: document.getElementById('dPrioridadeSelect').value,
    tecnico: document.getElementById('dTecnicoInput').value.trim(),
  };
  try{
    const data = await api(`/tickets/${t.id}`, { method:'PATCH', body: JSON.stringify(payload) });
    closeOverlay('overlayDetalhe');
    await loadData();
    showToast(`Chamado ${fmtId(data.ticket.id)} atualizado.`);
  }catch(e){
    showToast('Erro ao atualizar chamado.');
    console.error(e);
  }
});

document.getElementById('btnExcluir').addEventListener('click', async ()=>{
  if(!confirm('Tem certeza que deseja excluir este chamado? Esta ação não pode ser desfeita.')) return;
  try{
    await api(`/tickets/${currentTicketId}`, { method:'DELETE' });
    closeOverlay('overlayDetalhe');
    await loadData();
    showToast('Chamado excluído.');
  }catch(e){
    showToast('Erro ao excluir chamado.');
    console.error(e);
  }
});

// ---------- Clock ----------
function tickClock(){
  const now = new Date();
  document.getElementById('clockText').textContent = now.toLocaleDateString('pt-BR') + ' · ' + now.toLocaleTimeString('pt-BR');
}
tickClock();
setInterval(tickClock, 1000);

// ---------- Init ----------
loadData();