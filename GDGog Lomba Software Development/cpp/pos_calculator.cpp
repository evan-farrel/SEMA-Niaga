#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string>

struct PosCalculation {
    long long subtotal;
    int discountPct;
    long long discountAmount;
    long long afterDiscount;
    long long ppn11;
    long long grandTotal;
    int loyaltyPoints;
    bool requiresHitl;
};

int getTierMultiplier(const std::string& tier) {
    if (tier == "Gold" || tier == "gold") return 3;
    if (tier == "Silver" || tier == "silver") return 2;
    return 1;
}

PosCalculation calculateTransaction(long long subtotal, int requestedDiscountPct, const std::string& tier) {
    const long long safeSubtotal = std::max(0LL, subtotal);
    const int safeDiscount = std::max(0, std::min(50, requestedDiscountPct));

    const long long discountAmount = static_cast<long long>(std::llround(safeSubtotal * (safeDiscount / 100.0)));
    const long long afterDiscount = safeSubtotal - discountAmount;
    const long long ppn11 = static_cast<long long>(std::llround(afterDiscount * 0.11));
    const long long grandTotal = afterDiscount + ppn11;

    const int basePoints = static_cast<int>(afterDiscount / 10000);
    const int loyaltyPoints = basePoints * getTierMultiplier(tier);

    return PosCalculation{
        safeSubtotal,
        safeDiscount,
        discountAmount,
        afterDiscount,
        ppn11,
        grandTotal,
        loyaltyPoints,
        safeDiscount > 15
    };
}

int main(int argc, char* argv[]) {
    long long subtotal = 190000;
    int discountPct = 10;
    std::string tier = "Gold";
    bool jsonMode = false;

    if (argc >= 2 && std::string(argv[1]) != "--json") {
        subtotal = std::stoll(argv[1]);
    }
    if (argc >= 3 && std::string(argv[2]) != "--json") {
        discountPct = std::stoi(argv[2]);
    }
    if (argc >= 4 && std::string(argv[3]) != "--json") {
        tier = argv[3];
    }
    for (int i = 1; i < argc; ++i) {
        if (std::string(argv[i]) == "--json") {
            jsonMode = true;
        }
    }

    const PosCalculation res = calculateTransaction(subtotal, discountPct, tier);

    if (jsonMode) {
        std::cout << "{"
                  << "\"engine\":\"cpp17\","
                  << "\"subtotal\":" << res.subtotal << ","
                  << "\"discountPct\":" << res.discountPct << ","
                  << "\"discountAmount\":" << res.discountAmount << ","
                  << "\"afterDiscount\":" << res.afterDiscount << ","
                  << "\"ppn11\":" << res.ppn11 << ","
                  << "\"grandTotal\":" << res.grandTotal << ","
                  << "\"tier\":\"" << tier << "\","
                  << "\"loyaltyPoints\":" << res.loyaltyPoints << ","
                  << "\"requiresHitl\":" << (res.requiresHitl ? "true" : "false")
                  << "}\n";
        return 0;
    }

    std::cout << "=== KALKULATOR POS & LOYALITAS SEMA NIAGA (C++17) ===\n";
    std::cout << "Subtotal       : Rp " << res.subtotal << "\n";
    std::cout << "Diskon (" << res.discountPct << "%)   : -Rp " << res.discountAmount << "\n";
    std::cout << "DPP            : Rp " << res.afterDiscount << "\n";
    std::cout << "PPN 11%        : Rp " << res.ppn11 << "\n";
    std::cout << "Grand Total    : Rp " << res.grandTotal << "\n";
    std::cout << "Poin (" << tier << ")  : +" << res.loyaltyPoints << " poin\n";
    std::cout << "Butuh HITL     : " << (res.requiresHitl ? "YA (>15%)" : "TIDAK") << "\n";
    return 0;
}
