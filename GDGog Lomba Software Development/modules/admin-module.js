window.AdminModule = {
  render() {
    const { getDb, formatRupiah, escapeHtml } = window.NiagaDB;
    const db = getDb();

    document.getElementById('stat-customers').textContent = db.customers.length;
    document.getElementById('stat-cashiers').textContent = db.cashiers.length;
    document.getElementById('stat-admins').textContent = db.admins.length;
    document.getElementById('stat-pos').textContent = db.purchaseOrders.length;

    document.getElementById('inventory-list').innerHTML = db.products
      .map((p) => {
        const isLow = p.stock < p.minStock;
        const isSlow = !isLow && p.dailySales < 1;
        const pillClass = isLow ? 'stock-low' : isSlow ? 'stock-slow' : 'stock-ok';
        const pillText = isLow ? `Kritis: ${p.stock}` : isSlow ? `Lambat: ${p.stock}` : `Aman: ${p.stock}`;
        return `
          <div class="data-card">
            <div>
              <h4>${escapeHtml(p.name)}</h4>
              <p>${formatRupiah(p.price)}${p.discountPct > 0 ? ` (Diskon ${p.discountPct}%)` : ''}</p>
            </div>
            <span class="stock-pill ${pillClass}">${pillText}</span>
          </div>
        `;
      })
      .join('');

    const auditLogEl = document.getElementById('audit-log');
    if (db.auditLogs.length === 0) {
      auditLogEl.innerHTML = '<div class="empty-state">Belum ada aktivitas tercatat.</div>';
    } else {
      auditLogEl.innerHTML = db.auditLogs
        .slice(0, 12)
        .map(
          (log) => `
          <div class="audit-item">
            <div class="audit-meta"><strong>${escapeHtml(log.actor)}</strong><span>${escapeHtml(log.time)}</span></div>
            <div><code>${escapeHtml(log.action)}</code> &mdash; ${escapeHtml(log.detail)}</div>
          </div>
        `
        )
        .join('');
    }
  },

  renderStockInsight(insightData) {
    const { escapeHtml } = window.NiagaDB;
    const box = document.getElementById('stock-insight-box');
    if (!insightData || !Array.isArray(insightData.detail)) {
      box.classList.add('hidden');
      return;
    }

    const sumber = insightData.source === 'java-cli' ? 'Java CLI (Server)' : 'Analitik Lokal';
    const rows = insightData.detail
      .map(
        (item) => `
        <div class="insight-row">
          <div>
            <strong>${escapeHtml(item.nama)}</strong>
            <div class="muted-sm">${escapeHtml(item.rekomendasi)}</div>
          </div>
          <span class="stock-pill ${item.kategori === 'STOK_KRITIS' ? 'stock-low' : item.kategori === 'STOK_LAMBAT' ? 'stock-slow' : 'stock-ok'}">
            ${item.estimasiHariHabis} hari
          </span>
        </div>
      `
      )
      .join('');

    box.innerHTML = `
      <h4>Hasil Analisis Stok (${escapeHtml(sumber)})</h4>
      ${rows}
    `;
    box.classList.remove('hidden');
  }
};
