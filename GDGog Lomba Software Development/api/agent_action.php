<?php
require_once __DIR__ . '/../config/koneksi.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    kirimJson(['ok' => false, 'error' => 'Gunakan metode POST.'], 405);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    kirimJson(['ok' => false, 'error' => 'Payload JSON tidak valid.'], 400);
}

$toolName = (string)($input['toolName'] ?? '');
$approved = (bool)($input['approved'] ?? false);
$args = $input['args'] ?? [];

$pdo = getKoneksi();

try {
    $pdo->beginTransaction();

    if (!$approved) {
        catatAuditLog($pdo, 'Admin (Sema)', 'REJECT_AGENT_ACTION', "Menolak eksekusi {$toolName}()");
        $pdo->commit();
        kirimJson(['ok' => true, 'status' => 'REJECTED_BY_ADMIN']);
    }

    if ($toolName === 'create_purchase_order') {
        $sku = (string)($args['sku'] ?? 'SKU-001');
        $qty = max(1, (int)($args['qty'] ?? 20));

        $stmtProd = $pdo->prepare('SELECT sku, nama_produk, harga_modal, nama_supplier FROM produk WHERE sku = ? FOR UPDATE');
        $stmtProd->execute([$sku]);
        $prod = $stmtProd->fetch();
        if (!$prod) {
            throw new RuntimeException('Produk tidak ditemukan.');
        }

        $totalCost = (int)$prod['harga_modal'] * $qty;
        $saldo = (int)$pdo->query('SELECT saldo FROM kas_toko WHERE id = 1 FOR UPDATE')->fetchColumn();
        if ($saldo < $totalCost) {
            throw new RuntimeException('Saldo kas toko tidak mencukupi untuk PO.');
        }

        $poId = 'PO-' . random_int(1000, 9999);
        $pdo->prepare('UPDATE kas_toko SET saldo = saldo - ? WHERE id = 1')->execute([$totalCost]);
        $pdo->prepare('UPDATE produk SET stok = stok + ? WHERE sku = ?')->execute([$qty, $sku]);
        $pdo->prepare("INSERT INTO purchase_orders (po_id, sku, nama_produk, nama_supplier, qty, total_biaya, status) VALUES (?, ?, ?, ?, ?, ?, 'DIBAYAR_DIPROSES')")
            ->execute([$poId, $sku, $prod['nama_produk'], $prod['nama_supplier'], $qty, $totalCost]);

        catatAuditLog($pdo, 'Admin (Sema)', 'APPROVE_PO', "{$poId}: +{$qty} unit {$prod['nama_produk']}");
        $pdo->commit();
        kirimJson(['ok' => true, 'poId' => $poId, 'addedQty' => $qty, 'totalCost' => $totalCost]);
    }

    if ($toolName === 'process_customer_refund') {
        $orderId = (string)($args['orderId'] ?? 'ORD-8821');
        $amount = max(0, (int)($args['amount'] ?? 0));

        $stmtOrd = $pdo->prepare('SELECT order_id, nama_pelanggan, total_harga FROM pesanan WHERE order_id = ? FOR UPDATE');
        $stmtOrd->execute([$orderId]);
        $order = $stmtOrd->fetch();
        if (!$order) {
            throw new RuntimeException('Pesanan tidak ditemukan.');
        }

        $refundVal = $amount > 0 ? $amount : (int)$order['total_harga'];
        $pdo->prepare('UPDATE kas_toko SET saldo = GREATEST(0, saldo - ?) WHERE id = 1')->execute([$refundVal]);
        $pdo->prepare("UPDATE pesanan SET status = 'REFUNDED' WHERE order_id = ?")->execute([$orderId]);

        catatAuditLog($pdo, 'Admin (Sema)', 'APPROVE_REFUND', "{$orderId} ke {$order['nama_pelanggan']} sebesar Rp " . number_format($refundVal, 0, ',', '.'));
        $pdo->commit();
        kirimJson(['ok' => true, 'orderId' => $orderId, 'amount' => $refundVal, 'status' => 'REFUNDED']);
    }

    if ($toolName === 'apply_product_discount') {
        $sku = (string)($args['sku'] ?? 'SKU-003');
        $disc = max(0, min(50, (int)($args['discountPct'] ?? 25)));

        $stmtProd = $pdo->prepare('SELECT sku, nama_produk, harga_jual FROM produk WHERE sku = ? FOR UPDATE');
        $stmtProd->execute([$sku]);
        $prod = $stmtProd->fetch();
        if (!$prod) {
            throw new RuntimeException('Produk tidak ditemukan.');
        }

        $newPrice = (int)round((int)$prod['harga_jual'] * (1 - ($disc / 100)));
        $pdo->prepare('UPDATE produk SET diskon_persen = ?, harga_jual = ? WHERE sku = ?')
            ->execute([$disc, $newPrice, $sku]);

        catatAuditLog($pdo, 'Admin (Sema)', 'APPROVE_PROMO', "Diskon {$disc}% untuk {$prod['nama_produk']}");
        $pdo->commit();
        kirimJson(['ok' => true, 'sku' => $sku, 'discountPct' => $disc, 'newPrice' => $newPrice]);
    }

    $pdo->commit();
    kirimJson(['ok' => true, 'message' => 'Tidak ada perubahan database untuk tool ini.']);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    kirimJson(['ok' => false, 'error' => $e->getMessage()], 400);
}
