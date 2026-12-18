window.NiagaAgentOrchestrator = class NiagaAgentOrchestrator {
  constructor({ onStateChange, onTrace, onApprovalNeeded }) {
    this.onStateChange = onStateChange;
    this.onTrace = onTrace;
    this.onApprovalNeeded = onApprovalNeeded;
    this.pendingAction = null;
  }

  reset() {
    this.pendingAction = null;
    this.onStateChange('IDLE');
  }

  async start(trigger) {
    const { registry } = window.NiagaTools;
    this.onStateChange('RUNNING');

    if (typeof trigger === 'object' && trigger.type === 'pos_high_discount') {
      const meta = {
        title: `Otorisasi Diskon Kasir ${trigger.discountPct}%`,
        reason: `Kasir mengajukan diskon manual ${trigger.discountPct}% (>15%) untuk transaksi ${trigger.customerName}.`,
        impact: `Diskon ${trigger.discountPct}% pada keranjang POS`,
        paramLabel: 'Persentase Diskon (%):',
        defaultValue: trigger.discountPct
      };

      this.pendingAction = {
        toolName: 'pos_high_discount_approval',
        args: trigger,
        executeCustom: async (finalVal) => {
          const disc = Math.min(50, Math.max(0, Number(finalVal) || trigger.discountPct));
          const serverRes = await window.NiagaDB.postPosCheckout({
            cashierId: trigger.cashierId,
            customerName: trigger.customerName,
            items: trigger.items,
            discountPct: disc
          });
          const localRes = registry.record_pos_sale.execute({
            cashierId: trigger.cashierId,
            customerName: trigger.customerName,
            items: trigger.items,
            discountPct: disc
          });
          if (serverRes && serverRes.ok) {
            await window.NiagaDB.syncFromServer();
          }
          if (typeof trigger.onDone === 'function') {
            trigger.onDone(localRes);
          }
          return localRes;
        }
      };

      this.onTrace({
        tool: 'validate_pos_discount',
        mode: 'HITL_PAUSED',
        message: `Diskon ${trigger.discountPct}% melebihi batas otonom kasir (15%). Meminta persetujuan Admin.`,
        payload: {
          customerName: trigger.customerName,
          discountPct: trigger.discountPct,
          itemsCount: trigger.items.length
        }
      });

      this.onStateChange('AWAITING_HUMAN');
      this.onApprovalNeeded(meta, trigger, 'approve_pos_discount');
      return;
    }

    const cmd = String(trigger || '').toLowerCase();

    if (cmd === 'analisis' || cmd.includes('prediksi') || cmd.includes('forecast') || cmd.includes('gudang')) {
      const analysis = registry.analyze_stock_forecast.execute();
      this.onTrace({
        tool: 'analyze_stock_forecast',
        mode: 'AUTONOMOUS',
        message: 'Menghitung estimasi ketahanan stok (Days of Supply) untuk seluruh produk UMKM.',
        payload: analysis
      });
      this.onStateChange('COMPLETED');
      return;
    }

    if (cmd === 'refund' || cmd.includes('retur') || cmd.includes('refund') || cmd.includes('komplain')) {
      const checkRes = registry.verify_order_claim.execute({ orderId: 'ORD-8821' });
      this.onTrace({
        tool: 'verify_order_claim',
        mode: 'AUTONOMOUS',
        message: 'Memverifikasi bukti foto kerusakan dan status resi kurir untuk ORD-8821.',
        payload: checkRes
      });

      if (!checkRes.eligibleForRefund) {
        this.onStateChange('COMPLETED');
        return;
      }

      const args = { orderId: 'ORD-8821', amount: checkRes.total };
      const meta = registry.process_customer_refund.getApprovalMeta(args);
      this.pendingAction = { toolName: 'process_customer_refund', args };

      this.onTrace({
        tool: 'process_customer_refund',
        mode: 'HITL_PAUSED',
        message: 'Klaim valid. Menunggu otorisasi Admin untuk transfer pengembalian dana.',
        payload: args
      });
      this.onStateChange('AWAITING_HUMAN');
      this.onApprovalNeeded(meta, args, 'process_customer_refund');
      return;
    }

    if (cmd === 'promo' || cmd.includes('tumbler') || cmd.includes('diskon') || cmd.includes('lambat')) {
      const checkRes = registry.check_inventory.execute({ sku: 'SKU-003' });
      this.onTrace({
        tool: 'check_inventory',
        mode: 'AUTONOMOUS',
        message: `Menganalisis kecepatan penjualan ${checkRes.name}: terdeteksi stok menumpuk (${checkRes.stock} unit).`,
        payload: checkRes
      });

      const args = { sku: 'SKU-003', discountPct: 25 };
      const meta = registry.apply_product_discount.getApprovalMeta(args);
      this.pendingAction = { toolName: 'apply_product_discount', args };

      this.onTrace({
        tool: 'apply_product_discount',
        mode: 'HITL_PAUSED',
        message: 'Agen merekomendasikan diskon promo 25%. Menunggu persetujuan Admin.',
        payload: args
      });
      this.onStateChange('AWAITING_HUMAN');
      this.onApprovalNeeded(meta, args, 'apply_product_discount');
      return;
    }

    const targetSku = cmd.includes('matcha')
      ? 'SKU-002'
      : cmd.includes('gula')
        ? 'SKU-004'
        : 'SKU-001';

    const checkRes = registry.check_inventory.execute({ sku: targetSku });
    this.onTrace({
      tool: 'check_inventory',
      mode: 'AUTONOMOUS',
      message: `Mengecek stok ${checkRes.name}: sisa ${checkRes.stock} unit (minimum ${checkRes.minStock} unit).`,
      payload: checkRes
    });

    if (checkRes.stock < checkRes.minStock) {
      const args = { sku: targetSku, qty: 20 };
      const meta = registry.create_purchase_order.getApprovalMeta(args);
      this.pendingAction = { toolName: 'create_purchase_order', args };

      this.onTrace({
        tool: 'create_purchase_order',
        mode: 'HITL_PAUSED',
        message: `Stok kritis! Agen menyusun draf PO 20 unit ke ${checkRes.supplier} dan menunggu otorisasi pembayaran Admin.`,
        payload: args
      });
      this.onStateChange('AWAITING_HUMAN');
      this.onApprovalNeeded(meta, args, 'create_purchase_order');
    } else {
      this.onStateChange('COMPLETED');
    }
  }

  async resolveHumanDecision({ approved, modifiedParamValue }) {
    if (!this.pendingAction) return;

    const { registry } = window.NiagaTools;
    const { addAuditLog, postAgentExecute, syncFromServer } = window.NiagaDB;
    const { toolName, args, executeCustom } = this.pendingAction;
    this.pendingAction = null;

    if (!approved) {
      addAuditLog('Admin (Sema)', 'REJECT_AGENT_ACTION', `Menolak eksekusi ${toolName}()`);
      await postAgentExecute({ toolName, approved: false, args });

      this.onTrace({
        tool: toolName,
        mode: 'HUMAN_REJECTED',
        message: 'Aksi dibatalkan oleh Admin. Tidak ada perubahan saldo atau data.',
        payload: { status: 'REJECTED_BY_ADMIN' }
      });
      this.onStateChange('REJECTED');
      return;
    }

    let result;
    if (executeCustom) {
      result = await executeCustom(modifiedParamValue);
    } else {
      const updatedArgs = { ...args };
      if ('qty' in updatedArgs) updatedArgs.qty = Number(modifiedParamValue);
      if ('amount' in updatedArgs) updatedArgs.amount = Number(modifiedParamValue);
      if ('discountPct' in updatedArgs) updatedArgs.discountPct = Number(modifiedParamValue);

      result = registry[toolName].execute(updatedArgs);

      const serverRes = await postAgentExecute({
        toolName,
        approved: true,
        args: updatedArgs
      });
      if (serverRes && serverRes.ok) {
        await syncFromServer();
      }
    }

    this.onTrace({
      tool: toolName,
      mode: 'HUMAN_APPROVED',
      message: 'Disetujui oleh Admin (Sema). Aksi berhasil dieksekusi ke database.',
      payload: result
    });
    this.onStateChange('COMPLETED');
  }
};
