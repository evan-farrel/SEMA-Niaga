<?php
require_once __DIR__ . '/../config/koneksi.php';

$pdo = getKoneksi();
$action = $_GET['action'] ?? '';

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $action === 'reset') {
    try {
        $pdo->beginTransaction();

        $pdo->exec('UPDATE kas_toko SET saldo = 12500000 WHERE id = 1');
        $pdo->exec("UPDATE produk SET stok = 6, harga_jual = 95000, diskon_persen = 0 WHERE sku = 'SKU-001'");
        $pdo->exec("UPDATE produk SET stok = 11, harga_jual = 78000, diskon_persen = 0 WHERE sku = 'SKU-002'");
        $pdo->exec("UPDATE produk SET stok = 68, harga_jual = 145000, diskon_persen = 0 WHERE sku = 'SKU-003'");
        $pdo->exec("UPDATE produk SET stok = 28, harga_jual = 42000, diskon_persen = 0 WHERE sku = 'SKU-004'");
        $pdo->exec("UPDATE kasir SET jumlah_transaksi = 14 WHERE kode_kasir = 'KSR-01'");
        $pdo->exec("UPDATE kasir SET jumlah_transaksi = 9 WHERE kode_kasir = 'KSR-02'");
        $pdo->exec("UPDATE pesanan SET status = 'DELIVERED_DAMAGED_CLAIM' WHERE order_id = 'ORD-8821'");
        $pdo->exec("DELETE FROM pesanan WHERE order_id NOT IN ('ORD-8821', 'ORD-8824')");
        $pdo->exec("DELETE FROM pelanggan WHERE kode_pelanggan NOT IN ('CUST-01', 'CUST-02')");
        $pdo->exec("UPDATE pelanggan SET poin = 420 WHERE kode_pelanggan = 'CUST-01'");
        $pdo->exec("UPDATE pelanggan SET poin = 185 WHERE kode_pelanggan = 'CUST-02'");
        $pdo->exec('DELETE FROM purchase_orders');
        $pdo->exec('DELETE FROM agent_traces');
        $pdo->exec('DELETE FROM audit_logs');

        catatAuditLog($pdo, 'Sistem', 'RESET_DEMO', 'Data demo dikembalikan ke kondisi awal melalui PHP API.');
        $pdo->commit();

        kirimJson(['ok' => true, 'message' => 'Database demo berhasil di-reset.']);
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        kirimJson(['ok' => false, 'error' => $e->getMessage()], 500);
    }
}

try {
    $kasRow = $pdo->query('SELECT saldo FROM kas_toko WHERE id = 1')->fetch();
    $cashBalance = $kasRow ? (int)$kasRow['saldo'] : 12500000;

    $admins = $pdo->query('SELECT kode_admin AS id, nama AS name, jabatan AS role FROM admins ORDER BY kode_admin ASC')->fetchAll();

    $cashiersRaw = $pdo->query('SELECT kode_kasir AS id, nama AS name, shift, jumlah_transaksi AS transactionsCount FROM kasir ORDER BY kode_kasir ASC')->fetchAll();
    $cashiers = array_map(static function ($row) {
        $row['transactionsCount'] = (int)$row['transactionsCount'];
        return $row;
    }, $cashiersRaw);

    $customersRaw = $pdo->query('SELECT kode_pelanggan AS id, nama AS name, no_hp AS phone, tier, poin AS points FROM pelanggan ORDER BY kode_pelanggan ASC')->fetchAll();
    $customers = array_map(static function ($row) {
        $row['points'] = (int)$row['points'];
        return $row;
    }, $customersRaw);

    $productsRaw = $pdo->query('SELECT sku, nama_produk AS name, kategori AS category, stok AS stock, stok_minimum AS minStock, harga_jual AS price, harga_modal AS cost, rata_penjualan_harian AS dailySales, nama_supplier AS supplierName, diskon_persen AS discountPct FROM produk ORDER BY sku ASC')->fetchAll();
    $products = array_map(static function ($row) {
        $row['stock'] = (int)$row['stock'];
        $row['minStock'] = (int)$row['minStock'];
        $row['price'] = (int)$row['price'];
        $row['cost'] = (int)$row['cost'];
        $row['dailySales'] = (float)$row['dailySales'];
        $row['discountPct'] = (int)$row['discountPct'];
        return $row;
    }, $productsRaw);

    $ordersRaw = $pdo->query("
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
    ")->fetchAll();
    $orders = array_map(static function ($row) {
        $row['total'] = (int)$row['total'];
        return $row;
    }, $ordersRaw);

    $poRaw = $pdo->query('SELECT po_id AS poId, sku, nama_produk AS productName, nama_supplier AS supplier, qty, total_biaya AS totalCost, status FROM purchase_orders ORDER BY created_at DESC')->fetchAll();
    $purchaseOrders = array_map(static function ($row) {
        $row['qty'] = (int)$row['qty'];
        $row['totalCost'] = (int)$row['totalCost'];
        return $row;
    }, $poRaw);

    $auditLogs = $pdo->query("SELECT DATE_FORMAT(created_at, '%H:%i:%s') AS time, aktor AS actor, aksi AS action, detail FROM audit_logs ORDER BY id DESC LIMIT 20")->fetchAll();

    kirimJson([
        'ok' => true,
        'backend' => 'php-mysql',
        'cashBalance' => $cashBalance,
        'admins' => $admins,
        'cashiers' => $cashiers,
        'customers' => $customers,
        'products' => $products,
        'orders' => $orders,
        'purchaseOrders' => $purchaseOrders,
        'auditLogs' => $auditLogs,
    ]);
} catch (Throwable $e) {
    kirimJson(['ok' => false, 'error' => $e->getMessage()], 500);
}
