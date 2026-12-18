const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const { pool, catatAuditLog } = require('./config/db');
const gitRouter = require('./api/API-git');

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname)));
app.use('/api/git', gitRouter);

function formatRupiah(angka) {
  return 'Rp ' + Number(angka || 0).toLocaleString('id-ID');
}

app.get('/api/state', async (req, res) => {
  try {
    const [kasRows] = await pool.query('SELECT saldo FROM kas_toko WHERE id = 1');
    const cashBalance = kasRows.length ? Number(kasRows[0].saldo) : 12500000;

    const [admins] = await pool.query(
      'SELECT kode_admin AS id, nama AS name, jabatan AS role FROM admins ORDER BY kode_admin ASC'
    );

    const [cashiers] = await pool.query(
      'SELECT kode_kasir AS id, nama AS name, shift, jumlah_transaksi AS transactionsCount FROM kasir ORDER BY kode_kasir ASC'
    );

    const [customers] = await pool.query(
      'SELECT kode_pelanggan AS id, nama AS name, no_hp AS phone, tier, poin AS points FROM pelanggan ORDER BY kode_pelanggan ASC'
    );

    const [productsRaw] = await pool.query(
      'SELECT sku, nama_produk AS name, kategori AS category, stok AS stock, stok_minimum AS minStock, harga_jual AS price, harga_modal AS cost, rata_penjualan_harian AS dailySales, nama_supplier AS supplierName, diskon_persen AS discountPct FROM produk ORDER BY sku ASC'
    );
    const products = productsRaw.map((p) => ({
      ...p,
      stock: Number(p.stock),
      minStock: Number(p.minStock),
      price: Number(p.price),
      cost: Number(p.cost),
      dailySales: Number(p.dailySales),
      discountPct: Number(p.discountPct),
    }));

    const [ordersRaw] = await pool.query(`
      SELECT
        p.order_id AS orderId,
        p.kode_pelanggan AS customerId,
        p.nama_pelanggan AS customer,
        p.nama_kasir AS cashier,
        COALESCE((SELECT d.sku FROM detail_pesanan d WHERE d.order_id = p.order_id LIMIT 1), 'SKU-001') AS sku,
        COALESCE(
          (SELECT GROUP_CONCAT(CONCAT(d.nama_produk, ' (', d.qty, 'x)') SEPARATOR ', ')
           FROM detail_pesanan d WHERE d.order_id = p.order_id),
          CONCAT(p.total_item, ' item')
        ) AS item,
        p.total_harga AS total,
        p.status,
        p.keterangan_bukti AS evidence
      FROM pesanan p
      ORDER BY p.created_at DESC
    `);
    const orders = ordersRaw.map((o) => ({ ...o, total: Number(o.total) }));

    const [poRaw] = await pool.query(
      'SELECT po_id AS poId, sku, nama_produk AS productName, nama_supplier AS supplier, qty, total_biaya AS totalCost, status FROM purchase_orders ORDER BY created_at DESC'
    );
    const purchaseOrders = poRaw.map((po) => ({
      ...po,
      qty: Number(po.qty),
      totalCost: Number(po.totalCost),
    }));

    const [auditLogs] = await pool.query(
      "SELECT DATE_FORMAT(created_at, '%H:%i:%s') AS time, aktor AS actor, aksi AS action, detail FROM audit_logs ORDER BY id DESC LIMIT 20"
    );

    res.json({
      ok: true,
      backend: 'node-mysql',
      cashBalance,
      admins,
      cashiers,
      customers,
      products,
      orders,
      purchaseOrders,
      auditLogs,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/pos/checkout', async (req, res) => {
  const { cashierId = 'KSR-01', customerName = '', items = [], discountPct = 0 } = req.body || {};
  const cleanCustomer = String(customerName).trim();
  const disc = Math.max(0, Math.min(50, Number(discountPct) || 0));

  if (!cleanCustomer || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ ok: false, error: 'Nama pelanggan dan daftar barang wajib diisi.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    let [kasirRows] = await conn.execute('SELECT kode_kasir, nama FROM kasir WHERE kode_kasir = ? LIMIT 1', [cashierId]);
    if (!kasirRows.length) {
      [kasirRows] = await conn.query('SELECT kode_kasir, nama FROM kasir ORDER BY kode_kasir ASC LIMIT 1');
    }
    const kasir = kasirRows[0];

    const [custRows] = await conn.execute(
      'SELECT kode_pelanggan, nama FROM pelanggan WHERE LOWER(nama) = LOWER(?) LIMIT 1',
      [cleanCustomer]
    );

    let customer;
    if (custRows.length) {
      customer = custRows[0];
    } else {
      const [[{ total }]] = await conn.query('SELECT COUNT(*) AS total FROM pelanggan');
      const newCode = 'CUST-' + String(total + 1).padStart(2, '0');
      await conn.execute(
        "INSERT INTO pelanggan (kode_pelanggan, nama, no_hp, tier, poin) VALUES (?, ?, '-', 'Reguler', 0)",
        [newCode, cleanCustomer]
      );
      customer = { kode_pelanggan: newCode, nama: cleanCustomer };
    }

    let grossTotal = 0;
    let totalItems = 0;
    const resolvedItems = [];

    for (const row of items) {
      const qty = Math.max(1, Number(row.qty) || 0);
      const [prodRows] = await conn.execute(
        'SELECT sku, nama_produk, stok, harga_jual FROM produk WHERE sku = ? FOR UPDATE',
        [row.sku]
      );
      if (!prodRows.length) {
        throw new Error(`Produk ${row.sku} tidak ditemukan.`);
      }
      const prod = prodRows[0];
      if (Number(prod.stok) < qty) {
        throw new Error(`Stok ${prod.nama_produk} tidak mencukupi.`);
      }

      const subtotal = Number(prod.harga_jual) * qty;
      grossTotal += subtotal;
      totalItems += qty;
      resolvedItems.push({
        sku: prod.sku,
        nama_produk: prod.nama_produk,
        qty,
        harga_satuan: Number(prod.harga_jual),
        subtotal,
      });

      await conn.execute('UPDATE produk SET stok = stok - ? WHERE sku = ?', [qty, prod.sku]);
    }

    const netTotal = Math.round(grossTotal * (1 - disc / 100));
    const earnedPoints = Math.floor(netTotal / 10000);
    const orderId = 'ORD-' + Math.floor(8830 + Math.random() * 1160);
    const evidence = `Transaksi Kasir POS (${kasir.nama})`;

    await conn.execute(
      "INSERT INTO pesanan (order_id, kode_pelanggan, nama_pelanggan, nama_kasir, total_item, total_harga, diskon_persen, status, keterangan_bukti) VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)",
      [orderId, customer.kode_pelanggan, customer.nama, kasir.nama, totalItems, netTotal, disc, evidence]
    );

    for (const item of resolvedItems) {
      await conn.execute(
        'INSERT INTO detail_pesanan (order_id, sku, nama_produk, qty, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?, ?)',
        [orderId, item.sku, item.nama_produk, item.qty, item.harga_satuan, item.subtotal]
      );
    }

    await conn.execute('UPDATE pelanggan SET poin = poin + ? WHERE kode_pelanggan = ?', [
      earnedPoints,
      customer.kode_pelanggan,
    ]);
    await conn.execute('UPDATE kasir SET jumlah_transaksi = jumlah_transaksi + 1 WHERE kode_kasir = ?', [
      kasir.kode_kasir,
    ]);
    await conn.execute('UPDATE kas_toko SET saldo = saldo + ? WHERE id = 1', [netTotal]);

    await catatAuditLog(
      conn,
      `Kasir (${kasir.nama})`,
      'POS_CHECKOUT',
      `${orderId}: ${customer.nama} - ${formatRupiah(netTotal)}`
    );

    await conn.commit();

    const sqlPreview = `INSERT INTO pesanan (order_id, kode_pelanggan, nama_pelanggan, nama_kasir, total_item, total_harga, diskon_persen, status) VALUES ('${orderId}', '${customer.kode_pelanggan}', '${customer.nama.replace(/'/g, "\\'")}', '${kasir.nama.replace(/'/g, "\\'")}', ${totalItems}, ${netTotal}, ${disc}, 'COMPLETED');`;

    res.json({
      ok: true,
      orderId,
      customer: customer.nama,
      totalItems,
      netTotal,
      sqlPreview,
    });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ ok: false, error: err.message });
  } finally {
    conn.release();
  }
});

app.post('/api/agent/execute', async (req, res) => {
  const { toolName = '', approved = false, args = {} } = req.body || {};
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    if (!approved) {
      await catatAuditLog(conn, 'Admin (Sema)', 'REJECT_AGENT_ACTION', `Menolak eksekusi ${toolName}()`);
      await conn.commit();
      return res.json({ ok: true, status: 'REJECTED_BY_ADMIN' });
    }

    if (toolName === 'create_purchase_order') {
      const sku = String(args.sku || 'SKU-001');
      const qty = Math.max(1, Number(args.qty) || 20);
      const [prodRows] = await conn.execute(
        'SELECT sku, nama_produk, harga_modal, nama_supplier FROM produk WHERE sku = ? FOR UPDATE',
        [sku]
      );
      if (!prodRows.length) throw new Error('Produk tidak ditemukan.');
      const prod = prodRows[0];
      const totalCost = Number(prod.harga_modal) * qty;

      const [[kasRow]] = await conn.query('SELECT saldo FROM kas_toko WHERE id = 1 FOR UPDATE');
      if (Number(kasRow.saldo) < totalCost) throw new Error('Saldo kas tidak mencukupi.');

      const poId = 'PO-' + Math.floor(1000 + Math.random() * 9000);
      await conn.execute('UPDATE kas_toko SET saldo = saldo - ? WHERE id = 1', [totalCost]);
      await conn.execute('UPDATE produk SET stok = stok + ? WHERE sku = ?', [qty, sku]);
      await conn.execute(
        "INSERT INTO purchase_orders (po_id, sku, nama_produk, nama_supplier, qty, total_biaya, status) VALUES (?, ?, ?, ?, ?, ?, 'DIBAYAR_DIPROSES')",
        [poId, sku, prod.nama_produk, prod.nama_supplier, qty, totalCost]
      );

      await catatAuditLog(conn, 'Admin (Sema)', 'APPROVE_PO', `${poId}: +${qty} unit ${prod.nama_produk}`);
      await conn.commit();
      return res.json({ ok: true, poId, addedQty: qty, totalCost });
    }

    if (toolName === 'process_customer_refund') {
      const orderId = String(args.orderId || 'ORD-8821');
      const [ordRows] = await conn.execute(
        'SELECT order_id, nama_pelanggan, total_harga FROM pesanan WHERE order_id = ? FOR UPDATE',
        [orderId]
      );
      if (!ordRows.length) throw new Error('Pesanan tidak ditemukan.');
      const order = ordRows[0];
      const refundVal = Math.max(0, Number(args.amount) || Number(order.total_harga));

      await conn.execute('UPDATE kas_toko SET saldo = GREATEST(0, saldo - ?) WHERE id = 1', [refundVal]);
      await conn.execute("UPDATE pesanan SET status = 'REFUNDED' WHERE order_id = ?", [orderId]);
      await catatAuditLog(
        conn,
        'Admin (Sema)',
        'APPROVE_REFUND',
        `${orderId} ke ${order.nama_pelanggan} sebesar ${formatRupiah(refundVal)}`
      );

      await conn.commit();
      return res.json({ ok: true, orderId, amount: refundVal, status: 'REFUNDED' });
    }

    if (toolName === 'apply_product_discount') {
      const sku = String(args.sku || 'SKU-003');
      const disc = Math.max(0, Math.min(50, Number(args.discountPct) || 25));
      const [prodRows] = await conn.execute(
        'SELECT sku, nama_produk, harga_jual FROM produk WHERE sku = ? FOR UPDATE',
        [sku]
      );
      if (!prodRows.length) throw new Error('Produk tidak ditemukan.');
      const prod = prodRows[0];
      const newPrice = Math.round(Number(prod.harga_jual) * (1 - disc / 100));

      await conn.execute('UPDATE produk SET diskon_persen = ?, harga_jual = ? WHERE sku = ?', [disc, newPrice, sku]);
      await catatAuditLog(conn, 'Admin (Sema)', 'APPROVE_PROMO', `Diskon ${disc}% untuk ${prod.nama_produk}`);

      await conn.commit();
      return res.json({ ok: true, sku, discountPct: disc, newPrice });
    }

    await conn.commit();
    res.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    res.status(400).json({ ok: false, error: err.message });
  } finally {
    conn.release();
  }
});

