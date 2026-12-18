package main

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"time"
)

type Product struct {
	SKU          string  `json:"sku"`
	Name         string  `json:"name"`
	Category     string  `json:"category"`
	Stock        int     `json:"stock"`
	MinStock     int     `json:"minStock"`
	Price        int64   `json:"price"`
	Cost         int64   `json:"cost"`
	DailySales   float64 `json:"dailySales"`
	SupplierName string  `json:"supplierName"`
	DiscountPct  int     `json:"discountPct"`
}

type SeedData struct {
	CashBalance int64     `json:"cashBalance"`
	Products    []Product `json:"products"`
}

type ProductValuation struct {
	SKU              string  `json:"sku"`
	Nama             string  `json:"nama"`
	Stok             int     `json:"stok"`
	NilaiModal       int64   `json:"nilaiModal"`
	PotensiOmzet     int64   `json:"potensiOmzet"`
	PotensiLaba      int64   `json:"potensiLaba"`
	MarginPersen     float64 `json:"marginPersen"`
	StatusLikuiditas string  `json:"statusLikuiditas"`
}

type FinancialAuditReport struct {
	WaktuAudit          string             `json:"waktuAudit"`
	SaldoKas            int64              `json:"saldoKas"`
	TotalNilaiAsetModal int64              `json:"totalNilaiAsetModal"`
	TotalPotensiOmzet   int64              `json:"totalPotensiOmzet"`
	TotalPotensiLaba    int64              `json:"totalPotensiLaba"`
	RataMarginPersen    float64            `json:"rataMarginPersen"`
	RasioKesehatan      string             `json:"rasioKesehatan"`
	DetailProduk        []ProductValuation `json:"detailProduk"`
}

func resolveSeedPath() (string, error) {
	candidates := []string{
		filepath.Join("data", "seed_data.json"),
		filepath.Join("..", "data", "seed_data.json"),
	}
	for _, p := range candidates {
		if _, err := os.Stat(p); err == nil {
			return p, nil
		}
	}
	return "", fmt.Errorf("file data/seed_data.json tidak ditemukan")
}

func buildAuditReport(seed SeedData) FinancialAuditReport {
	var totalModal int64
	var totalOmzet int64
	var totalLaba int64
	details := make([]ProductValuation, 0, len(seed.Products))

	for _, p := range seed.Products {
		nilaiModal := int64(p.Stock) * p.Cost
		potensiOmzet := int64(p.Stock) * p.Price
		potensiLaba := potensiOmzet - nilaiModal

		margin := 0.0
		if p.Price > 0 {
			margin = math.Round((float64(p.Price-p.Cost)/float64(p.Price))*1000) / 10
		}

		status := "LIKUID"
		if p.Stock < p.MinStock {
			status = "PERLU_RESTOCK"
		} else if p.DailySales < 1.0 {
			status = "MODAL_TERTAHAN"
		}

		totalModal += nilaiModal
		totalOmzet += potensiOmzet
		totalLaba += potensiLaba

		details = append(details, ProductValuation{
			SKU:              p.SKU,
			Nama:             p.Name,
			Stok:             p.Stock,
			NilaiModal:       nilaiModal,
			PotensiOmzet:     potensiOmzet,
			PotensiLaba:      potensiLaba,
			MarginPersen:     margin,
			StatusLikuiditas: status,
		})
	}

	avgMargin := 0.0
	if totalOmzet > 0 {
		avgMargin = math.Round((float64(totalLaba)/float64(totalOmzet))*1000) / 10
	}

	kesehatan := "SEHAT"
	if seed.CashBalance < 5000000 {
		kesehatan = "WASPADA_LIKUIDITAS"
	}

	return FinancialAuditReport{
		WaktuAudit:          time.Now().Format("2006-01-02 15:04:05"),
		SaldoKas:            seed.CashBalance,
		TotalNilaiAsetModal: totalModal,
		TotalPotensiOmzet:   totalOmzet,
		TotalPotensiLaba:    totalLaba,
		RataMarginPersen:    avgMargin,
		RasioKesehatan:      kesehatan,
		DetailProduk:        details,
	}
}

func main() {
	jsonMode := false
	for _, arg := range os.Args[1:] {
		if arg == "--json" {
			jsonMode = true
			break
		}
	}

	seedPath, err := resolveSeedPath()
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error: %v\n", err)
		os.Exit(1)
	}

	raw, err := os.ReadFile(seedPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Gagal membaca seed_data.json: %v\n", err)
		os.Exit(1)
	}

	var seed SeedData
	if err := json.Unmarshal(raw, &seed); err != nil {
		fmt.Fprintf(os.Stderr, "Format JSON tidak valid: %v\n", err)
		os.Exit(1)
	}

	report := buildAuditReport(seed)

	if jsonMode {
		out, err := json.Marshal(report)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Gagal serialisasi JSON: %v\n", err)
			os.Exit(1)
		}
		fmt.Println(string(out))
		return
	}

	fmt.Println("=== LAPORAN AUDIT KEUANGAN SEMA NIAGA (GO) ===")
	fmt.Printf("Waktu          : %s\n", report.WaktuAudit)
	fmt.Printf("Saldo Kas      : Rp %d\n", report.SaldoKas)
	fmt.Printf("Nilai Aset     : Rp %d\n", report.TotalNilaiAsetModal)
	fmt.Printf("Potensi Omzet  : Rp %d\n", report.TotalPotensiOmzet)
	fmt.Printf("Potensi Laba   : Rp %d (Margin %.1f%%)\n", report.TotalPotensiLaba, report.RataMarginPersen)
	fmt.Printf("Status Kas     : %s\n\n", report.RasioKesehatan)
	for _, item := range report.DetailProduk {
		fmt.Printf("[%s] %s - %s\n", item.StatusLikuiditas, item.SKU, item.Nama)
		fmt.Printf("   Stok: %d | Modal: Rp %d | Margin: %.1f%%\n\n", item.Stok, item.NilaiModal, item.MarginPersen)
	}
}
