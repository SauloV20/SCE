const API_BASE = '/api';
let usuarios = [];
let usuarioAlvoSenhaId = null;

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}
function fmtDate(iso){
  return new Date(iso).toLocaleDateString('pt-BR');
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
  if(res.status === 403){
    // sessão válida mas sem privilégio de administrador
    window.location.href = '/';
    throw new Error('Acesso restrito');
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
    if(data.role !== 'admin'){
      window.location.href = '/';
      return false;
    }
    const badge = document.getElementById('userBadge');
    if(badge) badge.textContent = data.nome || data.usuario || '';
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

async function loadUsuarios(){
  try{
    const data = await api('/admin/usuarios');
    usuarios = data.usuarios || [];
    render();
  }catch(e){
    showToast('Erro ao carregar usuários.');
    console.error(e);
  }
}

function render(){
  const body = document.getElementById('usuariosBody');
  body.innerHTML = '';
  usuarios.forEach(u=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td data-label="Nome">${escapeHtml(u.nome)}</td>
      <td data-label="Usuário" class="mono">${escapeHtml(u.usuario)}</td>
      <td data-label="Papel"><span class="role-chip ${u.role}">${u.role === 'admin' ? 'Administrador' : 'Técnico'}</span></td>
      <td data-label="Status">
        <span class="status-dot-inline" style="background:${u.ativo ? 'var(--st-resolvido)' : 'var(--text-faint)'}"></span>${u.ativo ? 'Ativo' : 'Inativo'}
      </td>
      <td data-label="Criado em" class="mono" style="color:var(--text-faint); font-size:12px;">${fmtDate(u.criado_em)}</td>
      <td data-label="Ações"></td>
    `;
    const acoes = tr.querySelector('td:last-child');

    const btnRole = document.createElement('button');
    btnRole.className = 'btn-ghost';
    btnRole.style.cssText = 'padding:6px 10px; font-size:12px; margin-right:6px;';
    btnRole.textContent = u.role === 'admin' ? 'Tornar técnico' : 'Tornar admin';
    btnRole.addEventListener('click', ()=> alterarUsuario(u.id, { role: u.role === 'admin' ? 'tecnico' : 'admin' }));

    const btnAtivo = document.createElement('button');
    btnAtivo.className = 'btn-ghost';
    btnAtivo.style.cssText = 'padding:6px 10px; font-size:12px; margin-right:6px;';
    btnAtivo.textContent = u.ativo ? 'Desativar' : 'Ativar';
    btnAtivo.addEventListener('click', ()=> alterarUsuario(u.id, { ativo: !u.ativo }));

    const btnSenha = document.createElement('button');
    btnSenha.className = 'btn-ghost';
    btnSenha.style.cssText = 'padding:6px 10px; font-size:12px; margin-right:6px;';
    btnSenha.textContent = 'Redefinir senha';
    btnSenha.addEventListener('click', ()=> abrirRedefinirSenha(u));

    const btnExcluir = document.createElement('button');
    btnExcluir.className = 'btn-ghost';
    btnExcluir.style.cssText = 'padding:6px 10px; font-size:12px; border-color:var(--danger); color:var(--danger);';
    btnExcluir.textContent = 'Excluir';
    btnExcluir.addEventListener('click', ()=> excluirUsuario(u));

    acoes.append(btnRole, btnAtivo, btnSenha, btnExcluir);
    body.appendChild(tr);
  });
}

async function alterarUsuario(id, payload){
  try{
    await api(`/admin/usuarios/${id}`, { method:'PATCH', body: JSON.stringify(payload) });
    showToast('Usuário atualizado.');
    await loadUsuarios();
  }catch(e){
    showToast(e.message || 'Erro ao atualizar usuário.');
  }
}

async function excluirUsuario(u){
  if(!confirm(`Excluir o usuário "${u.nome}"? Esta ação não pode ser desfeita.`)) return;
  try{
    await api(`/admin/usuarios/${u.id}`, { method:'DELETE' });
    showToast('Usuário excluído.');
    await loadUsuarios();
  }catch(e){
    showToast(e.message || 'Erro ao excluir usuário.');
  }
}

function abrirRedefinirSenha(u){
  usuarioAlvoSenhaId = u.id;
  document.getElementById('senhaSub').textContent = `${u.nome} (${u.usuario})`;
  document.getElementById('novaSenhaInput').value = '';
  openOverlay('overlaySenha');
}

document.getElementById('btnConfirmarSenha').addEventListener('click', async ()=>{
  const novaSenha = document.getElementById('novaSenhaInput').value;
  if(novaSenha.length < 8){
    showToast('A senha deve ter ao menos 8 caracteres.');
    return;
  }
  try{
    await api(`/admin/usuarios/${usuarioAlvoSenhaId}`, { method:'PATCH', body: JSON.stringify({ novaSenha }) });
    closeOverlay('overlaySenha');
    showToast('Senha redefinida com sucesso.');
  }catch(e){
    showToast(e.message || 'Erro ao redefinir senha.');
  }
});

document.getElementById('btnCriarUsuario').addEventListener('click', async ()=>{
  const nome = document.getElementById('nNome').value.trim();
  const usuario = document.getElementById('nUsuario').value.trim();
  const senha = document.getElementById('nSenha').value;
  const role = document.getElementById('nRole').value;
  if(!nome || !usuario){
    showToast('Preencha nome e usuário.');
    return;
  }
  if(senha.length < 8){
    showToast('A senha deve ter ao menos 8 caracteres.');
    return;
  }
  try{
    await api('/admin/usuarios', { method:'POST', body: JSON.stringify({ nome, usuario, senha, role }) });
    document.getElementById('nNome').value = '';
    document.getElementById('nUsuario').value = '';
    document.getElementById('nSenha').value = '';
    document.getElementById('nRole').value = 'tecnico';
    showToast('Usuário criado com sucesso.');
    await loadUsuarios();
  }catch(e){
    showToast(e.message || 'Erro ao criar usuário.');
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
  await loadUsuarios();
}
init();
