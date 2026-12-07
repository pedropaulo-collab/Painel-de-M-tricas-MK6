(() => {
  const storageKey = 'mk6-closers-acesso-v1';
  const file = new URL('dados/registros.enc.json', document.baseURI);
  const interval = 60000;
  const slot = () => Math.floor(Date.now() / interval);
  let activeKey = null, currentIv = '', lastSlot = -1, refreshing = false;
  async function loadData(currentSlot) {
    const url = new URL(file);
    url.searchParams.set('cut', String(currentSlot));
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) throw Error('Base indisponível.');
    return response.json();
  }
  const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
  const remembered = () => {
    try { return localStorage.getItem(storageKey) || ''; }
    catch { return ''; }
  };

  async function importKey(key) {
    const value = key.replaceAll('-', '').replace(/\s/g, '').toLowerCase();
    if (!/^[0-9a-f]{32}$/.test(value)) throw Error('Chave inválida.');
    const raw = Uint8Array.from(value.match(/../g), x => parseInt(x, 16));
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  }

  async function decrypt(aes, data) {
    const payload = await crypto.subtle.decrypt({name:'AES-GCM', iv:bytes(data.iv)}, aes, bytes(data.content));
    const rows = JSON.parse(new TextDecoder().decode(payload));
    if (!Array.isArray(rows)) throw Error('Base inválida.');
    return rows;
  }

  async function unlock(value, data) {
    const aes = await importKey(value);
    const rows = await decrypt(aes, data);
    activeKey = aes;
    currentIv = data.iv;
    return rows;
  }

  function acompanhar(atualizar) {
    async function verificar() {
      const now = slot(), key = activeKey;
      if (!key || document.hidden || refreshing || now === lastSlot) return;
      refreshing = true;
      lastSlot = now;
      try {
        const data = await loadData(now);
        if (key !== activeKey || data.iv === currentIv) return;
        const rows = await decrypt(key, data);
        if (key !== activeKey) return;
        atualizar(rows);
        currentIv = data.iv;
      } catch {
        // Rede indisponível ou nova base ainda não utilizável: mantenha o último corte aberto.
      } finally {
        refreshing = false;
      }
    }
    document.addEventListener('visibilitychange', verificar);
    window.addEventListener('focus', verificar);
    window.setInterval(verificar, interval);
    verificar();
  }

  async function abrir(root) {
    root.innerHTML = '<main class="mk6-gate"><h1>Carregando o painel de Closers…</h1></main>';
    lastSlot = slot();
    const data = await loadData(lastSlot);
    const key = remembered();
    if (key) {
      try { return await unlock(key,data); } catch { /* Solicita a chave novamente. */ }
    }
    return new Promise(resolve => {
      root.innerHTML = '<main class="mk6-gate"><p>MK6 · GESTÃO COMERCIAL</p><h1>Painel de Closers</h1><p>Digite a chave de acesso para abrir as métricas.</p><form><label for="mk6-chave">Chave de acesso</label><input id="mk6-chave" type="password" required autocomplete="off" spellcheck="false" autocapitalize="off"><label class="mk6-remember"><input type="checkbox" id="mk6-lembrar" checked> Lembrar neste navegador</label><button type="submit">Abrir painel</button><p role="status"></p></form></main>';
      const form = root.querySelector('form');
      const input = form.querySelector('#mk6-chave');
      const status = form.querySelector('[role=status]');
      const submit = form.querySelector('button');
      form.onsubmit = async event => {
        event.preventDefault();
        submit.disabled = true;
        status.textContent = '';
        try {
          const rows = await unlock(input.value, data);
          try {
            if (form.querySelector('#mk6-lembrar').checked) localStorage.setItem(storageKey,input.value);
            else localStorage.removeItem(storageKey);
          } catch { /* Armazenamento desativado. */ }
          resolve(rows);
        } catch {
          status.textContent = 'A chave não abriu a base. Confira e tente de novo.';
          input.select();
        } finally {
          submit.disabled = false;
        }
      };
      input.focus();
    });
  }

  window.mk6Acesso = {abrir, acompanhar, sair() {
    activeKey = null;
    try {localStorage.removeItem(storageKey);} finally {location.reload();}
  }};
})();
