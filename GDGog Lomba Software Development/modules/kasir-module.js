window.KasirModule = {
  cart: {},

  render({ onHighDiscountRequested, onSaleCompleted }) {
    const { getDb, formatRupiah, escapeHtml, postPosCheckout, syncFromServer } = window.NiagaDB;
    const { registry } = window.NiagaTools;
    const db = getDb();

    const kasirSelectEl = document.getElementById('kasir-select');
    const customerDatalistEl = document.getElementById('customer-datalist');
    const posCustomerNameEl = document.getElementById('pos-customer-name');
    const posProductListEl = document.getElementById('pos-product-list');
    const posDiscountInputEl = document.getElementById('pos-discount-input');
    const posFeedbackEl = document.getElementById('pos-feedback');
    const mysqlQueryLogEl = document.getElementById('mysql-query-log');

    const prevKasir = kasirSelectEl.value || (db.cashiers[0] ? db.cashiers[0].id : '');
    kasirSelectEl.innerHTML = db.cashiers
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${c.transactionsCount} trx)</option>`)
      .join('');
    if (prevKasir) kasirSelectEl.value = prevKasir;

    customerDatalistEl.innerHTML = db.customers
      .map((c) => `<option value="${escapeHtml(c.name)}">`)
      .join('');

    posProductListEl.innerHTML = db.products
      .map((p) => {
        const qtyInCart = this.cart[p.sku] || 0;
        return `
          <div class="data-card">
            <div>
              <h4>${escapeHtml(p.name)}</h4>
              <p>${formatRupiah(p.price)} &bull; Stok: ${p.stock}</p>
            </div>
            <div class="qty-controls">
              <button class="btn btn-sm btn-danger pos-sub-btn" data-sku="${escapeHtml(p.sku)}" type="button" ${qtyInCart <= 0 ? 'disabled' : ''}>-</button>
              <span class="count-pill">${qtyInCart}</span>
              <button class="btn btn-sm btn-primary pos-add-btn" data-sku="${escapeHtml(p.sku)}" type="button" ${p.stock <= qtyInCart ? 'disabled' : ''}>+</button>
            </div>
          </div>
        `;
      })
      .join('');

    posProductListEl.querySelectorAll('.pos-add-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sku = btn.dataset.sku;
        this.cart[sku] = (this.cart[sku] || 0) + 1;
        posFeedbackEl.textContent = '';
        posFeedbackEl.classList.remove('error');
        this.render({ onHighDiscountRequested, onSaleCompleted });
      });
    });

    posProductListEl.querySelectorAll('.pos-sub-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sku = btn.dataset.sku;
        if ((this.cart[sku] || 0) > 0) this.cart[sku] -= 1;
        posFeedbackEl.textContent = '';
        posFeedbackEl.classList.remove('error');
        this.render({ onHighDiscountRequested, onSaleCompleted });
      });
    });

    this.renderCart();

    if (!this._bound) {
      this._bound = true;
      posDiscountInputEl.addEventListener('input', () => this.renderCart());

      document.getElementById('btn-pos-checkout').addEventListener('click', async () => {
        const items = Object.entries(this.cart)
          .filter(([, q]) => q > 0)
          .map(([sku, qty]) => ({ sku, qty }));

        const customerName = posCustomerNameEl.value.trim();
        posFeedbackEl.classList.remove('error');

        if (!customerName) {
          posFeedbackEl.textContent = 'Silakan ketik nama pelanggan terlebih dahulu.';
          posFeedbackEl.classList.add('error');
          return;
        }

        if (items.length === 0) {
          posFeedbackEl.textContent = 'Pilih minimal 1 produk terlebih dahulu.';
          posFeedbackEl.classList.add('error');
          return;
        }

        const discountPct = Math.min(50, Math.max(0, Number(posDiscountInputEl.value) || 0));
        const cashierId = kasirSelectEl.value;

        if (discountPct > 15) {
          const prod = getDb().products.find((p) => p.sku === items[0].sku);
          onHighDiscountRequested({
            type: 'pos_high_discount',
            sku: items[0].sku,
            productName: prod ? prod.name : items[0].sku,
            discountPct,
            cashierId,
            customerName,
            items,
            onDone: (res) => {
              if (res && res.ok) {
                this.cart = {};
                posDiscountInputEl.value = 0;
                posCustomerNameEl.value = '';
                posFeedbackEl.textContent = `Disetujui Admin! ${res.orderId} (${res.customer}, ${formatRupiah(res.netTotal)}).`;
                mysqlQueryLogEl.textContent = `-- SQL Query:\n${res.sqlPreview}`;
                mysqlQueryLogEl.classList.remove('hidden');
                onSaleCompleted();
              }
            }
          });
          return;
        }

        const serverRes = await postPosCheckout({ cashierId, customerName, items, discountPct });
        const localRes = registry.record_pos_sale.execute({ cashierId, customerName, items, discountPct });

        if (serverRes && serverRes.ok) {
          await syncFromServer();
        }

        if (localRes.ok) {
          this.cart = {};
          posDiscountInputEl.value = 0;
          posCustomerNameEl.value = '';

          const targetId = serverRes && serverRes.ok ? serverRes.orderId : localRes.orderId;
          const previewSql = serverRes && serverRes.sqlPreview ? serverRes.sqlPreview : localRes.sqlPreview;

          posFeedbackEl.textContent = `Tersimpan! ${targetId} (${localRes.customer}, ${localRes.totalItems} barang, ${formatRupiah(localRes.netTotal)}).`;
          mysqlQueryLogEl.textContent = `-- SQL Query:\n${previewSql}`;
          mysqlQueryLogEl.classList.remove('hidden');
          onSaleCompleted();
        } else {
          posFeedbackEl.textContent = localRes.error;
          posFeedbackEl.classList.add('error');
        }
      });
    }
  },

  renderCart() {
    const { getDb, formatRupiah, escapeHtml } = window.NiagaDB;
    const db = getDb();

    const posCartItemsEl = document.getElementById('pos-cart-items');
    const posCartTotalEl = document.getElementById('pos-cart-total');
    const posTotalItemsEl = document.getElementById('pos-total-items');
    const posDiscountInputEl = document.getElementById('pos-discount-input');

    const entries = Object.entries(this.cart).filter(([, qty]) => qty > 0);
    if (entries.length === 0) {
      posCartItemsEl.innerHTML = '<p class="muted-sm">Belum ada item dipilih.</p>';
      posCartTotalEl.textContent = 'Rp 0';
      posTotalItemsEl.textContent = '0 barang';
      return;
    }

    let total = 0;
    let totalItems = 0;

    posCartItemsEl.innerHTML = entries
      .map(([sku, qty]) => {
        const p = db.products.find((item) => item.sku === sku);
        if (!p) return '';
        const sub = p.price * qty;
        total += sub;
        totalItems += qty;
        return `<div class="hitl-detail-row"><span>${escapeHtml(p.name)} x${qty}</span><strong>${formatRupiah(sub)}</strong></div>`;
      })
      .join('');

    const disc = Math.min(50, Math.max(0, Number(posDiscountInputEl.value) || 0));
    posTotalItemsEl.textContent = `${totalItems} barang`;
    posCartTotalEl.textContent = formatRupiah(Math.round(total * (1 - disc / 100)));
  }
};
