window.NiagaTools = (() => {
  const { getDb, saveDb, formatRupiah, addAuditLog } = window.NiagaDB;

  const registry = {
    check_inventory: {
      requiresApproval: false,
      execute({ sku }) {
        const db = getDb();
        const item = sku
          ? db.products.find((p) => p.sku === sku)
          : db.products.find((p) => p.stock < p.minStock) || db.products[0];

        if (!item) return { ok: false, error: 'Produk tidak ditemukan' };

        const status =
          item.stock < item.minStock
            ? 'STOK_KRITIS'
            : item.dailySales < 1
              ? 'STOK_LAMBAT'
              : 'AMAN';

        return {
          ok: true,
          sku: item.sku,
          name: item.name,
          stock: item.stock,
          minStock: item.minStock,
          dailySales: item.dailySales,
          status,
          supplier: item.supplierName
        };
      }
    },

    analyze_stock_forecast: {
      requiresApproval: false,
      execute() {
        const db = getDb();
        const report = db.products.map((p) => {
          const daysLeft = p.dailySales > 0 ? Number((p.stock / p.dailySales).toFixed(1)) : 999;
          return {
            sku: p.sku,
            name: p.name,
            stock: p.stock,
            daysLeft,
            status: p.stock < p.minStock ? 'KRITIS' : p.dailySales < 1 ? 'LAMBAT' : 'AMAN'
          };
        });
        return { ok: true, totalProducts: report.length, report };
      }
    },

    create_purchase_order: {
      requiresApproval: true,
      getApprovalMeta(args) {
        const db = getDb();
        const item = db.products.find((p) => p.sku === args.sku) || db.products[0];
        const qty = Number(args.qty) || 20;
        const totalCost = item.cost * qty;
        return {
          title: `Otorisasi Pembayaran PO: ${item.name}`,
          reason: `Stok ${item.name} tersisa ${item.stock} unit (di bawah batas minimum ${item.minStock}). Agen menyiapkan PO ke ${item.supplierName}.`,
          impact: `Saldo Kas berkurang ${formatRupiah(totalCost)}`,
          paramLabel: 'Jumlah Restock (Unit):',
          defaultValue: qty
        };
      },
      execute({ sku, qty }) {
        const db = getDb();
        const item = db.products.find((p) => p.sku === sku) || db.products[0];
        const finalQty = Math.max(1, Number(qty) || 20);
        const totalCost = item.cost * finalQty;

        if (db.cashBalance < totalCost) {
          return { ok: false, error: 'Saldo kas tidak mencukupi untuk pembayaran PO.' };
        }

        db.cashBalance -= totalCost;
        item.stock += finalQty;

        const poId = 'PO-' + Math.floor(1000 + Math.random() * 9000);
        db.purchaseOrders.unshift({
          poId,
          sku: item.sku,
          productName: item.name,
          supplier: item.supplierName,
          qty: finalQty,
          totalCost,
          status: 'DIBAYAR_DIPROSES'
        });

        addAuditLog('Admin (Sema)', 'APPROVE_PO', `${poId}: +${finalQty} unit ${item.name} (${formatRupiah(totalCost)})`);
        saveDb();

        return {
          ok: true,
          poId,
          product: item.name,
          addedQty: finalQty,
          newStock: item.stock,
          paid: formatRupiah(totalCost)
        };
      }
    },

    verify_order_claim: {
      requiresApproval: false,
      execute({ orderId }) {
        const db = getDb();
        const order = db.orders.find((o) => o.orderId === orderId) || db.orders[0];
        if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };
        return {
          ok: true,
          orderId: order.orderId,
          customer: order.customer,
          item: order.item,
          total: order.total,
          evidence: order.evidence,
          eligibleForRefund: order.status !== 'REFUNDED'
        };
      }
    },

    process_customer_refund: {
      requiresApproval: true,
      getApprovalMeta(args) {
        const db = getDb();
        const order = db.orders.find((o) => o.orderId === args.orderId) || db.orders[0];
        return {
          title: `Otorisasi Refund Dana: ${order.orderId}`,
          reason: `Klaim kerusakan terverifikasi untuk ${order.customer} (${order.evidence}).`,
          impact: `Pengembalian dana sebesar ${formatRupiah(order.total)} dari kas toko`,
          paramLabel: 'Nominal Refund (Rp):',
          defaultValue: order.total
        };
      },
      execute({ orderId, amount }) {
        const db = getDb();
        const order = db.orders.find((o) => o.orderId === orderId) || db.orders[0];
        const refundVal = Math.max(0, Number(amount) || order.total);

        db.cashBalance = Math.max(0, db.cashBalance - refundVal);
        order.status = 'REFUNDED';

        addAuditLog('Admin (Sema)', 'APPROVE_REFUND', `${order.orderId} ke ${order.customer} sebesar ${formatRupiah(refundVal)}`);
        saveDb();

        return {
          ok: true,
          orderId: order.orderId,
          refundedTo: order.customer,
          amount: formatRupiah(refundVal),
          status: 'REFUNDED'
        };
      }
    },

    apply_product_discount: {
      requiresApproval: true,
      getApprovalMeta(args) {
        const db = getDb();
        const item = db.products.find((p) => p.sku === args.sku) || db.products[2];
        const disc = Number(args.discountPct) || 25;
        return {
          title: `Otorisasi Diskon Promo: ${item.name}`,
          reason: `Perputaran stok ${item.name} lambat (${item.dailySales} unit/hari, stok ${item.stock} unit).`,
          impact: `Harga jual turun ${disc}% menjadi ${formatRupiah(Math.round(item.price * (1 - disc / 100)))}`,
          paramLabel: 'Persentase Diskon (%):',
          defaultValue: disc
        };
      },
      execute({ sku, discountPct }) {
        const db = getDb();
        const item = db.products.find((p) => p.sku === sku) || db.products[2];
        const disc = Math.min(50, Math.max(0, Number(discountPct) || 25));

        item.discountPct = disc;
        item.price = Math.round(item.price * (1 - disc / 100));

        addAuditLog('Admin (Sema)', 'APPROVE_PROMO', `Diskon ${disc}% untuk ${item.name}`);
        saveDb();

        return {
          ok: true,
          sku: item.sku,
          product: item.name,
          discountPct: disc,
          newPrice: formatRupiah(item.price)
        };
      }
    },

    record_pos_sale: {
      requiresApproval: false,
      execute({ cashierId, customerName, items, discountPct }) {
        const db = getDb();
        const cashier = db.cashiers.find((c) => c.id === cashierId) || db.cashiers[0];

        let customer = db.customers.find(
          (c) => c.name.toLowerCase() === String(customerName).toLowerCase()
        );
        if (!customer) {
          customer = {
            id: 'CUST-' + String(db.customers.length + 1).padStart(2, '0'),
            name: customerName,
            phone: '-',
            tier: 'Reguler',
            points: 0
          };
          db.customers.push(customer);
        }

        let gross = 0;
        let totalItems = 0;
        const itemLabels = [];

        items.forEach(({ sku, qty }) => {
          const prod = db.products.find((p) => p.sku === sku);
          if (prod && prod.stock >= qty) {
            prod.stock -= qty;
            gross += prod.price * qty;
            totalItems += qty;
            itemLabels.push(`${prod.name} (${qty}x)`);
          }
        });

        if (totalItems === 0) {
          return { ok: false, error: 'Stok produk tidak mencukupi untuk diproses.' };
        }

        const disc = Math.min(50, Math.max(0, Number(discountPct) || 0));
        const netTotal = Math.round(gross * (1 - disc / 100));
        customer.points += Math.floor(netTotal / 10000);
        cashier.transactionsCount += 1;
        db.cashBalance += netTotal;

        const orderId = 'ORD-' + Math.floor(8830 + Math.random() * 1160);
        db.orders.unshift({
          orderId,
          customerId: customer.id,
          customer: customer.name,
          cashier: cashier.name,
          sku: items[0].sku,
          item: itemLabels.join(', '),
          total: netTotal,
          status: 'COMPLETED',
          evidence: `Transaksi Kasir POS (${cashier.name})`
        });

        addAuditLog(`Kasir (${cashier.name})`, 'POS_CHECKOUT', `${orderId}: ${customer.name} - ${formatRupiah(netTotal)}`);
        saveDb();

        const safeCust = customer.name.replace(/'/g, "\\'");
        const safeKasir = cashier.name.replace(/'/g, "\\'");

        return {
          ok: true,
          orderId,
          customer: customer.name,
          totalItems,
          netTotal,
          sqlPreview: `INSERT INTO pesanan (order_id, kode_pelanggan, nama_pelanggan, nama_kasir, total_item, total_harga, diskon_persen, status) VALUES ('${orderId}', '${customer.id}', '${safeCust}', '${safeKasir}', ${totalItems}, ${netTotal}, ${disc}, 'COMPLETED');`
        };
      }
    }
  };

  return { registry };
})();
