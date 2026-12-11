-- ============================================================================
-- iStock — Seed Data (Development / Simulation ONLY — Never run on Production)
-- ============================================================================
DO $$
DECLARE
    v_biz_id uuid := '11111111-1111-1111-1111-111111111111';
    v_store_1 uuid := '22222222-2222-2222-2222-222222222221';
    v_store_2 uuid := '22222222-2222-2222-2222-222222222222';
BEGIN
    INSERT INTO businesses (id, name, address, contact, timezone)
    VALUES (v_biz_id, 'iStock Demo Group', 'Jakarta Selatan, DKI Jakarta', '0812-0000-0000', 'Asia/Jakarta')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO stores (id, business_id, name, code, address) VALUES
        (v_store_1, v_biz_id, 'Cabang Jakarta Selatan', 'JKS', 'Jl. Kemang Raya No. 12'),
        (v_store_2, v_biz_id, 'Cabang Bandung', 'BDG', 'Jl. Riau No. 45')
    ON CONFLICT DO NOTHING;

    -- Core Chart of Accounts
    INSERT INTO chart_of_accounts (business_id, code, name, account_type) VALUES
        (v_biz_id, '1200', 'Persediaan iPhone', 'ASSET'),
        (v_biz_id, '1300', 'Piutang Pelanggan', 'ASSET'),
        (v_biz_id, '1400', 'Dana Tertahan Platform', 'ASSET'),
        (v_biz_id, '2100', 'Utang Usaha', 'LIABILITY'),
        (v_biz_id, '3100', 'Modal Pemilik', 'EQUITY'),
        (v_biz_id, '3200', 'Prive / Penarikan Modal', 'EQUITY'),
        (v_biz_id, '4100', 'Pendapatan Penjualan', 'REVENUE'),
        (v_biz_id, '5100', 'Harga Pokok Penjualan (HPP)', 'COGS'),
        (v_biz_id, '6100', 'Biaya Platform', 'EXPENSE'),
        (v_biz_id, '6200', 'Biaya Operasional', 'EXPENSE'),
        (v_biz_id, '6300', 'Biaya Transfer Bank', 'EXPENSE')
    ON CONFLICT DO NOTHING;

    -- Master Payment Methods
    INSERT INTO payment_methods (business_id, name) VALUES
        (v_biz_id, 'Tunai'),
        (v_biz_id, 'Transfer Bank'),
        (v_biz_id, 'QRIS'),
        (v_biz_id, 'ShopeePay'),
        (v_biz_id, 'Akulaku'),
        (v_biz_id, 'Kartu Debit/Kredit')
    ON CONFLICT DO NOTHING;

    -- Master Platforms
    INSERT INTO platforms (business_id, name, requires_settlement, settlement_days) VALUES
        (v_biz_id, 'Toko Langsung', false, 0),
        (v_biz_id, 'Shopee', true, 1),
        (v_biz_id, 'Tokopedia', true, 1),
        (v_biz_id, 'TikTok Shop', true, 2),
        (v_biz_id, 'Instagram / WhatsApp', false, 0)
    ON CONFLICT DO NOTHING;

    -- Master Expense Categories
    INSERT INTO expense_categories (business_id, name) VALUES
        (v_biz_id, 'Sewa Toko'),
        (v_biz_id, 'Listrik & Air'),
        (v_biz_id, 'Internet'),
        (v_biz_id, 'Gaji Karyawan'),
        (v_biz_id, 'Transportasi'),
        (v_biz_id, 'Packaging & Aksesoris'),
        (v_biz_id, 'Iklan & Promosi'),
        (v_biz_id, 'Maintenance & Perbaikan'),
        (v_biz_id, 'ATK & Perlengkapan'),
        (v_biz_id, 'Lainnya')
    ON CONFLICT DO NOTHING;
END $$;
