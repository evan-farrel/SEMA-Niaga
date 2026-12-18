<?php
require_once __DIR__ . '/../config/koneksi.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    kirimJson(['ok' => false, 'error' => 'Gunakan metode POST untuk checkout.'], 405);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    kirimJson(['ok' => false, 'error' => 'Payload JSON tidak valid.'], 400);
}

$cashierId = trim((string)($input['cashierId'] ?? 'KSR-01'));
$customerName = trim((string)($input['customerName'] ?? ''));
$items = $input['items'] ?? [];
$discountPct = max(0, min(50, (int)($input['discountPct'] ?? 0)));

if ($customerName === '' || !is_array($items) || count($items) === 0) {
    kirimJson(['ok' => false, 'error' => 'Nama pelanggan dan daftar barang wajib diisi.'], 400);
}

$pdo = getKoneksi();

try {
    $pdo->beginTransaction();

    // 1. Cari data kasir
    $stmtKasir = $pdo->prepare('SELECT kode_kasir, nama FROM kasir WHERE kode_kasir = ? LIMIT 1');
    $stmtKasir->execute([$cashierId]);
    $kasir = $stmtKasir->fetch();
    if (!$kasir) {
        $kasir = $pdo->query('SELECT kode_kasir, nama FROM kasir ORDER BY kode_kasir ASC LIMIT 1')->fetch();
    }

    // 2. Cari pelanggan atau buat baru jika belum terdaftar
    $stmtCust = $pdo->prepare('SELECT kode_pelanggan, nama FROM pelanggan WHERE LOWER(nama) = LOWER(?) LIMIT 1');
    $stmtCust->execute([$customerName]);
    $customer = $stmtCust->fetch();

    if (!$customer) {
        $countCust = (int)$pdo->query('SELECT COUNT(*) FROM pelanggan')->fetchColumn();
        $newCustCode = 'CUST-' . str_pad((string)($countCust + 1), 2, '0', STR_PAD_LEFT);
        $stmtInsertCust = $pdo->prepare("INSERT INTO pelanggan (kode_pelanggan, nama, no_hp, tier, poin) VALUES (?, ?, '-', 'Reguler', 0)");
        $stmtInsertCust->execute([$newCustCode, $customerName]);
        $customer = ['kode_pelanggan' => $newCustCode, 'nama' => $customerName];
    }

    $grossTotal = 0;
    $totalItems = 0;
    $resolvedItems = [];

    $stmtProd = $pdo->prepare('SELECT sku, nama_produk, stok, harga_jual FROM produk WHERE sku = ? FOR UPDATE');
    $stmtUpdateStock = $pdo->prepare('UPDATE produk SET stok = stok - ? WHERE sku = ?');

    foreach ($items as $row) {
        $sku = (string)($row['sku'] ?? '');
        $qty = max(1, (int)($row['qty'] ?? 0));

        $stmtProd->execute([$sku]);
        $prod = $stmtProd->fetch();
        if (!$prod) {
            throw new RuntimeException("Produk {$sku} tidak ditemukan di database.");
        }
        if ((int)$prod['stok'] < $qty) {
            throw new RuntimeException("Stok {$prod['nama_produk']} tidak mencukupi (tersisa {$prod['stok']}).");
        }

        $subtotal = (int)$prod['harga_jual'] * $qty;
        $grossTotal += $subtotal;
        $totalItems += $qty;
        $resolvedItems[] = [
            'sku' => $prod['sku'],
            'nama_produk' => $prod['nama_produk'],
            'qty' => $qty,
            'harga_satuan' => (int)$prod['harga_jual'],
            'subtotal' => $subtotal,
        ];

        $stmtUpdateStock->execute([$qty, $sku]);
    }

    $netTotal = (int)round($grossTotal * (1 - ($discountPct / 100)));
    $earnedPoints = (int)floor($netTotal / 10000);
    $orderId = 'ORD-' . random_int(8830, 9999);
    $evidence = "Transaksi Kasir POS ({$kasir['nama']})";

    $stmtOrder = $pdo->prepare("
        INSERT INTO pesanan (order_id, kode_pelanggan, nama_pelanggan, nama_kasir, total_item, total_harga, diskon_persen, status, keterangan_bukti)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?)
    ");
    $stmtOrder->execute([
        $orderId,
        $customer['kode_pelanggan'],
        $customer['nama'],
        $kasir['nama'],
        $totalItems,
        $netTotal,
        $discountPct,
        $evidence,
    ]);

    $stmtDetail = $pdo->prepare('INSERT INTO detail_pesanan (order_id, sku, nama_produk, qty, harga_satuan, subtotal) VALUES (?, ?, ?, ?, ?, ?)');
    foreach ($resolvedItems as $item) {
        $stmtDetail->execute([
            $orderId,
            $item['sku'],
            $item['nama_produk'],
            $item['qty'],
            $item['harga_satuan'],
            $item['subtotal'],
        ]);
    }

    $pdo->prepare('UPDATE pelanggan SET poin = poin + ? WHERE kode_pelanggan = ?')
        ->execute([$earnedPoints, $customer['kode_pelanggan']]);

    $pdo->prepare('UPDATE kasir SET jumlah_transaksi = jumlah_transaksi + 1 WHERE kode_kasir = ?')
        ->execute([$kasir['kode_kasir']]);

    $pdo->prepare('UPDATE kas_toko SET saldo = saldo + ? WHERE id = 1')
        ->execute([$netTotal]);

    catatAuditLog(
        $pdo,
        "Kasir ({$kasir['nama']})",
        'POS_CHECKOUT',
        "{$orderId}: {$customer['nama']} - Rp " . number_format($netTotal, 0, ',', '.')
    );

    $pdo->commit();

    $sqlPreview = sprintf(
        "INSERT INTO pesanan (order_id, kode_pelanggan, nama_pelanggan, nama_kasir, total_item, total_harga, diskon_persen, status) VALUES ('%s', '%s', '%s', '%s', %d, %d, %d, 'COMPLETED');",
        $orderId,
        $customer['kode_pelanggan'],
        addslashes($customer['nama']),
        addslashes($kasir['nama']),
        $totalItems,
        $netTotal,
        $discountPct
    );

    kirimJson([
        'ok' => true,
        'orderId' => $orderId,
        'customer' => $customer['nama'],
        'totalItems' => $totalItems,
        'netTotal' => $netTotal,
        'sqlPreview' => $sqlPreview,
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    kirimJson(['ok' => false, 'error' => $e->getMessage()], 400);
}
