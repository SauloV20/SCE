document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const usuario = document.getElementById('usuario').value.trim();
  const senha = document.getElementById('senha').value;
  const errEl = document.getElementById('loginError');
  const btn = e.target.querySelector('button[type="submit"]');
  errEl.textContent = '';
  btn.disabled = true;
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, senha }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      window.location.href = '/';
    } else {
      errEl.textContent = data.error || 'Falha ao entrar.';
    }
  } catch (err) {
    errEl.textContent = 'Erro de conexão com o servidor.';
  } finally {
    btn.disabled = false;
  }
});
