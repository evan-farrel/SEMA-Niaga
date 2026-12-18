document.addEventListener('DOMContentLoaded', async () => {
  const {
    getDb,
    saveDb,
    resetDb,
    formatRupiah,
    escapeHtml,
    syncFromServer,
    getBackendMode,
    fetchStockInsight
  } = window.NiagaDB;

  const cashBalanceEl = document.getElementById('cash-balance');
  const activeUserLabelEl = document.getElementById('active-user-label');
  const dbModeBadgeEl = document.getElementById('db-mode-badge');
  const roleBtns = document.querySelectorAll('.role-btn');
  const navBtns = document.querySelectorAll('.nav-btn');
  const statusBadgeEl = document.getElementById('agent-status-badge');
  const scenarioBtns = document.querySelectorAll('.scenario-btn');
  const commandForm = document.getElementById('agent-command-form');
  const agentInput = document.getElementById('agent-input');
  const btnRunAgent = document.getElementById('btn-run-agent');
  const btnResetSim = document.getElementById('btn-reset-sim');
  const btnStockInsight = document.getElementById('btn-run-stock-insight');

  const hitlGateEl = document.getElementById('hitl-gate');
  const hitlTitleEl = document.getElementById('hitl-title');
  const hitlReasonEl = document.getElementById('hitl-reason');
  const hitlToolNameEl = document.getElementById('hitl-tool-name');
  const hitlImpactEl = document.getElementById('hitl-impact');
  const hitlParamLabelEl = document.getElementById('hitl-param-label');
  const hitlParamInputEl = document.getElementById('hitl-param-input');
  const hitlRoleWarningEl = document.getElementById('hitl-role-warning');
  const hitlCurrentRoleTextEl = document.getElementById('hitl-current-role-text');
  const btnSwitchToAdmin = document.getElementById('btn-switch-to-admin');
  const hitlActionsEl = document.getElementById('hitl-actions');
  const btnApproveHitl = document.getElementById('btn-approve-hitl');
  const btnRejectHitl = document.getElementById('btn-reject-hitl');

  const traceListEl = document.getElementById('execution-trace');
  const traceCountEl = document.getElementById('trace-count');
  const kasirSelectEl = document.getElementById('kasir-select');

  let traceCount = 0;

  function updateBackendBadge() {
    const mode = getBackendMode();
    if (mode === 'node-mysql') {
      dbModeBadgeEl.textContent = 'Node.js + MySQL';
      dbModeBadgeEl.classList.add('connected');
    } else if (mode === 'php-mysql') {
      dbModeBadgeEl.textContent = 'PHP XAMPP + MySQL';
      dbModeBadgeEl.classList.add('connected');
    } else {
      dbModeBadgeEl.textContent = 'Mode Simulasi Lokal';
      dbModeBadgeEl.classList.remove('connected');
    }
  }

  function switchView(viewName) {
    navBtns.forEach((b) => b.classList.toggle('active', b.dataset.view === viewName));
    document.querySelectorAll('.mobile-view').forEach((v) => {
      v.classList.toggle('active', v.id === `view-${viewName}`);
    });
  }

  function updateRoleUi() {
    const db = getDb();
    roleBtns.forEach((b) => b.classList.toggle('active', b.dataset.role === db.activeRole));

    if (db.activeRole === 'admin') {
      activeUserLabelEl.textContent = `Admin: ${db.admins[0].name} (Owner)`;
    } else if (db.activeRole === 'kasir') {
      const activeKasir = db.cashiers.find((c) => c.id === kasirSelectEl.value) || db.cashiers[0];
      activeUserLabelEl.textContent = `Kasir: ${activeKasir.name}`;
    } else {
      activeUserLabelEl.textContent = `Pelanggan: ${db.customers[0].name}`;
    }

    const isAdmin = db.activeRole === 'admin';
    if (!hitlGateEl.classList.contains('hidden')) {
      hitlRoleWarningEl.classList.toggle('hidden', isAdmin);
      hitlActionsEl.classList.toggle('hidden', !isAdmin);
      hitlCurrentRoleTextEl.textContent = db.activeRole.toUpperCase();
    }
  }

  function renderAllModules() {
    const db = getDb();
    cashBalanceEl.textContent = formatRupiah(db.cashBalance);

    window.KasirModule.render({
      onHighDiscountRequested: (payload) => startWorkflow(payload),
      onSaleCompleted: () => renderAllModules()
    });
    window.PelangganModule.render();
    window.AdminModule.render();
    updateRoleUi();
    updateBackendBadge();
  }

  function appendTraceItem({ tool, mode, message, payload }) {
    if (traceCount === 0) traceListEl.innerHTML = '';
    traceCount += 1;
    traceCountEl.textContent = `${traceCount} langkah`;

    let itemClass = 'trace-item';
    let badgeClass = 'trace-mode';
    let badgeLabel = 'OTONOM';

    if (mode === 'HITL_PAUSED') {
      itemClass += ' type-hitl';
      badgeClass += ' mode-hitl';
      badgeLabel = 'MENUNGGU ADMIN';
    } else if (mode === 'HUMAN_APPROVED') {
      itemClass += ' type-success';
      badgeClass += ' mode-human-ok';
      badgeLabel = 'DISETUJUI ADMIN';
    } else if (mode === 'HUMAN_REJECTED') {
      itemClass += ' type-rejected';
      badgeClass += ' mode-human-no';
      badgeLabel = 'DITOLAK';
    }

    const el = document.createElement('div');
    el.className = itemClass;
    el.innerHTML = `
      <div class="trace-top">
        <span class="trace-tool">${escapeHtml(tool)}()</span>
        <span class="${badgeClass}">${badgeLabel}</span>
      </div>
      <p class="trace-msg">${escapeHtml(message)}</p>
      <pre class="trace-json">${escapeHtml(JSON.stringify(payload, null, 2))}</pre>
    `;
    traceListEl.prepend(el);
    renderAllModules();
  }

  function updateAgentUiStatus(status) {
    const map = {
      IDLE: ['SIAP (IDLE)', 'status-idle'],
      RUNNING: ['BERJALAN OTONOM...', 'status-running'],
      AWAITING_HUMAN: ['MENUNGGU ADMIN', 'status-paused'],
      COMPLETED: ['SELESAI', 'status-done'],
      REJECTED: ['DIBATALKAN ADMIN', 'status-rejected']
    };
    const [label, cls] = map[status] || map.IDLE;
    statusBadgeEl.textContent = label;
    statusBadgeEl.className = `status-badge ${cls}`;

    const isBusy = status === 'RUNNING' || status === 'AWAITING_HUMAN';
    scenarioBtns.forEach((b) => { b.disabled = isBusy; });
    btnRunAgent.disabled = isBusy;
    agentInput.disabled = isBusy;

    if (status !== 'AWAITING_HUMAN') {
      hitlGateEl.classList.add('hidden');
    }
  }

  const orchestrator = new window.NiagaAgentOrchestrator({
    onStateChange: updateAgentUiStatus,
    onTrace: appendTraceItem,
    onApprovalNeeded: (meta, args, toolName) => {
      hitlTitleEl.textContent = meta.title;
      hitlReasonEl.textContent = meta.reason;
      hitlToolNameEl.textContent = `${toolName}()`;
      hitlImpactEl.textContent = meta.impact;
      hitlParamLabelEl.textContent = meta.paramLabel;
      hitlParamInputEl.value = meta.defaultValue;
      hitlGateEl.classList.remove('hidden');
      updateRoleUi();
    }
  });

  function startWorkflow(trigger) {
    traceCount = 0;
    traceCountEl.textContent = '0 langkah';
    traceListEl.innerHTML = '';
    switchView('agen');
    orchestrator.start(trigger);
  }

  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  roleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const db = getDb();
      db.activeRole = btn.dataset.role;
      saveDb();
      updateRoleUi();
      if (db.activeRole === 'kasir') switchView('kasir');
      if (db.activeRole === 'pelanggan') switchView('pelanggan');
      if (db.activeRole === 'admin') switchView('agen');
    });
  });

  btnSwitchToAdmin.addEventListener('click', () => {
    const db = getDb();
    db.activeRole = 'admin';
    saveDb();
    updateRoleUi();
  });

  scenarioBtns.forEach((btn) => {
    btn.addEventListener('click', () => startWorkflow(btn.dataset.scenario));
  });

  commandForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = agentInput.value.trim();
    if (!val) return;
    startWorkflow(val);
    agentInput.value = '';
  });

  btnApproveHitl.addEventListener('click', async () => {
    await orchestrator.resolveHumanDecision({
      approved: true,
      modifiedParamValue: hitlParamInputEl.value
    });
  });

  btnRejectHitl.addEventListener('click', async () => {
    await orchestrator.resolveHumanDecision({ approved: false });
  });

  kasirSelectEl.addEventListener('change', updateRoleUi);

  btnStockInsight.addEventListener('click', async () => {
    const insight = await fetchStockInsight();
    window.AdminModule.renderStockInsight(insight);
  });

  btnResetSim.addEventListener('click', async () => {
    orchestrator.reset();
    await resetDb();
    window.KasirModule.cart = {};
    traceCount = 0;
    traceCountEl.textContent = '0 langkah';
    traceListEl.innerHTML = '<div class="empty-state">Pilih skenario atau ketik perintah untuk menjalankan agen AI.</div>';
    document.getElementById('pos-feedback').textContent = '';
    document.getElementById('mysql-query-log').classList.add('hidden');
    document.getElementById('stock-insight-box').classList.add('hidden');
    renderAllModules();
  });

  await syncFromServer();
  renderAllModules();
});
