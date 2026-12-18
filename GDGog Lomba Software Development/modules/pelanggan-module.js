window.PelangganModule = {
  render() {
    const { getDb, formatRupiah, escapeHtml } = window.NiagaDB;
    const db = getDb();

    const customerListEl = document.getElementById('customer-list');
    const ordersListEl = document.getElementById('orders-list');

    customerListEl.innerHTML = db.customers
      .map(
        (c) => `
        <div class="data-card">
          <div>
            <h4>${escapeHtml(c.name)} <small>(${escapeHtml(c.id)})</small></h4>
            <p>${escapeHtml(c.phone)} &bull; Poin: ${c.points}</p>
          </div>
          <span class="stock-pill stock-slow">${escapeHtml(c.tier)}</span>
        </div>
      `
      )
      .join('');

    const orderCards = db.orders
      .map(
        (o) => `
        <div class="data-card">
          <div>
            <h4>${escapeHtml(o.orderId)} &mdash; ${escapeHtml(o.customer)}</h4>
            <p>${escapeHtml(o.item)} &bull; ${formatRupiah(o.total)}</p>
          </div>
          <span class="stock-pill ${o.status === 'COMPLETED' || o.status === 'REFUNDED' ? 'stock-ok' : 'stock-low'}">${escapeHtml(o.status)}</span>
        </div>
      `
      )
      .join('');

    const poCards = db.purchaseOrders
      .map(
        (po) => `
        <div class="data-card">
          <div>
            <h4>${escapeHtml(po.poId)} &mdash; ${escapeHtml(po.productName)} (${po.qty}x)</h4>
            <p>${escapeHtml(po.supplier)} &bull; ${formatRupiah(po.totalCost)}</p>
          </div>
          <span class="stock-pill ${po.status === 'DIBAYAR_DIPROSES' ? 'stock-ok' : 'stock-low'}">${escapeHtml(po.status)}</span>
        </div>
      `
      )
      .join('');

    ordersListEl.innerHTML = orderCards + poCards;
  }
};
