CREATE DATABASE IF NOT EXISTS SEMA_niaga_agent_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE SEMA_niaga_agent_db;

CREATE TABLE IF NOT EXISTS store_wallet (
  id INT PRIMARY KEY DEFAULT 1,
  cash_balance DECIMAL(14, 2) NOT NULL DEFAULT 12500000.00
);

CREATE TABLE IF NOT EXISTS admins (
  id VARCHAR(20) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  role VARCHAR(100) NOT NULL,
  pin VARCHAR(20) NOT NULL
);

CREATE TABLE IF NOT EXISTS cashiers (
  id VARCHAR(20) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  shift VARCHAR(60) NOT NULL,
  transactions_count INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(30) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) DEFAULT '-',
  tier ENUM('Reguler', 'Silver', 'Gold') DEFAULT 'Reguler',
  points INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  sku VARCHAR(30) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  stock INT NOT NULL DEFAULT 0,
  min_stock INT NOT NULL DEFAULT 10,
  price DECIMAL(12, 2) NOT NULL,
  cost DECIMAL(12, 2) NOT NULL,
  daily_sales DECIMAL(6, 2) NOT NULL DEFAULT 0,
  supplier_name VARCHAR(120) NOT NULL,
  discount_pct INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  order_id VARCHAR(30) PRIMARY KEY,
  customer_id VARCHAR(30) NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  cashier_name VARCHAR(100) NOT NULL,
  total_items INT NOT NULL,
  total_amount DECIMAL(12, 2) NOT NULL,
  discount_pct INT NOT NULL DEFAULT 0,
  status VARCHAR(50) NOT NULL,
  evidence TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id VARCHAR(30) NOT NULL,
  sku VARCHAR(30) NOT NULL,
  qty INT NOT NULL,
  unit_price DECIMAL(12, 2) NOT NULL,
  subtotal DECIMAL(12, 2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (sku) REFERENCES products(sku)
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  po_id VARCHAR(30) PRIMARY KEY,
  sku VARCHAR(30) NOT NULL,
  product_name VARCHAR(150) NOT NULL,
  supplier_name VARCHAR(120) NOT NULL,
  qty INT NOT NULL,
  total_cost DECIMAL(12, 2) NOT NULL,
  status VARCHAR(50) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  actor VARCHAR(100) NOT NULL,
  action VARCHAR(80) NOT NULL,
  detail TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT IGNORE INTO store_wallet (id, cash_balance) VALUES (1, 12500000.00);

INSERT IGNORE INTO admins (id, name, role, pin) VALUES
('ADM-01', 'SEMA', 'Owner & Otorisator HITL', '1234');

INSERT IGNORE INTO cashiers (id, name, shift, transactions_count) VALUES
('KSR-01', 'Apriliandari', 'Pagi (08:00-15:00)', 14),
('KSR-02', 'Marsa Hernadi Pratiwi', 'Sore (15:00-22:00)', 9);

INSERT IGNORE INTO customers (id, name, phone, tier, points) VALUES
('CUST-01', 'Evan Farrel Rasendriya', '0821-3463-7488', 'Gold', 420),
('CUST-02', 'Satria Mika ', '0895-3275-03576', 'Silver', 185);

INSERT IGNORE INTO products (sku, name, stock, min_stock, price, cost, daily_sales, supplier_name, discount_pct) VALUES
('SKU-001', 'Kopi Arabika Gayo 250g', 6, 15, 95000, 62000, 4.5, 'Koperasi Tani Gayo Mandiri', 0),
('SKU-002', 'Matcha Latte Premix 500g', 11, 20, 78000, 48000, 3.2, 'CV Teh Nusantara', 0),
('SKU-003', 'Tumbler Bambu Eko 450ml', 68, 15, 145000, 80000, 0.4, 'Perajin Bambu Purworejo', 0);

INSERT IGNORE INTO orders (order_id, customer_id, customer_name, cashier_name, total_items, total_amount, discount_pct, status, evidence) VALUES
('ORD-8821', 'CUST-01', 'Evan Farrel Rasendriya', 'Online Store', 2, 190000, 0, 'DELIVERED_DAMAGED_CLAIM', 'Foto kemasan vakum sobek saat tiba (terverifikasi resi kurir)'),
('ORD-8824', 'CUST-02', 'Satria Mika ', 'Dina Larasati', 1, 145000, 0, 'COMPLETED', 'Transaksi Kasir POS lunas');
