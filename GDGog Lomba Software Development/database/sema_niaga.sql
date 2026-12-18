CREATE DATABASE IF NOT EXISTS `db_sema_niaga`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `db_sema_niaga`;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `agent_traces`;
DROP TABLE IF EXISTS `audit_logs`;
DROP TABLE IF EXISTS `purchase_orders`;
DROP TABLE IF EXISTS `detail_pesanan`;
DROP TABLE IF EXISTS `pesanan`;
DROP TABLE IF EXISTS `produk`;
DROP TABLE IF EXISTS `pelanggan`;
DROP TABLE IF EXISTS `kasir`;
DROP TABLE IF EXISTS `admins`;
DROP TABLE IF EXISTS `kas_toko`;

SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE `kas_toko` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `nama_akun` VARCHAR(80) NOT NULL DEFAULT 'Kas Utama Toko SEMA',
  `saldo` BIGINT NOT NULL DEFAULT 12500000,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `admins` (
  `kode_admin` VARCHAR(20) PRIMARY KEY,
  `nama` VARCHAR(100) NOT NULL,
  `jabatan` VARCHAR(100) NOT NULL,
  `email` VARCHAR(120) DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `kasir` (
  `kode_kasir` VARCHAR(20) PRIMARY KEY,
  `nama` VARCHAR(100) NOT NULL,
  `shift` VARCHAR(60) NOT NULL,
  `jumlah_transaksi` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `pelanggan` (
  `kode_pelanggan` VARCHAR(20) PRIMARY KEY,
  `nama` VARCHAR(100) NOT NULL,
  `no_hp` VARCHAR(25) DEFAULT '-',
  `tier` ENUM('Reguler', 'Silver', 'Gold') NOT NULL DEFAULT 'Reguler',
  `poin` INT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `produk` (
  `sku` VARCHAR(20) PRIMARY KEY,
  `nama_produk` VARCHAR(120) NOT NULL,
  `kategori` VARCHAR(50) NOT NULL DEFAULT 'Umum',
  `stok` INT NOT NULL DEFAULT 0,
  `stok_minimum` INT NOT NULL DEFAULT 10,
  `harga_jual` BIGINT NOT NULL,
  `harga_modal` BIGINT NOT NULL,
  `rata_penjualan_harian` DECIMAL(6,2) NOT NULL DEFAULT 1.00,
  `nama_supplier` VARCHAR(120) NOT NULL,
  `diskon_persen` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `pesanan` (
  `order_id` VARCHAR(25) PRIMARY KEY,
  `kode_pelanggan` VARCHAR(20) NOT NULL,
  `nama_pelanggan` VARCHAR(100) NOT NULL,
  `nama_kasir` VARCHAR(100) NOT NULL,
  `total_item` INT NOT NULL DEFAULT 1,
  `total_harga` BIGINT NOT NULL,
  `diskon_persen` INT NOT NULL DEFAULT 0,
  `status` ENUM('COMPLETED', 'DELIVERED_DAMAGED_CLAIM', 'REFUNDED', 'PENDING') NOT NULL DEFAULT 'COMPLETED',
  `keterangan_bukti` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pesanan_pelanggan`
    FOREIGN KEY (`kode_pelanggan`) REFERENCES `pelanggan` (`kode_pelanggan`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE `detail_pesanan` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `order_id` VARCHAR(25) NOT NULL,
  `sku` VARCHAR(20) NOT NULL,
  `nama_produk` VARCHAR(120) NOT NULL,
  `qty` INT NOT NULL,
  `harga_satuan` BIGINT NOT NULL,
  `subtotal` BIGINT NOT NULL,
  CONSTRAINT `fk_detail_order`
    FOREIGN KEY (`order_id`) REFERENCES `pesanan` (`order_id`)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT `fk_detail_produk`
    FOREIGN KEY (`sku`) REFERENCES `produk` (`sku`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE `purchase_orders` (
  `po_id` VARCHAR(25) PRIMARY KEY,
  `sku` VARCHAR(20) NOT NULL,
  `nama_produk` VARCHAR(120) NOT NULL,
  `nama_supplier` VARCHAR(120) NOT NULL,
  `qty` INT NOT NULL,
  `total_biaya` BIGINT NOT NULL,
  `status` VARCHAR(40) NOT NULL DEFAULT 'DIBAYAR_DIPROSES',
  `disetujui_oleh` VARCHAR(80) NOT NULL DEFAULT 'Admin (Sema)',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_po_produk`
    FOREIGN KEY (`sku`) REFERENCES `produk` (`sku`)
    ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE `audit_logs` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `aktor` VARCHAR(100) NOT NULL,
  `aksi` VARCHAR(60) NOT NULL,
  `detail` TEXT NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE `agent_traces` (
  `id` INT PRIMARY KEY AUTO_INCREMENT,
  `skenario` VARCHAR(60) NOT NULL,
  `nama_tool` VARCHAR(80) NOT NULL,
  `mode` VARCHAR(30) NOT NULL,
  `pesan` TEXT NOT NULL,
  `payload_json` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO `kas_toko` (`id`, `nama_akun`, `saldo`) VALUES
(1, 'Kas Utama Toko SEMA', 12500000);

INSERT INTO `admins` (`kode_admin`, `nama`, `jabatan`, `email`) VALUES
('ADM-01', 'Sema', 'Owner & Otorisator HITL', 'sema@niagaagent.id');

INSERT INTO `kasir` (`kode_kasir`, `nama`, `shift`, `jumlah_transaksi`) VALUES
('KSR-01', 'Marsa Hernadi Pratiwi', 'Pagi (08:00-15:00)', 14),
('KSR-02', 'Apriliandari', 'Sore (15:00-22:00)', 9);

INSERT INTO `pelanggan` (`kode_pelanggan`, `nama`, `no_hp`, `tier`, `poin`) VALUES
('CUST-01', 'Satria Mika', '0895-3275-03576', 'Gold', 420),
('CUST-02', 'Evan Farrel Rasendriya', '0821-3463-7488', 'Silver', 185);

INSERT INTO `produk` (`sku`, `nama_produk`, `kategori`, `stok`, `stok_minimum`, `harga_jual`, `harga_modal`, `rata_penjualan_harian`, `nama_supplier`, `diskon_persen`) VALUES
('SKU-001', 'Kopi Arabika Gayo 250g', 'Minuman', 6, 15, 95000, 62000, 4.50, 'Koperasi Tani Gayo Mandiri', 0),
('SKU-002', 'Matcha Latte Premix 500g', 'Minuman', 11, 20, 78000, 48000, 3.20, 'CV Teh Nusantara', 0),
('SKU-003', 'Tumbler Bambu Eko 450ml', 'Merchandise', 68, 15, 145000, 80000, 0.40, 'Perajin Bambu Purworejo', 0),
('SKU-004', 'Gula Aren Cair Organik 500ml', 'Bahan Baku', 28, 12, 42000, 26000, 2.80, 'UMKM Gula Semut Banyumas', 0);

INSERT INTO `pesanan` (`order_id`, `kode_pelanggan`, `nama_pelanggan`, `nama_kasir`, `total_item`, `total_harga`, `diskon_persen`, `status`, `keterangan_bukti`) VALUES
('ORD-8821', 'CUST-01', 'Satria Mika', 'Online Store', 2, 190000, 0, 'DELIVERED_DAMAGED_CLAIM', 'Foto kemasan vakum sobek saat tiba (terverifikasi resi kurir)'),
('ORD-8824', 'CUST-02', 'Evan Farrel Rasendriya', 'Marsa Hernadi Pratiwi', 1, 145000, 0, 'COMPLETED', 'Transaksi Kasir POS lunas');

INSERT INTO `detail_pesanan` (`order_id`, `sku`, `nama_produk`, `qty`, `harga_satuan`, `subtotal`) VALUES
('ORD-8821', 'SKU-001', 'Kopi Arabika Gayo 250g', 2, 95000, 190000),
('ORD-8824', 'SKU-003', 'Tumbler Bambu Eko 450ml', 1, 145000, 145000);

INSERT INTO `audit_logs` (`aktor`, `aksi`, `detail`) VALUES
('Sistem', 'INIT_DATABASE', 'Database db_sema_niaga berhasil diinisialisasi dengan data demo UMKM.');

CREATE OR REPLACE VIEW `v_ringkasan_stok` AS
SELECT
  `sku`,
  `nama_produk`,
  `stok`,
  `stok_minimum`,
  `rata_penjualan_harian`,
  ROUND(`stok` / NULLIF(`rata_penjualan_harian`, 0), 1) AS `estimasi_hari_habis`,
  CASE
    WHEN `stok` < `stok_minimum` THEN 'STOK_KRITIS'
    WHEN `rata_penjualan_harian` < 1 THEN 'STOK_LAMBAT'
    ELSE 'AMAN'
  END AS `status_stok`
FROM `produk`;
