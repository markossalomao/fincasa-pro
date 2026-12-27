/**
  * const GAS_API_URL = 'https://tinyurl.com/financasapro';
*/

/**
 * =========================================================================
 * app.js — FinCasa Pro (GitHub Pages)
 * =========================================================================
 */

  const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbxLfGVRzNbxSnUIR0nYS2Ndcq5iQIRHJ-z6glu9c__Q0OrjbvrsgvJRAVF6GPszkoA/exec';

  const memoryStore = {};
  const safeStorage = {
    get(key) {
      try { return window.localStorage.getItem(key); }
      catch (e) { return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null; }
    },
    set(key, val) {
      try { window.localStorage.setItem(key, val); }
      catch (e) { memoryStore[key] = String(val); }
    },
    remove(key) {
      try { window.localStorage.removeItem(key); }
      catch (e) { delete memoryStore[key]; }
    }
  };

  const APP_STATE = {
    token: '',
    user: null,
    theme: safeStorage.get('fincasa_theme') || 'dark',
    mesRef: getCurrentMesRef(),
    scopeUserId: 'ALL',
    activeTab: 'dashboard',
    dataRevision: '',
    heartbeatTimer: null,
    dashboard: null,
    categorias: [],
    cartoes: [],
    transacoes: [],
    horasExtras: [],
    horasExtrasResumo: null,
    usersList: [],
    adminUsers: [],
    adminLogs: [],
    charts: { fluxo: null, categorias: null, cartoes: null }
  };

  window.addEventListener('error', (ev) => {
    console.error('Erro global no frontend:', ev.error || ev.message);
    try { hideLoader(); } catch (e) {}
  });
  window.addEventListener('unhandledrejection', (ev) => {
    console.error('Promise rejeitada:', ev.reason);
    try { hideLoader(); } catch (e) {}
  });

  function stopHeartbeat() {
    if (APP_STATE.heartbeatTimer) {
      clearInterval(APP_STATE.heartbeatTimer);
      APP_STATE.heartbeatTimer = null;
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    APP_STATE.heartbeatTimer = setInterval(runHeartbeatTick, 30000); // A cada 30 segundos
  }

  /**
   * Atualiza automaticamente TODOS os módulos da interface após qualquer operação ou Heartbeat.
   */
  async function refreshAllInterfaceData(targetMesRef) {
    if (targetMesRef && /^\d{2}\/\d{4}$/.test(targetMesRef) && targetMesRef !== APP_STATE.mesRef) {
      APP_STATE.mesRef = targetMesRef;
    }

    const tasks = [loadBootstrapData(false)];
    if (APP_STATE.user && APP_STATE.user.role === 'ADMIN') {
      tasks.push(loadAdminUsers(false));
      tasks.push(loadAdminLogs(false));
    }
    await Promise.all(tasks);

    const hbTxt = document.getElementById('heartbeat-text');
    if (hbTxt) {
      const d = new Date();
      const hhmmss = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      hbTxt.textContent = 'Ao vivo • ' + hhmmss;
    }
  }

  async function runHeartbeatTick() {
    if (!APP_STATE.token || document.visibilityState !== 'visible') return;
    const modalOpen = Boolean(document.querySelector('.apple-modal-overlay.is-open'));
    try {
      const res = await callApi('apiHeartbeat', APP_STATE.token, { revision: APP_STATE.dataRevision });
      const d = res.data || {};
      const hbTxt = document.getElementById('heartbeat-text');
      if (hbTxt && d.serverTime) {
        hbTxt.textContent = 'Ao vivo • ' + d.serverTime.slice(11, 19);
      }
      if (d.changed && !modalOpen) {
        await refreshAllInterfaceData();
      }
    } catch (e) {
      console.warn('[Heartbeat]', e.message);
    }
  }

  function clearSessionAndData() {
    stopHeartbeat();
    safeStorage.remove('fincasa_token');

    APP_STATE.token = '';
    APP_STATE.user = null;
    APP_STATE.scopeUserId = 'ALL';
    APP_STATE.activeTab = 'dashboard';
    APP_STATE.dataRevision = '';
    APP_STATE.dashboard = null;
    APP_STATE.categorias = [];
    APP_STATE.cartoes = [];
    APP_STATE.transacoes = [];
    APP_STATE.horasExtras = [];
    APP_STATE.horasExtrasResumo = null;
    APP_STATE.usersList = [];
    APP_STATE.adminUsers = [];
    APP_STATE.adminLogs = [];

    ['fluxo', 'categorias', 'cartoes'].forEach((k) => {
      if (APP_STATE.charts[k]) {
        try { APP_STATE.charts[k].destroy(); } catch (e) {}
        APP_STATE.charts[k] = null;
      }
    });

    [
      'dashboard-recent-list',
      'transacoes-table-body',
      'horas-table-body',
      'cartoes-grid',
      'categorias-receita-list',
      'categorias-despesa-list',
      'usuarios-table-body',
      'logs-table-body'
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
  }

  window.addEventListener('pagehide', () => {
    if (APP_STATE.token && !isGasEnvironment() && navigator.sendBeacon) {
      try {
        navigator.sendBeacon(
          GAS_API_URL,
          JSON.stringify({ action: 'apiLogout', args: [APP_STATE.token] })
        );
      } catch (e) {}
    }
  });

  /* =====================================================================
     UTILITÁRIOS
     ===================================================================== */
  function getCurrentMesRef() {
    const d = new Date();
    return String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }

  function shiftMesRef(mesRef, offset) {
    const parts = mesRef.split('/');
    const d = new Date(Number(parts[1]), Number(parts[0]) - 1 + offset, 1);
    return String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  }

  function getTodayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getNowDateTimeLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatMoney(v) {
    return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showLoader(msg) {
    document.querySelectorAll('#global-loader').forEach((el) => {
      const txt = el.querySelector('#loader-text');
      if (msg && txt) txt.textContent = msg;
      el.hidden = false;
      el.classList.remove('hidden', 'opacity-0', 'pointer-events-none');
      el.style.cssText = 'display: flex !important; opacity: 1 !important; visibility: visible !important; pointer-events: auto !important; z-index: 90 !important;';
    });
  }

  function hideLoader() {
    document.querySelectorAll('#global-loader').forEach((el) => {
      el.hidden = true;
      el.classList.add('opacity-0', 'pointer-events-none', 'hidden');
      el.style.cssText = 'display: none !important; opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; z-index: -1 !important;';
    });
  }

  function isGasEnvironment() {
    return typeof google !== 'undefined' && google.script && google.script.run;
  }

  async function callApi(fnName, ...args) {
    if (isGasEnvironment()) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('Tempo limite excedido ao comunicar com o servidor Apps Script.'));
          }
        }, 25000);

        try {
          const runner = google.script.run
            .withSuccessHandler((res) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              if (res && res.ok) resolve(res);
              else {
                if (res && res.code === 'AUTH_ERROR') forceLogoutUi(res.message || 'Sessão expirada.');
                reject(new Error((res && res.message) || 'Erro na operação.'));
              }
            })
            .withFailureHandler((err) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              reject(new Error((err && err.message) || 'Falha de comunicação com o servidor Apps Script.'));
            });

          if (typeof runner[fnName] !== 'function') {
            settled = true;
            clearTimeout(timer);
            reject(new Error(`Função "${fnName}" não encontrada no servidor.`));
            return;
          }

          runner[fnName](...args);
        } catch (err) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error((err && err.message) || 'Erro ao chamar o servidor.'));
          }
        }
      });
    }

    const apiUrl = String(GAS_API_URL || '').trim();
    if (!apiUrl || apiUrl.includes('COLE_SUA_URL')) {
      throw new Error('Configure a constante GAS_API_URL no topo do arquivo app.js.');
    }
    if (apiUrl.endsWith('/dev')) {
      throw new Error('GAS_API_URL deve terminar em /exec.');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: fnName, args: args })
      });

      const rawText = await response.text();
      let res;
      try {
        res = JSON.parse(rawText);
      } catch (parseErr) {
        throw new Error('Servidor Google não retornou JSON válido (HTTP ' + response.status + ').');
      }

      if (res && res.ok) return res;
      if (res && res.code === 'AUTH_ERROR') forceLogoutUi(res.message || 'Sessão expirada.');
      throw new Error((res && res.message) || 'Erro na operação.');
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('Tempo limite excedido ao comunicar com o servidor.');
      if (String(err.message).includes('Failed to fetch')) {
        throw new Error('Bloqueio CORS/conexão com o Google Apps Script.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function swalBaseOptions() {
    return {
      showClass: { popup: 'swal-apple-show' },
      hideClass: { popup: 'swal-apple-hide' },
      confirmButtonColor: '#6366f1',
      cancelButtonColor: '#64748b'
    };
  }

  function toastSuccess(msg) {
    if (typeof Swal === 'undefined') { console.log(msg); return; }
    Swal.fire({
      ...swalBaseOptions(),
      toast: true,
      position: 'top-end',
      icon: 'success',
      title: msg,
      showConfirmButton: false,
      timer: 2600,
      timerProgressBar: true
    });
  }

  function alertError(msg, title = 'Atenção') {
    if (typeof Swal === 'undefined') { alert(title + ': ' + msg); return; }
    Swal.fire({ ...swalBaseOptions(), icon: 'error', title, text: msg, confirmButtonText: 'Entendi' });
  }

  async function askConfirm(options) {
    if (typeof Swal === 'undefined') {
      return { isConfirmed: window.confirm(options.text || options.title || 'Confirmar?'), isDenied: false, isDismissed: false };
    }
    return Swal.fire({ ...swalBaseOptions(), ...options });
  }

  /* =====================================================================
     MODAIS APPLE-LIKE
     ===================================================================== */
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('is-closing');
    modal.setAttribute('aria-hidden', 'false');
    void modal.offsetWidth;
    modal.classList.add('is-open');
    document.body.classList.add('overflow-hidden');
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('is-closing');
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    setTimeout(() => {
      modal.classList.remove('is-closing');
      if (!document.querySelector('.apple-modal-overlay.is-open')) {
        document.body.classList.remove('overflow-hidden');
      }
    }, 300);
  }

  /* =====================================================================
     TEMAS
     ===================================================================== */
  function applyTheme(theme, persistBackend = false) {
    APP_STATE.theme = theme === 'light' ? 'light' : 'dark';
    const root = document.documentElement;
    if (APP_STATE.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    safeStorage.set('fincasa_theme', APP_STATE.theme);

    const iconClass = APP_STATE.theme === 'dark' ? 'fa-solid fa-sun text-amber-400' : 'fa-solid fa-moon text-indigo-500';
    ['login-theme-toggle', 'btn-theme-toggle', 'btn-theme-toggle-mobile'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) {
        const i = btn.querySelector('i');
        if (i) i.className = iconClass;
      }
    });

    if (APP_STATE.dashboard) renderCharts();
    if (persistBackend && APP_STATE.token) {
      callApi('apiUpdateTheme', APP_STATE.token, APP_STATE.theme).catch(() => {});
    }
  }

  function toggleTheme() {
    applyTheme(APP_STATE.theme === 'dark' ? 'light' : 'dark', true);
  }

  /* =====================================================================
     AUTENTICAÇÃO & INICIALIZAÇÃO
     ===================================================================== */
  function setLoginEnvStatus(text, type) {
    const loginCard = document.querySelector('#login-view .glass-card');
    if (!loginCard) return;

    let badge = document.getElementById('login-env-status');
    if (!badge) {
      badge = document.createElement('p');
      badge.id = 'login-env-status';
      badge.className = 'text-sm mt-3 text-center font-medium';
      loginCard.appendChild(badge);
    }

    const colors = { loading: 'text-amber-400', ok: 'text-emerald-500', error: 'text-rose-500' };
    badge.className = 'text-sm mt-3 text-center font-medium ' + (colors[type] || 'text-muted-custom');
    badge.textContent = text;
  }

  async function bootApp() {
    const envLabel = isGasEnvironment() ? 'Google Apps Script' : 'GitHub Pages → API GAS';
    try {
      clearSessionAndData();
      applyTheme(APP_STATE.theme, false);
      bindEvents();

      const monthEl = document.getElementById('current-month-label');
      if (monthEl) monthEl.textContent = APP_STATE.mesRef;

      showLoginView();
      setLoginEnvStatus(`Conectando ao servidor (${envLabel})...`, 'loading');

      callApi('apiInitApp')
        .then(() => setLoginEnvStatus(`Servidor conectado • ${envLabel}`, 'ok'))
        .catch((e) => setLoginEnvStatus(`Falha (${envLabel}): ${e.message}`, 'error'));
    } catch (err) {
      showLoginView();
      alertError(err.message || 'Erro ao iniciar a interface.');
    } finally {
      hideLoader();
    }
  }

  function showLoginView() {
    hideLoader();
    const shell = document.getElementById('app-shell');
    const login = document.getElementById('login-view');
    if (shell) {
      shell.classList.add('hidden');
      shell.style.setProperty('display', 'none', 'important');
    }
    if (login) {
      login.classList.remove('hidden');
      login.style.setProperty('display', 'flex', 'important');
      login.style.setProperty('opacity', '1', 'important');
      login.style.setProperty('visibility', 'visible', 'important');
    }
  }

  function enterAppShell() {
    hideLoader();
    const shell = document.getElementById('app-shell');
    const login = document.getElementById('login-view');
    if (login) {
      login.classList.add('hidden');
      login.style.setProperty('display', 'none', 'important');
    }
    if (shell) {
      shell.classList.remove('hidden');
      shell.style.setProperty('display', 'flex', 'important');
    }

    const isAdmin = APP_STATE.user.role === 'ADMIN';
    document.getElementById('sidebar-user-name').textContent = APP_STATE.user.nome;
    document.getElementById('sidebar-user-role').textContent = isAdmin ? 'Administrador' : 'Usuário';
    document.getElementById('mobile-menu-name').textContent = APP_STATE.user.nome;
    document.getElementById('mobile-menu-role').textContent = isAdmin ? 'ADMIN • Acesso total' : 'USER • Conta pessoal';

    document.querySelectorAll('.admin-only').forEach((el) => {
      el.classList.toggle('hidden', !isAdmin);
    });
  }

  function forceLogoutUi(msg) {
    clearSessionAndData();
    showLoginView();
    if (msg) alertError(msg, 'Sessão encerrada');
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;

    try {
      showLoader('Autenticando...');
      const res = await callApi('apiLogin', { username, password });
      APP_STATE.token = res.data.token;
      APP_STATE.user = res.data.user;
      applyTheme(APP_STATE.user.tema || APP_STATE.theme, false);
      document.getElementById('login-password').value = '';
      enterAppShell();
      await loadBootstrapData();
      startHeartbeat();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message, 'Falha no login');
    } finally {
      hideLoader();
    }
  }

  async function handleLogout() {
    const confirm = await askConfirm({
      icon: 'question',
      title: 'Sair do sistema?',
      text: 'Sua sessão atual será encerrada com segurança.',
      showCancelButton: true,
      confirmButtonText: 'Sim, sair',
      cancelButtonText: 'Cancelar'
    });
    if (!confirm.isConfirmed) return;

    showLoader('Encerrando sessão...');
    try { await callApi('apiLogout', APP_STATE.token); } catch (e) {}
    forceLogoutUi();
    hideLoader();
  }

  /* =====================================================================
     CARREGAMENTO DE DADOS
     ===================================================================== */
  async function loadBootstrapData(showLoadingSpinner = false) {
    if (showLoadingSpinner) showLoader('Atualizando dados...');
    try {
      const res = await callApi('apiGetBootstrapData', APP_STATE.token, {
        mesRef: APP_STATE.mesRef,
        scopeUserId: APP_STATE.user.role === 'ADMIN' ? APP_STATE.scopeUserId : APP_STATE.user.id
      });

      const d = res.data;
      APP_STATE.mesRef = d.mesRef;
      APP_STATE.dataRevision = String(d.revision || '');
      APP_STATE.dashboard = d.dashboard;
      APP_STATE.categorias = d.categorias || [];
      APP_STATE.cartoes = d.cartoes || [];
      APP_STATE.transacoes = d.transacoes || [];
      APP_STATE.horasExtras = d.horasExtras || [];
      APP_STATE.horasExtrasResumo = d.horasExtrasResumo || null;
      APP_STATE.usersList = d.usersList || [];

      document.getElementById('current-month-label').textContent = APP_STATE.mesRef;
      populateAdminScopeSelect();
      populateCardFilterSelect();
      renderDashboard();
      renderTransacoesTable();
      renderHorasExtras();
      renderCartoes();
      renderCategorias();
    } catch (err) {
      alertError(err.message);
    } finally {
      if (showLoadingSpinner) hideLoader();
    }
  }

  function populateAdminScopeSelect() {
    const sel = document.getElementById('admin-scope-select');
    if (!sel || APP_STATE.user.role !== 'ADMIN') return;
    const current = APP_STATE.scopeUserId;
    let html = `<option value="ALL">Todos os Usuários</option>`;
    APP_STATE.usersList.forEach((u) => {
      html += `<option value="${u.id}">${escapeHtml(u.nome)} (${escapeHtml(u.username)})</option>`;
    });
    sel.innerHTML = html;
    sel.value = current;
  }

  function populateCardFilterSelect() {
    const sel = document.getElementById('filter-trans-cartao');
    const prev = sel.value;
    let html = `<option value="0">Todos os cartões/contas</option>`;
    APP_STATE.cartoes.forEach((c) => {
      html += `<option value="${c.id}">${escapeHtml(c.nome)}</option>`;
    });
    sel.innerHTML = html;
    sel.value = prev && [...sel.options].some((o) => o.value === prev) ? prev : '0';
  }

  /* =====================================================================
     NAVEGAÇÃO POR ABAS
     ===================================================================== */
  function switchTab(tabName) {
    if ((tabName === 'usuarios' || tabName === 'auditoria') && APP_STATE.user.role !== 'ADMIN') {
      alertError('Acesso restrito ao administrador.');
      return;
    }

    APP_STATE.activeTab = tabName;
    document.querySelectorAll('.tab-view').forEach((s) => s.classList.remove('active'));
    const target = document.getElementById('tab-' + tabName);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const titles = {
      dashboard: ['Dashboard', 'Visão geral das suas finanças'],
      transacoes: ['Lançamentos', 'Entradas, saídas e parcelas do mês'],
      horas: ['Horas Extras', 'Apontamento de turnos e cálculo automático de entradas'],
      cartoes: ['Cartões de Crédito', 'Limites, faturas e vencimentos'],
      categorias: ['Categorias', 'Seus objetos de entradas e saídas'],
      usuarios: ['Gestão de Usuários', 'Cadastro, perfis e status de acesso'],
      auditoria: ['Auditoria de Logs', 'Histórico detalhado de uso do sistema']
    };
    document.getElementById('page-title').textContent = titles[tabName][0];
    document.getElementById('page-subtitle').textContent = titles[tabName][1];

    if (tabName === 'dashboard') renderCharts();
    if (tabName === 'usuarios') loadAdminUsers();
    if (tabName === 'auditoria') loadAdminLogs();
  }

  /* =====================================================================
     DASHBOARD & APEXCHARTS
     ===================================================================== */
  function renderDashboard() {
    if (!APP_STATE.dashboard) return;
    const k = APP_STATE.dashboard.kpis;

    document.getElementById('kpi-saldo-previsto').textContent = formatMoney(k.saldoPrevisto);
    document.getElementById('kpi-saldo-realizado').textContent = formatMoney(k.saldoRealizado);
    document.getElementById('kpi-entradas').textContent = formatMoney(k.entradasMes);
    document.getElementById('kpi-pendente-receber').textContent = formatMoney(k.pendentesReceber);
    document.getElementById('kpi-saidas').textContent = formatMoney(k.saidasMes);
    document.getElementById('kpi-pendente-pagar').textContent = formatMoney(k.pendentesPagar);
    document.getElementById('kpi-fatura-aberta').textContent = formatMoney(k.faturaAbertaTotal);
    document.getElementById('kpi-limite-usado').textContent = formatMoney(k.limiteUsadoTotal);

    const recentBox = document.getElementById('dashboard-recent-list');
    const recents = APP_STATE.transacoes.slice(0, 6);
    if (recents.length === 0) {
      recentBox.innerHTML = `<div class="text-center py-8 text-muted-custom text-sm">Nenhum lançamento registrado neste mês.</div>`;
    } else {
      recentBox.innerHTML = recents.map((t) => {
        const isRec = t.tipo === 'RECEITA';
        const parcela = t.totalParcelas > 1 ? ` (${t.parcelaAtual}/${t.totalParcelas})` : '';
        return `
          <div class="flex items-center justify-between gap-3 p-3 rounded-2xl border divider-custom hover:bg-indigo-500/5 transition">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0" style="background:${escapeHtml(t.categoriaCor)}">
                <i class="fa-solid ${escapeHtml(t.categoriaIcone)}"></i>
              </div>
              <div class="min-w-0">
                <div class="font-semibold text-sm truncate">${escapeHtml(t.descricao)}${parcela}</div>
                <div class="text-sm text-muted-custom truncate">${escapeHtml(t.categoriaNome)} • ${escapeHtml(t.dataCompetencia)}${t.cartaoNome ? ' • ' + escapeHtml(t.cartaoNome) : ''}</div>
              </div>
            </div>
            <div class="text-right shrink-0">
              <div class="font-bold text-sm ${isRec ? 'text-emerald-500' : 'text-rose-500'}">${isRec ? '+' : '-'} ${formatMoney(t.valor)}</div>
              <div class="text-sm ${t.status === 'PAGO' ? 'text-emerald-500' : 'text-amber-500'}">${t.status === 'PAGO' ? (isRec ? 'Recebido' : 'Pago') : 'Pendente'}</div>
            </div>
          </div>`;
      }).join('');
    }

    renderCharts();
  }

  function renderCharts() {
    if (!APP_STATE.dashboard || typeof ApexCharts === 'undefined') return;
    const isDark = APP_STATE.theme === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
    const cData = APP_STATE.dashboard.charts;

    if (APP_STATE.charts.fluxo) APP_STATE.charts.fluxo.destroy();
    APP_STATE.charts.fluxo = new ApexCharts(document.getElementById('chart-fluxo'), {
      chart: { type: 'bar', height: 290, toolbar: { show: false }, background: 'transparent', foreColor: textColor },
      theme: { mode: isDark ? 'dark' : 'light' },
      colors: ['#10b981', '#f43f5e', '#6366f1'],
      plotOptions: { bar: { borderRadius: 6, columnWidth: '58%' } },
      dataLabels: { enabled: false },
      stroke: { width: [0, 0, 3], curve: 'smooth' },
      series: [
        { name: 'Entradas', type: 'column', data: cData.fluxoMensal.entradas },
        { name: 'Saídas', type: 'column', data: cData.fluxoMensal.saidas },
        { name: 'Saldo', type: 'line', data: cData.fluxoMensal.saldo }
      ],
      xaxis: { categories: cData.fluxoMensal.labels },
      yaxis: { labels: { formatter: (val) => 'R$ ' + Math.round(val).toLocaleString('pt-BR') } },
      grid: { borderColor: gridColor },
      tooltip: { y: { formatter: (val) => formatMoney(val) } },
      legend: { position: 'top', fontSize: '14px' }
    });
    APP_STATE.charts.fluxo.render();

    if (APP_STATE.charts.categorias) APP_STATE.charts.categorias.destroy();
    const catEl = document.getElementById('chart-categorias');
    if (cData.despesasPorCategoria.length === 0) {
      catEl.innerHTML = `<div class="h-[290px] flex items-center justify-center text-muted-custom text-sm">Sem despesas neste mês.</div>`;
    } else {
      catEl.innerHTML = '';
      APP_STATE.charts.categorias = new ApexCharts(catEl, {
        chart: { type: 'donut', height: 290, background: 'transparent', foreColor: textColor },
        theme: { mode: isDark ? 'dark' : 'light' },
        labels: cData.despesasPorCategoria.map((x) => x.nome),
        series: cData.despesasPorCategoria.map((x) => x.total),
        colors: cData.despesasPorCategoria.map((x) => x.cor),
        legend: { position: 'bottom', fontSize: '14px' },
        stroke: { show: false },
        tooltip: { y: { formatter: (val) => formatMoney(val) } },
        plotOptions: {
          pie: {
            donut: {
              size: '64%',
              labels: {
                show: true,
                total: {
                  show: true,
                  label: 'Total',
                  color: textColor,
                  formatter: (w) => formatMoney(w.globals.seriesTotals.reduce((a, b) => a + b, 0))
                }
              }
            }
          }
        }
      });
      APP_STATE.charts.categorias.render();
    }

    if (APP_STATE.charts.cartoes) APP_STATE.charts.cartoes.destroy();
    const cardEl = document.getElementById('chart-cartoes');
    if (cData.cartoesUso.length === 0) {
      cardEl.innerHTML = `<div class="h-[250px] flex items-center justify-center text-muted-custom text-sm">Cadastre um cartão para acompanhar.</div>`;
    } else {
      cardEl.innerHTML = '';
      APP_STATE.charts.cartoes = new ApexCharts(cardEl, {
        chart: { type: 'bar', height: 250, toolbar: { show: false }, background: 'transparent', foreColor: textColor },
        theme: { mode: isDark ? 'dark' : 'light' },
        plotOptions: { bar: { horizontal: true, borderRadius: 6, barHeight: '55%', distributed: true } },
        colors: cData.cartoesUso.map((c) => c.cor || '#6366f1'),
        series: [{ name: '% Utilizado', data: cData.cartoesUso.map((c) => c.percentual) }],
        xaxis: { max: 100, categories: cData.cartoesUso.map((c) => c.nome), labels: { formatter: (v) => v + '%' } },
        grid: { borderColor: gridColor },
        dataLabels: { enabled: true, formatter: (v) => v + '%', style: { fontSize: '14px' } },
        legend: { show: false },
        tooltip: { y: { formatter: (v) => v + '% do limite comprometido' } }
      });
      APP_STATE.charts.cartoes.render();
    }
  }

  /* =====================================================================
     HORAS EXTRAS
     ===================================================================== */
  function renderHorasExtras() {
    const r = APP_STATE.horasExtrasResumo || { totalHorasTexto: '0h 00min', valorTotalMes: 0, valorPagoMes: 0, valorPendenteMes: 0 };
    const elH = document.getElementById('he-kpi-horas');
    if (!elH) return;

    elH.textContent = r.totalHorasTexto;
    document.getElementById('he-kpi-total').textContent = formatMoney(r.valorTotalMes);
    document.getElementById('he-kpi-pago').textContent = formatMoney(r.valorPagoMes);
    document.getElementById('he-kpi-pendente').textContent = formatMoney(r.valorPendenteMes);

    const tbody = document.getElementById('horas-table-body');
    if (APP_STATE.horasExtras.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="p-8 text-center text-muted-custom">Nenhuma hora extra registrada neste mês.</td></tr>`;
      return;
    }

    const showOwner = APP_STATE.user.role === 'ADMIN' && APP_STATE.scopeUserId === 'ALL';

    tbody.innerHTML = APP_STATE.horasExtras.map((h) => {
      const badgeStatus = h.status === 'PAGO'
        ? `<button type="button" onclick="toggleHoraExtraStatus(${h.id})" class="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-500 font-semibold text-sm">Recebido</button>`
        : `<button type="button" onclick="toggleHoraExtraStatus(${h.id})" class="px-3 py-1 rounded-xl bg-amber-500/20 text-amber-500 font-semibold text-sm">Pendente</button>`;

      return `
        <tr class="hover:bg-indigo-500/5 transition">
          <td class="p-3.5 font-mono text-muted-custom">#${h.id}</td>
          <td class="p-3.5">
            <div class="font-semibold">${escapeHtml(h.descricao)}</div>
            ${showOwner ? `<div class="text-sm text-muted-custom"><i class="fa-solid fa-user mr-1"></i>${escapeHtml(h.ownerName)}</div>` : ''}
          </td>
          <td class="p-3.5 whitespace-nowrap text-muted-custom">${escapeHtml(h.entradaEm)}</td>
          <td class="p-3.5 whitespace-nowrap text-muted-custom">${escapeHtml(h.saidaEm)}</td>
          <td class="p-3.5 font-semibold text-indigo-400 whitespace-nowrap">${escapeHtml(h.duracaoTexto)}</td>
          <td class="p-3.5 text-right whitespace-nowrap text-muted-custom">${formatMoney(h.valorHora)}</td>
          <td class="p-3.5 text-right font-bold text-emerald-500 whitespace-nowrap">+ ${formatMoney(h.valorTotal)}</td>
          <td class="p-3.5 text-center">${badgeStatus}</td>
          <td class="p-3.5 text-right whitespace-nowrap">
            <button type="button" onclick="openEditHoraExtra(${h.id})" class="glass-btn w-9 h-9 rounded-xl mr-1" title="Editar">
              <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" onclick="confirmDeleteHoraExtra(${h.id})" class="glass-btn w-9 h-9 rounded-xl text-rose-500" title="Excluir">
              <i class="fa-solid fa-trash"></i>
            </button>
          </td>
        </tr>`;
    }).join('');
  }

  function updateHoraExtraPreview() {
    const ent = document.getElementById('he-entrada').value;
    const sai = document.getElementById('he-saida').value;
    const vh = Number(document.getElementById('he-valor-hora').value || 0);
    const durEl = document.getElementById('he-preview-duracao');
    const totEl = document.getElementById('he-preview-total');

    if (!ent || !sai) {
      durEl.textContent = '0h 00min';
      totEl.textContent = formatMoney(0);
      return;
    }

    const d1 = new Date(ent);
    const d2 = new Date(sai);
    const diffMin = Math.round((d2.getTime() - d1.getTime()) / 60000);

    if (isNaN(diffMin) || diffMin <= 0) {
      durEl.textContent = 'Saída deve ser maior que entrada';
      totEl.textContent = formatMoney(0);
      return;
    }

    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    const total = (diffMin / 60) * (vh > 0 ? vh : 0);

    durEl.textContent = `${h}h ${String(m).padStart(2, '0')}min`;
    totEl.textContent = formatMoney(total);
  }

  function openNewHoraExtra() {
    document.getElementById('modal-he-title').textContent = 'Registrar Hora Extra';
    document.getElementById('form-hora-extra').reset();
    document.getElementById('he-id').value = '';
    document.getElementById('he-descricao').value = 'Hora Extra';

    const now = getNowDateTimeLocal();
    document.getElementById('he-entrada').value = now;
    document.getElementById('he-saida').value = now;

    const lastRate = APP_STATE.horasExtrasResumo && APP_STATE.horasExtrasResumo.ultimoValorHora > 0
      ? APP_STATE.horasExtrasResumo.ultimoValorHora
      : '';
    document.getElementById('he-valor-hora').value = lastRate;
    updateHoraExtraPreview();
    openModal('modal-hora-extra');
  }

  function openEditHoraExtra(id) {
    const h = APP_STATE.horasExtras.find((x) => x.id === id);
    if (!h) return;

    document.getElementById('modal-he-title').textContent = `Editar Hora Extra #${h.id}`;
    document.getElementById('he-id').value = String(h.id);
    document.getElementById('he-descricao').value = h.descricao;
    document.getElementById('he-entrada').value = h.entradaIso;
    document.getElementById('he-saida').value = h.saidaIso;
    document.getElementById('he-valor-hora').value = String(h.valorHora);
    document.getElementById('he-status').value = h.status;
    document.getElementById('he-obs').value = h.observacao;
    updateHoraExtraPreview();
    openModal('modal-hora-extra');
  }

  /* =====================================================================
     HORAS EXTRAS (COM CONFIRMAÇÃO SWAL + ROLLBACK + REFRESH TOTAL)
     ===================================================================== */
  async function handleSaveHoraExtra(e) {
    e.preventDefault();
    const id = Number(document.getElementById('he-id').value || 0);
    const descricao = document.getElementById('he-descricao').value.trim() || 'Hora Extra';
    const entradaIso = document.getElementById('he-entrada').value;
    const saidaIso = document.getElementById('he-saida').value;
    const valorHora = Number(document.getElementById('he-valor-hora').value);
    const status = document.getElementById('he-status').value;
    const observacao = document.getElementById('he-obs').value.trim();

    const diffMin = Math.round((new Date(saidaIso).getTime() - new Date(entradaIso).getTime()) / 60000);
    if (isNaN(diffMin) || diffMin <= 0) {
      alertError('A data e hora de saída devem ser maiores que a de entrada.');
      return;
    }

    const durTxt = `${Math.floor(diffMin / 60)}h ${String(diffMin % 60).padStart(2, '0')}min`;
    const estTotal = (diffMin / 60) * valorHora;

    const conf = await askConfirm({
      icon: 'question',
      title: id > 0 ? 'Confirmar atualização da Hora Extra?' : 'Confirmar registro de Hora Extra?',
      html: `<strong>${escapeHtml(descricao)}</strong><br>` +
            `Duração: <strong>${durTxt}</strong> × ${formatMoney(valorHora)}/h<br>` +
            `Total a contabilizar: <strong class="text-emerald-500">${formatMoney(estTotal)}</strong><br>` +
            `Status: <strong>${status === 'PAGO' ? 'Recebido (Pago)' : 'Pendente'}</strong>`,
      showCancelButton: true,
      confirmButtonText: id > 0 ? 'Sim, atualizar' : 'Sim, registrar',
      cancelButtonText: 'Revisar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Contabilizando hora extra...');
      const res = await callApi('apiSaveHoraExtra', APP_STATE.token, {
        id: id || undefined,
        descricao,
        entradaIso,
        saidaIso,
        valorHora,
        status,
        observacao
      });
      closeModal('modal-hora-extra');
      await refreshAllInterfaceData(res.data && res.data.mesRef);
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function toggleHoraExtraStatus(id) {
    const h = APP_STATE.horasExtras.find((x) => x.id === id);
    if (!h) return;

    const isPaid = h.status === 'PAGO';
    const conf = await askConfirm({
      icon: isPaid ? 'warning' : 'question',
      title: isPaid ? 'Estornar Hora Extra para Pendente?' : 'Confirmar pagamento da Hora Extra?',
      html: isPaid
        ? `<strong>${escapeHtml(h.descricao)}</strong> (${escapeHtml(h.duracaoTexto)} • ${formatMoney(h.valorTotal)})<br><br>` +
          `Isso fará o <strong>rollback completo</strong>: a entrada financeira vinculada voltará para <strong>Pendente</strong> e será abatida do Saldo Realizado.`
        : `<strong>${escapeHtml(h.descricao)}</strong> (${escapeHtml(h.duracaoTexto)})<br>` +
          `Valor: <strong class="text-emerald-500">${formatMoney(h.valorTotal)}</strong><br><br>` +
          `Isso marcará esta hora extra e a entrada vinculada como <strong>Recebidas (Pagas)</strong>.`,
      showCancelButton: true,
      confirmButtonColor: isPaid ? '#f59e0b' : '#10b981',
      confirmButtonText: isPaid ? 'Sim, estornar (Rollback)' : 'Sim, confirmar recebimento',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader(isPaid ? 'Executando rollback...' : 'Confirmando recebimento...');
      const res = await callApi('apiToggleStatusHoraExtra', APP_STATE.token, id);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function confirmDeleteHoraExtra(id) {
    const h = APP_STATE.horasExtras.find((x) => x.id === id);
    if (!h) return;

    const conf = await askConfirm({
      icon: 'warning',
      title: 'Excluir hora extra?',
      html: `Remover <strong>${escapeHtml(h.descricao)}</strong> (${escapeHtml(h.duracaoTexto)} = ${formatMoney(h.valorTotal)})?<br>` +
            `A receita vinculada nos Lançamentos também será removida.`,
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      confirmButtonText: 'Sim, excluir',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Excluindo...');
      const res = await callApi('apiDeleteHoraExtra', APP_STATE.token, id);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }


  /* =====================================================================
     LANÇAMENTOS (ENTRADAS E SAÍDAS)
     ===================================================================== */
  function renderTransacoesTable() {
    const search = document.getElementById('filter-trans-search').value.trim().toLowerCase();
    const tipo = document.getElementById('filter-trans-tipo').value;
    const status = document.getElementById('filter-trans-status').value;
    const cartaoId = Number(document.getElementById('filter-trans-cartao').value || 0);

    const list = APP_STATE.transacoes.filter((t) => {
      if (tipo !== 'TODOS' && t.tipo !== tipo) return false;
      if (status !== 'TODOS' && t.status !== status) return false;
      if (cartaoId > 0 && t.cartaoId !== cartaoId) return false;
      if (search) {
        const hay = `${t.descricao} ${t.categoriaNome} ${t.cartaoNome} ${t.observacao} ${t.ownerName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const tbody = document.getElementById('transacoes-table-body');
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-muted-custom">Nenhum lançamento encontrado para os filtros aplicados.</td></tr>`;
      return;
    }

    const showOwner = APP_STATE.user.role === 'ADMIN' && APP_STATE.scopeUserId === 'ALL';

    tbody.innerHTML = list.map((t) => {
      const isRec = t.tipo === 'RECEITA';
      const parcela = t.totalParcelas > 1 ? `<span class="ml-1.5 px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-400 text-sm">${t.parcelaAtual}/${t.totalParcelas}</span>` : '';
      const badgeStatus = t.status === 'PAGO'
        ? `<button type="button" onclick="toggleTransStatus(${t.id})" class="px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-500 font-semibold text-sm">${isRec ? 'Recebido' : 'Pago'}</button>`
        : `<button type="button" onclick="toggleTransStatus(${t.id})" class="px-3 py-1 rounded-xl bg-amber-500/20 text-amber-500 font-semibold text-sm">Pendente</button>`;

      return `
        <tr class="hover:bg-indigo-500/5 transition">
          <td class="p-3.5 text-muted-custom font-mono">#${t.id}</td>
          <td class="p-3.5">
            <div class="font-semibold">${escapeHtml(t.descricao)}${parcela}</div>
            <div class="text-sm text-muted-custom">
              ${t.cartaoNome ? `<i class="fa-solid fa-credit-card mr-1"></i>${escapeHtml(t.cartaoNome)}` : ''}
              ${showOwner ? `${t.cartaoNome ? ' • ' : ''}<i class="fa-solid fa-user mr-1"></i>${escapeHtml(t.ownerName)}` : ''}
            </div>
          </td>
          <td class="p-3.5 hidden md:table-cell">
            <span class="inline-flex items-center gap-2 px-2.5 py-1 rounded-xl text-sm" style="background:${escapeHtml(t.categoriaCor)}22; color:${escapeHtml(t.categoriaCor)}">
              <i class="fa-solid ${escapeHtml(t.categoriaIcone)}"></i>${escapeHtml(t.categoriaNome)}
            </span>
          </td>
          <td class="p-3.5 hidden sm:table-cell text-muted-custom">${escapeHtml(t.dataCompetencia)}</td>
          <td class="p-3.5 text-right font-bold whitespace-nowrap ${isRec ? 'text-emerald-500' : 'text-rose-500'}">
            ${isRec ? '+' : '-'} ${formatMoney(t.valor)}
          </td>
          <td class="p-3.5 text-center">${badgeStatus}</td>
          <td class="p-3.5 text-right whitespace-nowrap">
            <button type="button" onclick="openEditTransacao(${t.id})" class="glass-btn w-9 h-9 rounded-xl mr-1" title="Editar">
              <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" onclick="confirmDeleteTransacao(${t.id})" class="glass-btn w-9 h-9 rounded-xl text-rose-500" title="Excluir">
              <i class="fa-solid fa-trash"></i>
            </button>
          </td>
        </tr>`;
    }).join('');
  }

  function setTrTipoUi(tipo) {
    document.getElementById('tr-tipo').value = tipo;
    document.querySelectorAll('.tr-tipo-btn').forEach((btn) => {
      const active = btn.dataset.trTipo === tipo;
      if (btn.dataset.trTipo === 'DESPESA') {
        btn.className = `tr-tipo-btn py-2.5 rounded-xl font-semibold text-sm border transition ${active ? 'bg-rose-500/20 border-rose-500 text-rose-500' : 'glass-btn border-transparent opacity-70'}`;
      } else {
        btn.className = `tr-tipo-btn py-2.5 rounded-xl font-semibold text-sm border transition ${active ? 'bg-emerald-500/20 border-emerald-500 text-emerald-500' : 'glass-btn border-transparent opacity-70'}`;
      }
    });

    const catSel = document.getElementById('tr-categoria');
    const filteredCats = APP_STATE.categorias.filter((c) => c.tipo === tipo);
    catSel.innerHTML = `<option value="0">Sem categoria</option>` + filteredCats.map((c) =>
      `<option value="${c.id}">${escapeHtml(c.nome)}</option>`
    ).join('');

    document.getElementById('tr-cartao-wrapper').classList.toggle('hidden', tipo !== 'DESPESA');
  }

  function openNewTransacao(presetCardId = 0) {
    document.getElementById('modal-transacao-title').textContent = 'Novo Lançamento';
    document.getElementById('form-transacao').reset();
    document.getElementById('tr-id').value = '';
    document.getElementById('tr-data').value = getTodayIso();
    document.getElementById('tr-parcelas').value = '1';
    document.getElementById('tr-parcelas-wrapper').classList.remove('hidden');

    const cardSel = document.getElementById('tr-cartao');
    cardSel.innerHTML = `<option value="0">Sem cartão (conta/dinheiro)</option>` + APP_STATE.cartoes.map((c) =>
      `<option value="${c.id}">${escapeHtml(c.nome)}</option>`
    ).join('');

    setTrTipoUi('DESPESA');
    if (presetCardId > 0) cardSel.value = String(presetCardId);
    openModal('modal-transacao');
  }

  function openEditTransacao(id) {
    const t = APP_STATE.transacoes.find((x) => x.id === id);
    if (!t) return;

    document.getElementById('modal-transacao-title').textContent = `Editar Lançamento #${t.id}`;
    document.getElementById('tr-id').value = String(t.id);
    document.getElementById('tr-descricao').value = t.descricao;
    document.getElementById('tr-valor').value = String(t.valor);
    document.getElementById('tr-data').value = t.dataIso;
    document.getElementById('tr-status').value = t.status;
    document.getElementById('tr-obs').value = t.observacao;
    document.getElementById('tr-parcelas-wrapper').classList.add('hidden');

    const cardSel = document.getElementById('tr-cartao');
    cardSel.innerHTML = `<option value="0">Sem cartão (conta/dinheiro)</option>` + APP_STATE.cartoes.map((c) =>
      `<option value="${c.id}">${escapeHtml(c.nome)}</option>`
    ).join('');

    setTrTipoUi(t.tipo);
    document.getElementById('tr-categoria').value = String(t.categoriaId || 0);
    cardSel.value = String(t.cartaoId || 0);
    openModal('modal-transacao');
  }

  /* =====================================================================
     LANÇAMENTOS (CONFIRMAÇÃO + ROLLBACK + REFRESH TOTAL)
     ===================================================================== */
  async function handleSaveTransacao(e) {
    e.preventDefault();
    const id = Number(document.getElementById('tr-id').value || 0);
    const payload = {
      id: id || undefined,
      tipo: document.getElementById('tr-tipo').value,
      descricao: document.getElementById('tr-descricao').value.trim(),
      valor: Number(document.getElementById('tr-valor').value),
      dataIso: document.getElementById('tr-data').value,
      categoriaId: Number(document.getElementById('tr-categoria').value || 0),
      status: document.getElementById('tr-status').value,
      cartaoId: Number(document.getElementById('tr-cartao').value || 0),
      parcelas: Number(document.getElementById('tr-parcelas').value || 1),
      valorMode: document.getElementById('tr-valor-mode').value,
      observacao: document.getElementById('tr-obs').value.trim()
    };

    const conf = await askConfirm({
      icon: 'question',
      title: id > 0 ? 'Confirmar alteração do lançamento?' : 'Confirmar novo lançamento?',
      html: `<strong>${escapeHtml(payload.descricao)}</strong><br>` +
            `Tipo: <strong>${payload.tipo === 'RECEITA' ? 'Entrada' : 'Saída'}</strong> • Valor: <strong>${formatMoney(payload.valor)}</strong>` +
            (payload.parcelas > 1 ? `<br>Parcelamento: <strong>${payload.parcelas}x</strong>` : ''),
      showCancelButton: true,
      confirmButtonText: 'Sim, salvar',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Salvando lançamento...');
      const res = await callApi('apiSaveTransacao', APP_STATE.token, payload);
      closeModal('modal-transacao');
      await refreshAllInterfaceData(res.data && res.data.mesRef);
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function toggleTransStatus(id) {
    const t = APP_STATE.transacoes.find((x) => x.id === id);
    if (!t) return;

    const isPaid = t.status === 'PAGO';
    const isRec = t.tipo === 'RECEITA';
    const verb = isRec ? 'Recebido' : 'Pago';

    const conf = await askConfirm({
      icon: isPaid ? 'warning' : 'question',
      title: isPaid ? `Estornar "${t.descricao}" para Pendente?` : `Confirmar como ${verb}?`,
      html: isPaid
        ? `Valor: <strong>${formatMoney(t.valor)}</strong><br><br>` +
          `O <strong>rollback</strong> voltará o status para <strong>Pendente</strong>, atualizará o Saldo Realizado` +
          (t.cartaoNome ? `, recomporá o limite utilizado no cartão <strong>${escapeHtml(t.cartaoNome)}</strong>` : '') +
          ` e sincronizará eventual Hora Extra vinculada.`
        : `Confirmar ${isRec ? 'recebimento' : 'pagamento'} de <strong>${escapeHtml(t.descricao)}</strong> (${formatMoney(t.valor)})?`,
      showCancelButton: true,
      confirmButtonColor: isPaid ? '#f59e0b' : '#10b981',
      confirmButtonText: isPaid ? 'Sim, estornar (Rollback)' : `Sim, marcar como ${verb}`,
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader(isPaid ? 'Executando rollback...' : 'Atualizando status...');
      const res = await callApi('apiToggleStatusTransacao', APP_STATE.token, id);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function confirmDeleteTransacao(id) {
    const t = APP_STATE.transacoes.find((x) => x.id === id);
    if (!t) return;

    let deleteGroup = false;
    if (t.totalParcelas > 1 && t.grupoParcelaId) {
      const choice = await askConfirm({
        icon: 'warning',
        title: 'Excluir compra parcelada',
        text: `"${t.descricao}" possui ${t.totalParcelas} parcelas. O que deseja excluir?`,
        showDenyButton: true,
        showCancelButton: true,
        confirmButtonText: 'Apenas esta parcela',
        denyButtonText: 'Todas as parcelas',
        cancelButtonText: 'Cancelar',
        denyButtonColor: '#e11d48'
      });
      if (choice.isDismissed) return;
      deleteGroup = choice.isDenied;
    } else {
      const conf = await askConfirm({
        icon: 'warning',
        title: 'Excluir lançamento?',
        text: `Deseja remover "${t.descricao}" (${formatMoney(t.valor)})?`,
        showCancelButton: true,
        confirmButtonColor: '#e11d48',
        confirmButtonText: 'Sim, excluir',
        cancelButtonText: 'Cancelar'
      });
      if (!conf.isConfirmed) return;
    }

    try {
      showLoader('Excluindo...');
      const res = await callApi('apiDeleteTransacao', APP_STATE.token, { id, deleteGroup });
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  /* =====================================================================
     CARTÕES DE CRÉDITO
     ===================================================================== */
  function renderCartoes() {
    const grid = document.getElementById('cartoes-grid');
    if (APP_STATE.cartoes.length === 0) {
      grid.innerHTML = `<div class="md:col-span-2 xl:col-span-3 glass-card p-10 text-center text-muted-custom">Nenhum cartão cadastrado ainda. Clique em <strong>Novo Cartão</strong> para começar.</div>`;
      return;
    }

    grid.innerHTML = APP_STATE.cartoes.map((c) => `
      <div class="glass-card p-4 space-y-4">
        <div class="credit-card-visual p-5" style="background: linear-gradient(135deg, ${escapeHtml(c.cor)}, #0f172a)">
          <div class="flex items-start justify-between relative z-10">
            <div>
              <p class="text-sm opacity-85">${escapeHtml(c.bandeira)}</p>
              <h4 class="text-xl font-bold mt-0.5">${escapeHtml(c.nome)}</h4>
            </div>
            <i class="fa-solid fa-wifi rotate-90 text-xl opacity-80"></i>
          </div>

          <div class="mt-6 relative z-10">
            <p class="text-sm opacity-80">Fatura ${escapeHtml(APP_STATE.mesRef)}</p>
            <div class="text-2xl font-bold">${formatMoney(c.faturaMes)}</div>
          </div>

          <div class="mt-4 flex items-center justify-between text-sm opacity-90 relative z-10">
            <span>Fecha dia ${c.diaFechamento}</span>
            <span>Vence dia ${c.diaVencimento}</span>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex justify-between text-sm">
            <span class="text-muted-custom">Limite utilizado (${c.percentualUso}%)</span>
            <span class="font-semibold">${formatMoney(c.limiteUtilizado)} / ${formatMoney(c.limite)}</span>
          </div>
          <div class="w-full h-2.5 rounded-full bg-slate-500/20 overflow-hidden">
            <div class="h-full rounded-full transition-all duration-500" style="width:${c.percentualUso}%; background:${c.percentualUso > 85 ? '#ef4444' : escapeHtml(c.cor)}"></div>
          </div>
          <div class="flex justify-between text-sm">
            <span class="text-muted-custom">Disponível: <strong class="text-emerald-500">${formatMoney(c.limiteDisponivel)}</strong></span>
            <span class="text-muted-custom">Aberta: <strong class="text-amber-500">${formatMoney(c.faturaAberta)}</strong></span>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="openNewTransacao(${c.id})" class="glass-btn py-2.5 rounded-xl text-sm font-semibold">
            <i class="fa-solid fa-cart-plus mr-1.5"></i>Lançar
          </button>
          <button type="button" onclick="confirmPagarFatura(${c.id})" ${c.faturaAberta <= 0 ? 'disabled' : ''} class="btn-primary py-2.5 rounded-xl text-sm font-semibold disabled:opacity-45">
            <i class="fa-solid fa-check-double mr-1.5"></i>Pagar Fatura
          </button>
        </div>

        <div class="flex justify-end gap-2 pt-1 border-t divider-custom">
          <button type="button" onclick="openEditCard(${c.id})" class="glass-btn px-3 py-1.5 rounded-xl text-sm"><i class="fa-solid fa-pen mr-1"></i>Editar</button>
          <button type="button" onclick="confirmDeleteCard(${c.id})" class="glass-btn px-3 py-1.5 rounded-xl text-sm text-rose-500"><i class="fa-solid fa-trash mr-1"></i>Remover</button>
        </div>
      </div>
    `).join('');
  }

  function openNewCard() {
    document.getElementById('modal-cartao-title').textContent = 'Novo Cartão';
    document.getElementById('form-cartao').reset();
    document.getElementById('card-id').value = '';
    document.getElementById('card-cor').value = '#6366f1';
    openModal('modal-cartao');
  }

  function openEditCard(id) {
    const c = APP_STATE.cartoes.find((x) => x.id === id);
    if (!c) return;
    document.getElementById('modal-cartao-title').textContent = `Editar Cartão #${c.id}`;
    document.getElementById('card-id').value = String(c.id);
    document.getElementById('card-nome').value = c.nome;
    document.getElementById('card-bandeira').value = c.bandeira;
    document.getElementById('card-limite').value = String(c.limite);
    document.getElementById('card-fechamento').value = String(c.diaFechamento);
    document.getElementById('card-vencimento').value = String(c.diaVencimento);
    document.getElementById('card-cor').value = c.cor;
    openModal('modal-cartao');
  }

   /* =====================================================================
     CARTÕES, CATEGORIAS E USUÁRIOS (CONFIRMAÇÃO + REFRESH TOTAL)
     ===================================================================== */
  async function handleSaveCard(e) {
    e.preventDefault();
    const id = Number(document.getElementById('card-id').value || 0);
    const payload = {
      id: id || undefined,
      nome: document.getElementById('card-nome').value.trim(),
      bandeira: document.getElementById('card-bandeira').value,
      limite: Number(document.getElementById('card-limite').value),
      diaFechamento: Number(document.getElementById('card-fechamento').value),
      diaVencimento: Number(document.getElementById('card-vencimento').value),
      cor: document.getElementById('card-cor').value
    };

    const conf = await askConfirm({
      icon: 'question',
      title: id > 0 ? 'Salvar alterações do cartão?' : 'Cadastrar novo cartão?',
      html: `<strong>${escapeHtml(payload.nome)}</strong> (${escapeHtml(payload.bandeira)})<br>Limite: <strong>${formatMoney(payload.limite)}</strong>`,
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Salvando cartão...');
      const res = await callApi('apiSaveCartao', APP_STATE.token, payload);
      closeModal('modal-cartao');
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function confirmPagarFatura(cardId) {
    const c = APP_STATE.cartoes.find((x) => x.id === cardId);
    if (!c || c.faturaAberta <= 0) return;

    const conf = await askConfirm({
      icon: 'question',
      title: `Pagar fatura de ${c.nome}?`,
      html: `Valor em aberto em <strong>${APP_STATE.mesRef}</strong>:<br><strong class="text-xl">${formatMoney(c.faturaAberta)}</strong>`,
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      confirmButtonText: 'Confirmar Pagamento',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Baixando fatura...');
      const res = await callApi('apiPagarFaturaCartao', APP_STATE.token, { cartaoId: cardId, mesRef: APP_STATE.mesRef });
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function confirmDeleteCard(cardId) {
    const c = APP_STATE.cartoes.find((x) => x.id === cardId);
    if (!c) return;
    const conf = await askConfirm({
      icon: 'warning',
      title: `Remover cartão "${c.nome}"?`,
      text: 'O histórico de lançamentos antigos será preservado.',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      confirmButtonText: 'Remover',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Removendo cartão...');
      const res = await callApi('apiDeleteCartao', APP_STATE.token, cardId);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  /* =====================================================================
     CATEGORIAS
     ===================================================================== */
  function renderCategorias() {
    const recList = APP_STATE.categorias.filter((c) => c.tipo === 'RECEITA');
    const despList = APP_STATE.categorias.filter((c) => c.tipo === 'DESPESA');

    const renderGroup = (items) => {
      if (items.length === 0) return `<p class="text-sm text-muted-custom py-4 text-center">Nenhuma categoria cadastrada.</p>`;
      return items.map((c) => `
        <div class="flex items-center justify-between gap-3 p-3 rounded-2xl border divider-custom">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0" style="background:${escapeHtml(c.cor)}">
              <i class="fa-solid ${escapeHtml(c.icone)}"></i>
            </div>
            <div class="min-w-0">
              <div class="font-semibold text-sm truncate">${escapeHtml(c.nome)}</div>
              ${APP_STATE.user.role === 'ADMIN' && APP_STATE.scopeUserId === 'ALL'
                ? `<div class="text-sm text-muted-custom truncate">${escapeHtml(c.ownerName)}</div>` : ''}
            </div>
          </div>
          <div class="flex gap-1.5 shrink-0">
            <button type="button" onclick="openEditCategory(${c.id})" class="glass-btn w-9 h-9 rounded-xl"><i class="fa-solid fa-pen"></i></button>
            <button type="button" onclick="confirmDeleteCategory(${c.id})" class="glass-btn w-9 h-9 rounded-xl text-rose-500"><i class="fa-solid fa-trash"></i></button>
          </div>
        </div>
      `).join('');
    };

    document.getElementById('categorias-receita-list').innerHTML = renderGroup(recList);
    document.getElementById('categorias-despesa-list').innerHTML = renderGroup(despList);
  }

  function openNewCategory() {
    document.getElementById('modal-categoria-title').textContent = 'Nova Categoria';
    document.getElementById('form-categoria').reset();
    document.getElementById('cat-id').value = '';
    document.getElementById('cat-cor').value = '#6366f1';
    openModal('modal-categoria');
  }

  function openEditCategory(id) {
    const c = APP_STATE.categorias.find((x) => x.id === id);
    if (!c) return;
    document.getElementById('modal-categoria-title').textContent = `Editar Categoria #${c.id}`;
    document.getElementById('cat-id').value = String(c.id);
    document.getElementById('cat-nome').value = c.nome;
    document.getElementById('cat-tipo').value = c.tipo;
    document.getElementById('cat-cor').value = c.cor;
    document.getElementById('cat-icone').value = c.icone;
    openModal('modal-categoria');
  }

  async function handleSaveCategory(e) {
    e.preventDefault();
    const id = Number(document.getElementById('cat-id').value || 0);
    const payload = {
      id: id || undefined,
      nome: document.getElementById('cat-nome').value.trim(),
      tipo: document.getElementById('cat-tipo').value,
      cor: document.getElementById('cat-cor').value,
      icone: document.getElementById('cat-icone').value
    };

    const conf = await askConfirm({
      icon: 'question',
      title: id > 0 ? 'Atualizar categoria?' : 'Cadastrar nova categoria?',
      html: `<strong>${escapeHtml(payload.nome)}</strong> (${payload.tipo === 'RECEITA' ? 'Entrada' : 'Saída'})`,
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Salvando categoria...');
      const res = await callApi('apiSaveCategoria', APP_STATE.token, payload);
      closeModal('modal-categoria');
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function confirmDeleteCategory(id) {
    const c = APP_STATE.categorias.find((x) => x.id === id);
    if (!c) return;
    const conf = await askConfirm({
      icon: 'warning',
      title: `Remover "${c.nome}"?`,
      text: 'Lançamentos já feitos continuarão intactos no histórico.',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      confirmButtonText: 'Remover',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Removendo categoria...');
      const res = await callApi('apiDeleteCategoria', APP_STATE.token, id);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  /* =====================================================================
     ADMIN: USUÁRIOS E LOGS
     ===================================================================== */
  async function loadAdminUsers(showSpin = true) {
    if (showSpin) showLoader('Carregando usuários...');
    try {
      const res = await callApi('apiAdminGetUsers', APP_STATE.token);
      APP_STATE.adminUsers = res.data || [];
      renderAdminUsers();
    } catch (err) {
      alertError(err.message);
    } finally {
      if (showSpin) hideLoader();
    }
  }

  function renderAdminUsers() {
    const tbody = document.getElementById('usuarios-table-body');
    tbody.innerHTML = APP_STATE.adminUsers.map((u) => `
      <tr class="hover:bg-indigo-500/5 transition">
        <td class="p-3.5 font-mono text-muted-custom">#${u.id}</td>
        <td class="p-3.5 font-semibold">${escapeHtml(u.nome)}<div class="text-sm text-muted-custom font-normal">${escapeHtml(u.email)}</div></td>
        <td class="p-3.5">${escapeHtml(u.username)}</td>
        <td class="p-3.5"><span class="px-2.5 py-1 rounded-xl text-sm font-semibold ${u.role === 'ADMIN' ? 'bg-indigo-500/20 text-indigo-400' : 'bg-slate-500/20 text-muted-custom'}">${u.role}</span></td>
        <td class="p-3.5">
          <button type="button" onclick="toggleAdminUserStatus(${u.id})" class="px-2.5 py-1 rounded-xl text-sm font-semibold ${u.ativo ? 'bg-emerald-500/20 text-emerald-500' : 'bg-rose-500/20 text-rose-500'}">
            ${u.ativo ? 'Ativo' : 'Inativo'}
          </button>
        </td>
        <td class="p-3.5 hidden md:table-cell text-muted-custom">${escapeHtml(u.criadoEm)}</td>
        <td class="p-3.5 text-right">
          <button type="button" onclick="openEditUser(${u.id})" class="glass-btn w-9 h-9 rounded-xl" title="Editar usuário"><i class="fa-solid fa-pen"></i></button>
        </td>
      </tr>
    `).join('');
  }

  function openNewUser() {
    document.getElementById('modal-usuario-title').textContent = 'Novo Usuário';
    document.getElementById('form-usuario').reset();
    document.getElementById('usr-id').value = '';
    document.getElementById('usr-password').required = true;
    document.getElementById('usr-pass-hint').textContent = '(obrigatória, mín. 6 caracteres)';
    openModal('modal-usuario');
  }

  function openEditUser(id) {
    const u = APP_STATE.adminUsers.find((x) => x.id === id);
    if (!u) return;
    document.getElementById('modal-usuario-title').textContent = `Editar Usuário #${u.id}`;
    document.getElementById('usr-id').value = String(u.id);
    document.getElementById('usr-nome').value = u.nome;
    document.getElementById('usr-username').value = u.username;
    document.getElementById('usr-email').value = u.email;
    document.getElementById('usr-role').value = u.role;
    document.getElementById('usr-ativo').value = u.ativo ? 'true' : 'false';
    document.getElementById('usr-password').value = '';
    document.getElementById('usr-password').required = false;
    document.getElementById('usr-pass-hint').textContent = '(deixe em branco para manter a atual)';
    openModal('modal-usuario');
  }

  async function handleSaveUser(e) {
    e.preventDefault();
    const id = Number(document.getElementById('usr-id').value || 0);
    const payload = {
      id: id || undefined,
      nome: document.getElementById('usr-nome').value.trim(),
      username: document.getElementById('usr-username').value.trim(),
      email: document.getElementById('usr-email').value.trim(),
      role: document.getElementById('usr-role').value,
      ativo: document.getElementById('usr-ativo').value === 'true',
      password: document.getElementById('usr-password').value
    };

    const conf = await askConfirm({
      icon: 'question',
      title: id > 0 ? 'Confirmar atualização do usuário?' : 'Confirmar criação do usuário?',
      html: `<strong>${escapeHtml(payload.nome)}</strong> (${escapeHtml(payload.username)})<br>Perfil: <strong>${payload.role}</strong>`,
      showCancelButton: true,
      confirmButtonText: 'Confirmar',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Salvando usuário...');
      const res = await callApi('apiAdminSaveUser', APP_STATE.token, payload);
      closeModal('modal-usuario');
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function toggleAdminUserStatus(userId) {
    const u = APP_STATE.adminUsers.find((x) => x.id === userId);
    if (!u) return;

    const conf = await askConfirm({
      icon: u.ativo ? 'warning' : 'question',
      title: u.ativo ? `Desativar usuário "${u.username}"?` : `Reativar usuário "${u.username}"?`,
      text: u.ativo
        ? 'O usuário perderá acesso imediato ao sistema.'
        : 'O usuário voltará a ter permissão de login.',
      showCancelButton: true,
      confirmButtonColor: u.ativo ? '#e11d48' : '#10b981',
      confirmButtonText: u.ativo ? 'Sim, desativar' : 'Sim, ativar',
      cancelButtonText: 'Cancelar'
    });
    if (!conf.isConfirmed) return;

    try {
      showLoader('Atualizando status...');
      const res = await callApi('apiAdminToggleUserStatus', APP_STATE.token, userId);
      await refreshAllInterfaceData();
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  async function loadAdminLogs(showSpin = true) {
    if (showSpin) showLoader('Carregando logs...');
    try {
      const res = await callApi('apiAdminGetLogs', APP_STATE.token, {
        search: document.getElementById('filter-logs-search').value.trim(),
        acao: document.getElementById('filter-logs-acao').value,
        limit: 200
      });
      APP_STATE.adminLogs = res.data || [];
      renderAdminLogs();
    } catch (err) {
      alertError(err.message);
    } finally {
      if (showSpin) hideLoader();
    }
  }

  function renderAdminLogs() {
    const tbody = document.getElementById('logs-table-body');
    if (APP_STATE.adminLogs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="p-8 text-center text-muted-custom">Nenhum log encontrado.</td></tr>`;
      return;
    }

    tbody.innerHTML = APP_STATE.adminLogs.map((l) => `
      <tr class="hover:bg-indigo-500/5 transition">
        <td class="p-3 font-mono text-muted-custom">#${l.id}</td>
        <td class="p-3 whitespace-nowrap text-muted-custom">${escapeHtml(l.timestamp)}</td>
        <td class="p-3 font-semibold">${escapeHtml(l.username)} <span class="text-muted-custom font-normal">(${escapeHtml(l.role)})</span></td>
        <td class="p-3"><span class="px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-400 font-semibold">${escapeHtml(l.acao)}</span></td>
        <td class="p-3">${escapeHtml(l.entidade)} ${l.entidadeId ? '#' + escapeHtml(l.entidadeId) : ''}</td>
        <td class="p-3 max-w-md">${escapeHtml(l.detalhes)}</td>
        <td class="p-3">
          <span class="px-2 py-0.5 rounded-lg font-semibold ${l.status === 'SUCESSO' ? 'bg-emerald-500/20 text-emerald-500' : 'bg-rose-500/20 text-rose-500'}">${escapeHtml(l.status)}</span>
        </td>
      </tr>
    `).join('');
  }

  async function handleChangeOwnPassword(e) {
    e.preventDefault();
    const currentPassword = document.getElementById('pwd-current').value;
    const newPassword = document.getElementById('pwd-new').value;
    const confirmPassword = document.getElementById('pwd-confirm').value;

    if (newPassword !== confirmPassword) {
      alertError('A confirmação da nova senha não confere.');
      return;
    }

    try {
      showLoader('Atualizando senha...');
      const res = await callApi('apiChangeOwnPassword', APP_STATE.token, { currentPassword, newPassword });
      document.getElementById('form-password').reset();
      closeModal('modal-profile');
      toastSuccess(res.message);
    } catch (err) {
      alertError(err.message);
    } finally {
      hideLoader();
    }
  }

  /* =====================================================================
     BIND DE EVENTOS
     ===================================================================== */
  function bindEvents() {
    document.getElementById('login-form').addEventListener('submit', handleLoginSubmit);
    document.getElementById('toggle-login-pass').addEventListener('click', () => {
      const inp = document.getElementById('login-password');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    ['login-theme-toggle', 'btn-theme-toggle', 'btn-theme-toggle-mobile'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', toggleTheme);
    });

    document.getElementById('btn-logout').addEventListener('click', handleLogout);
    document.getElementById('mobile-btn-logout').addEventListener('click', () => {
      closeModal('modal-mobile-menu');
      handleLogout();
    });

    document.getElementById('btn-open-profile').addEventListener('click', () => openModal('modal-profile'));
    document.getElementById('mobile-btn-profile').addEventListener('click', () => {
      closeModal('modal-mobile-menu');
      openModal('modal-profile');
    });
    document.getElementById('btn-mobile-menu').addEventListener('click', () => openModal('modal-mobile-menu'));

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.gotoTab));
    });
    document.querySelectorAll('[data-mobile-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeModal('modal-mobile-menu');
        switchTab(btn.dataset.mobileGoto);
      });
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.apple-modal-overlay').forEach((overlay) => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal(overlay.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.apple-modal-overlay.is-open').forEach((m) => closeModal(m.id));
      }
    });

    document.getElementById('btn-prev-month').addEventListener('click', () => {
      APP_STATE.mesRef = shiftMesRef(APP_STATE.mesRef, -1);
      loadBootstrapData(true);
    });
    document.getElementById('btn-next-month').addEventListener('click', () => {
      APP_STATE.mesRef = shiftMesRef(APP_STATE.mesRef, 1);
      loadBootstrapData(true);
    });

    document.getElementById('admin-scope-select').addEventListener('change', (e) => {
      APP_STATE.scopeUserId = e.target.value;
      loadBootstrapData(true);
    });

    document.getElementById('btn-new-transaction').addEventListener('click', () => openNewTransacao(0));
    document.getElementById('btn-new-hora').addEventListener('click', openNewHoraExtra);
    document.getElementById('btn-new-card').addEventListener('click', openNewCard);
    document.getElementById('btn-new-category').addEventListener('click', openNewCategory);
    document.getElementById('btn-new-user').addEventListener('click', openNewUser);

    document.querySelectorAll('.tr-tipo-btn').forEach((btn) => {
      btn.addEventListener('click', () => setTrTipoUi(btn.dataset.trTipo));
    });

    document.getElementById('form-transacao').addEventListener('submit', handleSaveTransacao);
    document.getElementById('form-hora-extra').addEventListener('submit', handleSaveHoraExtra);
    ['he-entrada', 'he-saida', 'he-valor-hora'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', updateHoraExtraPreview);
        el.addEventListener('change', updateHoraExtraPreview);
      }
    });

    document.getElementById('form-cartao').addEventListener('submit', handleSaveCard);
    document.getElementById('form-categoria').addEventListener('submit', handleSaveCategory);
    document.getElementById('form-usuario').addEventListener('submit', handleSaveUser);
    document.getElementById('form-password').addEventListener('submit', handleChangeOwnPassword);

    ['filter-trans-search', 'filter-trans-tipo', 'filter-trans-status', 'filter-trans-cartao'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', renderTransacoesTable);
        el.addEventListener('change', renderTransacoesTable);
      }
    });

    document.getElementById('btn-refresh-logs').addEventListener('click', () => loadAdminLogs(true));
    document.getElementById('filter-logs-acao').addEventListener('change', () => loadAdminLogs(true));
    document.getElementById('filter-logs-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') loadAdminLogs(true);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootApp);
  } else {
    bootApp();
  }
