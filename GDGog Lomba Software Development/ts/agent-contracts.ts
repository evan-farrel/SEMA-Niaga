export type UserRole = 'admin' | 'kasir' | 'pelanggan';
export type AgentStatus = 'IDLE' | 'RUNNING' | 'AWAITING_HUMAN' | 'COMPLETED' | 'REJECTED';
export type StockCategory = 'STOK_KRITIS' | 'STOK_LAMBAT' | 'AMAN';
export type OrderStatus = 'COMPLETED' | 'DELIVERED_DAMAGED_CLAIM' | 'REFUNDED' | 'PENDING';

export interface Product {
  sku: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  price: number;
  cost: number;
  dailySales: number;
  supplierName: string;
  discountPct: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  tier: 'Reguler' | 'Silver' | 'Gold';
  points: number;
}

export interface Order {
  orderId: string;
  customerId: string;
  customer: string;
  cashier: string;
  sku: string;
  item: string;
  total: number;
  status: OrderStatus;
  evidence: string;
}

export interface PurchaseOrder {
  poId: string;
  sku: string;
  productName: string;
  supplier: string;
  qty: number;
  totalCost: number;
  status: 'DIBAYAR_DIPROSES' | 'SELESAI' | 'DIBATALKAN';
}

export interface HitlApprovalMeta {
  title: string;
  reason: string;
  impact: string;
  paramLabel: string;
  defaultValue: number;
}

export interface StockInsightItem {
  sku: string;
  nama: string;
  stok: number;
  estimasiHariHabis: number;
  kategori: StockCategory;
  rekomendasi: string;
  saranQty: number;
  saranDiskonPct: number;
}

export interface PosLineItem {
  sku: string;
  qty: number;
}

export interface PosCheckoutSummary {
  grossTotal: number;
  discountPct: number;
  netTotal: number;
  earnedPoints: number;
  requiresAdminHitl: boolean;
}

export function calculatePosSummary(
  items: PosLineItem[],
  catalog: ReadonlyArray<Product>,
  requestedDiscountPct: number
): PosCheckoutSummary {
  const catalogMap = new Map<string, Product>(catalog.map((p) => [p.sku, p]));
  let grossTotal = 0;

  for (const item of items) {
    const product = catalogMap.get(item.sku);
    if (!product || item.qty <= 0) continue;
    grossTotal += product.price * item.qty;
  }

  const discountPct = Math.max(0, Math.min(50, Math.round(requestedDiscountPct)));
  const netTotal = Math.round(grossTotal * (1 - discountPct / 100));
  const earnedPoints = Math.floor(netTotal / 10000);

  return {
    grossTotal,
    discountPct,
    netTotal,
    earnedPoints,
    requiresAdminHitl: discountPct > 15,
  };
}
