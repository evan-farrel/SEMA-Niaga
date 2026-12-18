import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class AnalisisStok {

    public static void main(String[] args) {
        boolean jsonMode = false;
        for (String arg : args) {
            if ("--json".equals(arg)) {
                jsonMode = true;
                break;
            }
        }

        try {
            Map<String, Object> laporan = jalankanAnalisis();
            if (jsonMode) {
                System.out.println(toJson(laporan));
            } else {
                cetakLaporanTeks(laporan);
            }
        } catch (Exception e) {
            System.err.println("Gagal menjalankan analisis stok: " + e.getMessage());
            System.exit(1);
        }
    }

    public static double hitungEstimasiHariHabis(int stok, double penjualanHarian) {
        if (penjualanHarian <= 0.0) {
            return 999.0;
        }
        return Math.round((stok / penjualanHarian) * 10.0) / 10.0;
    }

    public static Map<String, Object> hitungRekomendasiPo(Map<String, Object> produk) {
        int stok = asInt(produk.get("stock"), 0);
        int minStok = asInt(produk.get("minStock"), 10);
        double dailySales = asDouble(produk.get("dailySales"), 1.0);
        long hargaModal = asLong(produk.get("cost"), 0L);
        double hariHabis = hitungEstimasiHariHabis(stok, dailySales);

        String sku = asString(produk.get("sku"), "");
        String nama = asString(produk.get("name"), "");

        Map<String, Object> item = new LinkedHashMap<>();
        item.put("sku", sku);
        item.put("nama", nama);
        item.put("stok", stok);
        item.put("estimasiHariHabis", hariHabis);

        if (stok < minStok || hariHabis <= 3.0) {
            // Target stok aman untuk 10 hari penjualan ke depan
            int targetStok = Math.max(minStok * 2, (int) Math.ceil(dailySales * 10.0));
            int saranQty = Math.max(5, targetStok - stok);
            long estimasiBiaya = saranQty * hargaModal;

            item.put("kategori", "STOK_KRITIS");
            item.put("rekomendasi", "Ajukan PO " + saranQty + " unit (Estimasi Rp " + formatRibuan(estimasiBiaya) + ")");
            item.put("saranQty", saranQty);
            item.put("saranDiskonPct", 0);
            return item;
        }

        if (dailySales < 1.0 && hariHabis > 30.0) {
            item.put("kategori", "STOK_LAMBAT");
            item.put("rekomendasi", "Berikan promo diskon 25% untuk percepat perputaran modal");
            item.put("saranQty", 0);
            item.put("saranDiskonPct", 25);
            return item;
        }

        item.put("kategori", "AMAN");
        item.put("rekomendasi", "Stok aman, pertahankan monitoring harian");
        item.put("saranQty", 0);
        item.put("saranDiskonPct", 0);
        return item;
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> jalankanAnalisis() throws IOException {
        Path seedPath = resolveSeedPath();
        String content = new String(Files.readAllBytes(seedPath), StandardCharsets.UTF_8);

        Object parsed = new SimpleJsonParser(content).parse();
        if (!(parsed instanceof Map)) {
            throw new IllegalStateException("Format seed_data.json tidak valid.");
        }

        Map<String, Object> root = (Map<String, Object>) parsed;
        Object productsObj = root.get("products");
        List<Object> produkList = (productsObj instanceof List) ? (List<Object>) productsObj : new ArrayList<>();

        List<Map<String, Object>> hasil = new ArrayList<>();
        int totalKritis = 0;
        int totalLambat = 0;

        for (Object obj : produkList) {
            if (obj instanceof Map) {
                Map<String, Object> rekomendasi = hitungRekomendasiPo((Map<String, Object>) obj);
                hasil.add(rekomendasi);

                String kategori = asString(rekomendasi.get("kategori"), "");
                if ("STOK_KRITIS".equals(kategori)) {
                    totalKritis++;
                } else if ("STOK_LAMBAT".equals(kategori)) {
                    totalLambat++;
                }
            }
        }

        Map<String, Object> ringkasan = new LinkedHashMap<>();
        ringkasan.put("totalProduk", hasil.size());
        ringkasan.put("stokKritis", totalKritis);
        ringkasan.put("stokLambat", totalLambat);

        String waktuAnalisis = LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss"));

        Map<String, Object> laporan = new LinkedHashMap<>();
        laporan.put("waktuAnalisis", waktuAnalisis);
        laporan.put("ringkasan", ringkasan);
        laporan.put("detail", hasil);
        return laporan;
    }

    private static Path resolveSeedPath() throws IOException {
        Path[] candidates = new Path[] {
            Paths.get("data", "seed_data.json"),
            Paths.get("..", "data", "seed_data.json")
        };
        for (Path candidate : candidates) {
            if (Files.exists(candidate)) {
                return candidate.toAbsolutePath().normalize();
            }
        }
        throw new IOException("File data/seed_data.json tidak ditemukan.");
    }

    @SuppressWarnings("unchecked")
    private static void cetakLaporanTeks(Map<String, Object> laporan) {
        Map<String, Object> ringkasan = (Map<String, Object>) laporan.get("ringkasan");
        List<Map<String, Object>> detail = (List<Map<String, Object>>) laporan.get("detail");

        System.out.println("=== LAPORAN ANALISIS STOK SEMA NIAGA (JAVA) ===");
        System.out.println("Waktu: " + laporan.get("waktuAnalisis"));
        System.out.println(
            "Total Produk: " + ringkasan.get("totalProduk")
            + " | Kritis: " + ringkasan.get("stokKritis")
            + " | Lambat: " + ringkasan.get("stokLambat")
            + "\n"
        );

        for (Map<String, Object> item : detail) {
            System.out.println("[" + item.get("kategori") + "] " + item.get("sku") + " - " + item.get("nama"));
            System.out.println("   Stok: " + item.get("stok") + " unit | Estimasi habis: " + item.get("estimasiHariHabis") + " hari");
            System.out.println("   Saran: " + item.get("rekomendasi") + "\n");
        }
    }

    private static String formatRibuan(long angka) {
        DecimalFormatSymbols symbols = new DecimalFormatSymbols(Locale.US);
        symbols.setGroupingSeparator('.');
        DecimalFormat formatter = new DecimalFormat("#,###", symbols);
        return formatter.format(angka);
    }

    private static String asString(Object val, String fallback) {
        return val == null ? fallback : String.valueOf(val);
    }

    private static int asInt(Object val, int fallback) {
        if (val instanceof Number) {
            return ((Number) val).intValue();
        }
        if (val instanceof String) {
            try {
                return Integer.parseInt((String) val);
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    private static long asLong(Object val, long fallback) {
        if (val instanceof Number) {
            return ((Number) val).longValue();
        }
        if (val instanceof String) {
            try {
                return Long.parseLong((String) val);
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    private static double asDouble(Object val, double fallback) {
        if (val instanceof Number) {
            return ((Number) val).doubleValue();
        }
        if (val instanceof String) {
            try {
                return Double.parseDouble((String) val);
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    private static String toJson(Object value) {
        if (value == null) {
            return "null";
        }
        if (value instanceof Boolean || value instanceof Integer || value instanceof Long) {
            return String.valueOf(value);
        }
        if (value instanceof Double || value instanceof Float) {
            double d = ((Number) value).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) {
                return "null";
            }
            return String.valueOf(value);
        }
        if (value instanceof String) {
            return quoteJson((String) value);
        }
        if (value instanceof Map) {
            StringBuilder sb = new StringBuilder("{");
            boolean first = true;
            for (Map.Entry<?, ?> entry : ((Map<?, ?>) value).entrySet()) {
                if (!first) sb.append(",");
                first = false;
                sb.append(quoteJson(String.valueOf(entry.getKey()))).append(":").append(toJson(entry.getValue()));
            }
            sb.append("}");
            return sb.toString();
        }
        if (value instanceof List) {
            StringBuilder sb = new StringBuilder("[");
            boolean first = true;
            for (Object elem : (List<?>) value) {
                if (!first) sb.append(",");
                first = false;
                sb.append(toJson(elem));
            }
            sb.append("]");
            return sb.toString();
        }
        return quoteJson(String.valueOf(value));
    }

    private static String quoteJson(String s) {
        StringBuilder sb = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append("\"");
        return sb.toString();
    }

    private static final class SimpleJsonParser {
        private final String src;
        private int pos;

        SimpleJsonParser(String src) {
            this.src = src;
            this.pos = 0;
        }

        Object parse() {
            skipWhitespace();
            Object val = parseValue();
            skipWhitespace();
            return val;
        }

        private Object parseValue() {
            skipWhitespace();
            if (pos >= src.length()) {
                throw new IllegalArgumentException("JSON berakhir tak terduga.");
            }
            char c = src.charAt(pos);
            if (c == '{') return parseObject();
            if (c == '[') return parseArray();
            if (c == '"') return parseString();
            if (c == 't' || c == 'f') return parseBoolean();
            if (c == 'n') return parseNull();
            if (c == '-' || (c >= '0' && c <= '9')) return parseNumber();
            throw new IllegalArgumentException("Karakter JSON tidak valid pada posisi " + pos + ": " + c);
        }

        private Map<String, Object> parseObject() {
            Map<String, Object> map = new LinkedHashMap<>();
            pos++; // '{'
            skipWhitespace();
            if (peek('}')) {
                pos++;
                return map;
            }
            while (true) {
                skipWhitespace();
                String key = parseString();
                skipWhitespace();
                expect(':');
                Object val = parseValue();
                map.put(key, val);
                skipWhitespace();
                if (peek(',')) {
                    pos++;
                } else if (peek('}')) {
                    pos++;
                    break;
                } else {
                    throw new IllegalArgumentException("Mengharapkan ',' atau '}' pada posisi " + pos);
                }
            }
            return map;
        }

        private List<Object> parseArray() {
            List<Object> list = new ArrayList<>();
            pos++; // '['
            skipWhitespace();
            if (peek(']')) {
                pos++;
                return list;
            }
            while (true) {
                list.add(parseValue());
                skipWhitespace();
                if (peek(',')) {
                    pos++;
                } else if (peek(']')) {
                    pos++;
                    break;
                } else {
                    throw new IllegalArgumentException("Mengharapkan ',' atau ']' pada posisi " + pos);
                }
            }
            return list;
        }

        private String parseString() {
            expect('"');
            StringBuilder sb = new StringBuilder();
            while (pos < src.length()) {
                char c = src.charAt(pos++);
                if (c == '"') {
                    return sb.toString();
                }
                if (c == '\\') {
                    if (pos >= src.length()) {
                        throw new IllegalArgumentException("Escape string JSON tidak lengkap.");
                    }
                    char esc = src.charAt(pos++);
                    switch (esc) {
                        case '"': sb.append('"'); break;
                        case '\\': sb.append('\\'); break;
                        case '/': sb.append('/'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'n': sb.append('\n'); break;
                        case 'r': sb.append('\r'); break;
                        case 't': sb.append('\t'); break;
                        case 'u':
                            String hex = src.substring(pos, pos + 4);
                            sb.append((char) Integer.parseInt(hex, 16));
                            pos += 4;
                            break;
                        default:
                            throw new IllegalArgumentException("Escape tidak dikenal: \\" + esc);
                    }
                } else {
                    sb.append(c);
                }
            }
            throw new IllegalArgumentException("String JSON tidak ditutup.");
        }

        private Boolean parseBoolean() {
            if (src.startsWith("true", pos)) {
                pos += 4;
                return Boolean.TRUE;
            }
            if (src.startsWith("false", pos)) {
                pos += 5;
                return Boolean.FALSE;
            }
            throw new IllegalArgumentException("Boolean JSON tidak valid pada posisi " + pos);
        }

        private Object parseNull() {
            if (src.startsWith("null", pos)) {
                pos += 4;
                return null;
            }
            throw new IllegalArgumentException("Literal null JSON tidak valid pada posisi " + pos);
        }

        private Number parseNumber() {
            int start = pos;
            if (src.charAt(pos) == '-') pos++;
            while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            boolean isFloat = false;
            if (pos < src.length() && src.charAt(pos) == '.') {
                isFloat = true;
                pos++;
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            }
            if (pos < src.length() && (src.charAt(pos) == 'e' || src.charAt(pos) == 'E')) {
                isFloat = true;
                pos++;
                if (pos < src.length() && (src.charAt(pos) == '+' || src.charAt(pos) == '-')) pos++;
                while (pos < src.length() && Character.isDigit(src.charAt(pos))) pos++;
            }
            String numStr = src.substring(start, pos);
            return isFloat ? Double.valueOf(numStr) : Long.valueOf(numStr);
        }

        private void skipWhitespace() {
            while (pos < src.length()) {
                char c = src.charAt(pos);
                if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                    pos++;
                } else {
                    break;
                }
            }
        }

        private boolean peek(char expected) {
            return pos < src.length() && src.charAt(pos) == expected;
        }

        private void expect(char expected) {
            if (pos >= src.length() || src.charAt(pos) != expected) {
                throw new IllegalArgumentException("Mengharapkan '" + expected + "' pada posisi " + pos);
            }
            pos++;
        }
    }
}