app.post('/api/reset', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE kas_toko SET saldo = 12500000 WHERE id = 1');
    await conn.query("UPDATE produk SET stok = 6, harga_jual = 95000, diskon_persen = 0 WHERE sku = 'SKU-001'");
    await conn.query("UPDATE produk SET stok = 11, harga_jual = 78000, diskon_persen = 0 WHERE sku = 'SKU-002'");
    await conn.query("UPDATE produk SET stok = 68, harga_jual = 145000, diskon_persen = 0 WHERE sku = 'SKU-003'");
    await conn.query("UPDATE produk SET stok = 28, harga_jual = 42000, diskon_persen = 0 WHERE sku = 'SKU-004'");
    await conn.query("UPDATE kasir SET jumlah_transaksi = 14 WHERE kode_kasir = 'KSR-01'");
    await conn.query("UPDATE kasir SET jumlah_transaksi = 9 WHERE kode_kasir = 'KSR-02'");
    await conn.query("UPDATE pesanan SET status = 'DELIVERED_DAMAGED_CLAIM' WHERE order_id = 'ORD-8821'");
    await conn.query("DELETE FROM pesanan WHERE order_id NOT IN ('ORD-8821', 'ORD-8824')");
    await conn.query("DELETE FROM pelanggan WHERE kode_pelanggan NOT IN ('CUST-01', 'CUST-02')");
    await conn.query("UPDATE pelanggan SET poin = 420 WHERE kode_pelanggan = 'CUST-01'");
    await conn.query("UPDATE pelanggan SET poin = 185 WHERE kode_pelanggan = 'CUST-02'");
    await conn.query('DELETE FROM purchase_orders');
    await conn.query('DELETE FROM agent_traces');
    await conn.query('DELETE FROM audit_logs');
    await catatAuditLog(conn, 'Sistem', 'RESET_DEMO', 'Data demo dikembalikan ke kondisi awal melalui Node.js API.');
    await conn.commit();
    res.json({ ok: true });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    conn.release();
  }
});

