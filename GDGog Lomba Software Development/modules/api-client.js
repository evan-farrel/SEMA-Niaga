(() => {
  const STORAGE_KEY = 'sema_niaga_state_v2';

  const FALLBACK_STATE = {
    cashBalance: 12500000,
    activeRole: 'admin',
    admins: [{ id: 'ADM-01', name: 'Sema', role: 'Owner & Otorisator HITL' }],
    cashiers: [
      { id: 'KSR-01', name: 'Marsa Hernadi Pratiwi', shift: 'Pagi (08:00-15:00)', transactionsCount: 14 },
      { id: 'KSR-02', name: 'Apriliandari', shift: 'Sore (15:00-22:00)', transactionsCount: 9 }
    ],
    customers: [
      { id: 'CUST-01', name: 'Satria Mika', phone: '0895-3275-03576', tier: 'Gold', points: 420 },
      { id: 'CUST-02', name: 'Evan Farrel Rasendriya', phone: '0821-3463-7488', tier: 'Silver', points: 185 }
    ],
    products: [
      { sku: 'SKU-001', name: 'Kopi Arabika Gayo 250g', category: 'Minuman', stock: 6, minStock: 15, price: 95000, cost: 62000, dailySales: 4.5, supplierName: 'Koperasi Tani Gayo Mandiri', discountPct: 0 },
      { sku: 'SKU-002', name: 'Matcha Latte Premix 500g', category: 'Minuman', stock: 11, minStock: 20, price: 78000, cost: 48000, dailySales: 3.2, supplierName: 'CV Teh Nusantara', discountPct: 0 },
      { sku: 'SKU-003', name: 'Tumbler Bambu Eko 450ml', category: 'Merchandise', stock: 68, minStock: 15, price: 145000, cost: 80000, dailySales: 0.4, supplierName: 'Perajin Bambu Purworejo', discountPct: 0 },
      { sku: 'SKU-004', name: 'Gula Aren Cair Organik 500ml', category: 'Bahan Baku', stock: 28, minStock: 12, price: 42000, cost: 26000, dailySales: 2.8, supplierName: 'UMKM Gula Semut Banyumas', discountPct: 0 }
    ],
    orders: [
      {
        orderId: 'ORD-8821',
        customerId: 'CUST-01',
        customer: 'Satria Mika',
        cashier: 'Online Store',
        sku: 'SKU-001',
        item: 'Kopi Arabika Gayo 250g (2x)',
        total: 190000,
        status: 'DELIVERED_DAMAGED_CLAIM',
        evidence: 'Foto kemasan vakum sobek saat tiba (terverifikasi resi kurir)'
      },
      {
        orderId: 'ORD-8824',
        customerId: 'CUST-02',
        customer: 'Evan Farrel Rasendriya',
        cashier: 'Marsa Hernadi Pratiwi',
        sku: 'SKU-003',
        item: 'Tumbler Bambu Eko 450ml (1x)',
        total: 145000,
        status: 'COMPLETED',
        evidence: 'Transaksi Kasir POS lunas'
      }
    ],
    purchaseOrders: [],
    auditLogs: [
      { time: '08:00:00', actor: 'Sistem', action: 'INIT_DATA', detail: 'Data awal SEMA NiagaAgent siap digunakan.' }
    ]
  };

  function cloneFallback() {
    return JSON.parse(JSON.stringify(FALLBACK_STATE));
  }

  let stateCache = cloneFallback();
  let backendMode = 'local-storage'; 

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && Array.isArray(parsed.products)) {
        stateCache = { ...cloneFallback(), ...parsed };
      }
    }
  } catch (err) {
  }

  function saveDb() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stateCache));
    } catch (err) {
    }
  }

  async function tryFetchJson(url, options) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      return null;
    }
  }

  async function syncFromServer() {
    if (!window.location.protocol.startsWith('http')) {
      backendMode = 'local-storage';
      return false;
    }

    const nodeData = await tryFetchJson('/api/state');
    if (nodeData && nodeData.ok) {
      stateCache = { ...stateCache, ...nodeData };
      backendMode = 'node-mysql';
      return true;
    }

    const phpData = await tryFetchJson('api/state.php');
    if (phpData && phpData.ok) {
      stateCache = { ...stateCache, ...phpData };
      backendMode = 'php-mysql';
      return true;
    }

    backendMode = 'local-storage';
    return false;
  }

  async function postPosCheckout(payload) {
    if (backendMode === 'node-mysql') {
      return tryFetchJson('/api/pos/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    if (backendMode === 'php-mysql') {
      return tryFetchJson('api/checkout.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    return null;
  }

  async function postAgentExecute(payload) {
    if (backendMode === 'node-mysql') {
      return tryFetchJson('/api/agent/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    if (backendMode === 'php-mysql') {
      return tryFetchJson('api/agent_action.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    }
    return null;
  }

  async function resetDb() {
    stateCache = cloneFallback();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (err) {
    }

    if (backendMode === 'node-mysql') {
      await tryFetchJson('/api/reset', { method: 'POST' });
      await syncFromServer();
    } else if (backendMode === 'php-mysql') {
      await tryFetchJson('api/state.php?action=reset', { method: 'POST' });
      await syncFromServer();
    }
  }

  async function fetchStockInsight() {
    if (backendMode === 'node-mysql') {
      const javaRes = await tryFetchJson('/api/analisis-stok');
      if (javaRes && javaRes.ok && Array.isArray(javaRes.detail)) {
        return javaRes;
      }
    }

    const detail = stateCache.products.map((p) => {
      const hariHabis = p.dailySales > 0 ? Number((p.stock / p.dailySales).toFixed(1)) : 999;
      if (p.stock < p.minStock || hariHabis <= 3) {
        const target = Math.max(p.minStock * 2, Math.ceil(p.dailySales * 10));
        const saranQty = Math.max(5, target - p.stock);
        return {
          sku: p.sku,
          nama: p.name,
          stok: p.stock,
          estimasiHariHabis: hariHabis,
          kategori: 'STOK_KRITIS',
          rekomendasi: `Ajukan PO ${saranQty} unit (${formatRupiah(saranQty * p.cost)})`
        };
      }
      if (p.dailySales < 1 && hariHabis > 30) {
        return {
          sku: p.sku,
          nama: p.name,
          stok: p.stock,
          estimasiHariHabis: hariHabis,
          kategori: 'STOK_LAMBAT',
          rekomendasi: 'Berikan promo diskon 25%'
        };
      }
      return {
        sku: p.sku,
        nama: p.name,
        stok: p.stock,
        estimasiHariHabis: hariHabis,
        kategori: 'AMAN',
        rekomendasi: 'Stok aman'
      };
    });

    return {
      ok: true,
      source: 'js-mirror',
      ringkasan: {
        totalProduk: detail.length,
        stokKritis: detail.filter((d) => d.kategori === 'STOK_KRITIS').length,
        stokLambat: detail.filter((d) => d.kategori === 'STOK_LAMBAT').length
      },
      detail
    };
  }

  function formatRupiah(amount) {
    return 'Rp ' + Number(amount || 0).toLocaleString('id-ID');
  }

  function escapeHtml(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function addAuditLog(actor, action, detail) {
    const now = new Date();
    const time = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    stateCache.auditLogs.unshift({ time, actor, action, detail });
    saveDb();
  }

  window.NiagaDB = {
    getDb: () => stateCache,
    getBackendMode: () => backendMode,
    isMySQLConnected: () => backendMode !== 'local-storage',
    syncFromServer,
    postPosCheckout,
    postAgentExecute,
    fetchStockInsight,
    saveDb,
    resetDb,
    formatRupiah,
    escapeHtml,
    addAuditLog
  };
})();