app.get('/api/analisis-stok', (req, res) => {
  const javaDir = path.join(__dirname, 'java');
  const scriptPath = path.join(javaDir, 'AnalisisStok.java');
  const classPath = path.join(javaDir, 'AnalisisStok.class');
  const javaArgs = fs.existsSync(classPath)
    ? ['-cp', javaDir, 'AnalisisStok', '--json']
    : [scriptPath, '--json'];

  execFile('java', javaArgs, { cwd: __dirname, timeout: 10000 }, (err, stdout) => {
    if (err) {
      return res.json({
        ok: false,
        message: 'Java CLI tidak tersedia di PATH, silakan jalankan java/AnalisisStok.java secara manual.',
      });
    }
    try {
      const parsed = JSON.parse(stdout);
      res.json({ ok: true, source: 'java-cli', ...parsed });
    } catch (parseErr) {
      res.status(500).json({ ok: false, error: 'Output JSON Java tidak valid.' });
    }
  });
});

app.get('/api/audit-keuangan', (req, res) => {
  const goScript = path.join(__dirname, 'go', 'audit_keuangan.go');
  const goExe = path.join(__dirname, 'go', process.platform === 'win32' ? 'audit_keuangan.exe' : 'audit_keuangan');
  const cmd = fs.existsSync(goExe) ? goExe : 'go';
  const args = fs.existsSync(goExe) ? ['--json'] : ['run', goScript, '--json'];

  execFile(cmd, args, { cwd: __dirname, timeout: 15000 }, (err, stdout) => {
    if (err) {
      return res.json({
        ok: false,
        message: 'Go CLI tidak tersedia di PATH, silakan jalankan go/audit_keuangan.go secara manual.',
      });
    }
    try {
      const parsed = JSON.parse(stdout);
      res.json({ ok: true, source: 'go-cli', ...parsed });
    } catch (parseErr) {
      res.status(500).json({ ok: false, error: 'Output JSON Go tidak valid.' });
    }
  });
});

app.listen(PORT, () => {
  console.log(`Server SEMA NiagaAgent berjalan di http://localhost:${PORT}`);
});
