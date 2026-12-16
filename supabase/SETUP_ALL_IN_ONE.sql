-- ============================================================================
-- iStock — FULL ALL-IN-ONE SUPABASE PRODUCTION SCHEMA SQL (Schema v4)
-- Cara pakai: Buka Supabase Dashboard -> SQL Editor -> New Query -> Paste -> Run
-- 100% Idempotent (aman dijalankan di database baru maupun dijalankan ulang)
-- Mencakup: Auth & Profil (Master/Karyawan), Cloud State Sync, Master Dropdown
-- (iBox/Inter/Cukai, Kapasitas, Warna, Model, PJ/Tipper/Supplier), Inventory
-- IMEI 4-Digit, Penjualan & Barter, Pencairan H+1, Reseller, Keuangan, Jurnal,
-- Audit Log, RLS Policies, Triggers, dan GRANT privileges.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. PROFIL PENGGUNA & SINKRONISASI AUTH (Master = 'owner', Karyawan = 'staff')
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'staff')),
  assigned_store_ids TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION public.handle_auth_user_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.app_user_profiles (id, email, display_name, role, assigned_store_ids)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'display_name', ''), split_part(COALESCE(NEW.email, 'user'), '@', 1)),
    CASE WHEN (NEW.raw_user_meta_data->>'role') = 'owner' THEN 'owner' ELSE 'staff' END,
    COALESCE(
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(NEW.raw_user_meta_data->'store_ids', '[]'::jsonb))),
      '{}'::text[]
    )
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.app_user_profiles.display_name),
    role = EXCLUDED.role,
    assigned_store_ids = EXCLUDED.assigned_store_ids,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_sync();

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_auth_user_sync();

-- Backfill akun auth.users yang sudah ada ke app_user_profiles
INSERT INTO public.app_user_profiles (id, email, display_name, role, assigned_store_ids)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(NULLIF(u.raw_user_meta_data->>'display_name', ''), split_part(COALESCE(u.email, 'user'), '@', 1)),
  CASE WHEN (u.raw_user_meta_data->>'role') = 'owner' THEN 'owner' ELSE 'staff' END,
  COALESCE(
    ARRAY(SELECT jsonb_array_elements_text(COALESCE(u.raw_user_meta_data->'store_ids', '[]'::jsonb))),
    '{}'::text[]
  )
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. CLOUD STATE WORKSPACE UTAMA & KEBIJAKAN PERSETUJUAN MASTER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.istock_cloud_state (
  workspace_key TEXT PRIMARY KEY DEFAULT 'default',
  business_name TEXT NOT NULL DEFAULT 'iStock Store',
  schema_version INTEGER NOT NULL DEFAULT 4,
  state_json JSONB NOT NULL,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pengaturan ON/OFF Persetujuan Master (Pendaftaran Akun & Ganti Password)
CREATE TABLE IF NOT EXISTS public.account_approval_settings (
  policy_key TEXT PRIMARY KEY DEFAULT 'default',
  registration_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  require_password_approval BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES auth.users(id),
  updated_by_name TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.account_approval_settings (policy_key, registration_enabled, require_password_approval)
VALUES ('default', TRUE, TRUE)
ON CONFLICT DO NOTHING;

-- Antrean Pengajuan Pendaftaran Akun & Pengajuan Ganti Password (Persetujuan Master)
CREATE TABLE IF NOT EXISTS public.account_requests (
  id TEXT PRIMARY KEY,
  request_type TEXT NOT NULL CHECK (request_type IN ('REGISTER', 'PASSWORD_CHANGE')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  display_name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'login',
  assigned_role TEXT NOT NULL DEFAULT 'staff' CHECK (assigned_role IN ('owner', 'staff')),
  assigned_store_ids TEXT[] NOT NULL DEFAULT '{}',
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_by_name TEXT NOT NULL DEFAULT '',
  review_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- ============================================================================
-- 3. MASTER DATA & DROPDOWN SISTEM (Zero Hardcode)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.stores (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_models (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.iphone_colors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  hex TEXT NOT NULL DEFAULT '#64748B',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Master Dropdown Jenis / Asal Unit (iBox, Inter, Cukai, dll.)
CREATE TABLE IF NOT EXISTS public.unit_origins (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Master Dropdown Kapasitas Internal (64 GB, 128 GB, 256 GB, dll.)
CREATE TABLE IF NOT EXISTS public.storage_options (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Master Dropdown Reseller & Supplier (PJ, Tipper, Supplier)
CREATE TABLE IF NOT EXISTS public.master_dropdown_items (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('pj', 'tipper', 'supplier')),
  name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (category, name)
);

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.platforms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  requires_settlement BOOLEAN NOT NULL DEFAULT FALSE,
  settlement_days INTEGER NOT NULL DEFAULT 0 CHECK (settlement_days >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.settlement_rules (
  id TEXT PRIMARY KEY,
  platform_id TEXT NOT NULL REFERENCES public.platforms(id) ON DELETE CASCADE,
  payment_method_id TEXT NOT NULL REFERENCES public.payment_methods(id) ON DELETE CASCADE,
  requires_settlement BOOLEAN NOT NULL DEFAULT FALSE,
  settlement_days INTEGER NOT NULL DEFAULT 0 CHECK (settlement_days >= 0),
  UNIQUE (platform_id, payment_method_id)
);

CREATE TABLE IF NOT EXISTS public.accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'cash' CHECK (type IN ('cash', 'bank', 'main_bank', 'ewallet', 'other')),
  store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  opening_balance BIGINT NOT NULL DEFAULT 0,
  opening_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expense_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. INVENTORY UNIT IPHONE (4-DIGIT IMEI + JENIS iBox/Inter/Cukai) & MUTASI
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.inventory_units (
  id TEXT PRIMARY KEY,
  received_date DATE NOT NULL,
  model_name TEXT NOT NULL,
  storage TEXT NOT NULL,
  color TEXT NOT NULL,
  origin_type TEXT NOT NULL DEFAULT '',
  imei1 TEXT NOT NULL CHECK (imei1 ~ '^[0-9]{4}$'),
  imei2 TEXT NOT NULL DEFAULT '' CHECK (imei2 = '' OR imei2 ~ '^[0-9]{4}$'),
  serial_number TEXT NOT NULL DEFAULT '',
  purchase_store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  current_store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  purchase_price BIGINT NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  purchase_method_id TEXT REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  purchase_account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  supplier_name TEXT NOT NULL DEFAULT '',
  purchase_invoice TEXT NOT NULL DEFAULT '',
  condition_grade TEXT NOT NULL DEFAULT '',
  battery_health INTEGER CHECK (battery_health IS NULL OR (battery_health BETWEEN 0 AND 100)),
  description TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'MAINTENANCE', 'NOT_READY', 'SOLD', 'RETURNED_DAMAGED')),
  acquired_via TEXT NOT NULL DEFAULT 'PURCHASE',
  source_sale_id TEXT,
  idempotency_key TEXT UNIQUE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.inventory_units ADD COLUMN IF NOT EXISTS origin_type TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id TEXT PRIMARY KEY,
  unit_id TEXT NOT NULL REFERENCES public.inventory_units(id) ON DELETE CASCADE,
  from_store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  to_store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  moved_date DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES auth.users(id),
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 5. PENJUALAN, BARTER / TUKAR TAMBAH, PEMBAYARAN & PENCAIRAN H+1
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sales (
  id TEXT PRIMARY KEY,
  sale_number TEXT NOT NULL UNIQUE,
  sale_date DATE NOT NULL,
  store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  unit_id TEXT REFERENCES public.inventory_units(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  platform_id TEXT REFERENCES public.platforms(id) ON DELETE SET NULL,
  sale_price BIGINT NOT NULL DEFAULT 0,
  cost_price BIGINT NOT NULL DEFAULT 0,
  is_barter BOOLEAN NOT NULL DEFAULT FALSE,
  trade_in_unit_id TEXT REFERENCES public.inventory_units(id) ON DELETE SET NULL,
  trade_in_value BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DRAFT', 'ARCHIVED', 'REVERSED')),
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.barter_transactions (
  id TEXT PRIMARY KEY,
  barter_number TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'BARTER' CHECK (mode IN ('SALE', 'BARTER')),
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FINALIZED', 'ARCHIVED', 'REVERSED')),
  sale_date DATE NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  outgoing_unit_id TEXT,
  agreed_outgoing_price BIGINT NOT NULL DEFAULT 0,
  agreed_trade_in_value BIGINT NOT NULL DEFAULT 0,
  barter_direction TEXT NOT NULL DEFAULT 'NONE',
  net_difference BIGINT NOT NULL DEFAULT 0,
  trade_in_spec JSONB,
  payment_draft JSONB,
  linked_sale_id TEXT,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payments (
  id TEXT PRIMARY KEY,
  receipt_number TEXT NOT NULL UNIQUE,
  sale_id TEXT REFERENCES public.sales(id) ON DELETE CASCADE,
  payment_date DATE NOT NULL,
  amount BIGINT NOT NULL DEFAULT 0,
  method_id TEXT REFERENCES public.payment_methods(id) ON DELETE SET NULL,
  platform_id TEXT REFERENCES public.platforms(id) ON DELETE SET NULL,
  target_account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  settled_account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'SETTLED' CHECK (status IN ('SETTLED', 'PENDING', 'REVERSED')),
  expected_settlement_date DATE,
  settled_date DATE,
  platform_fee BIGINT NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 6. RESELLER WORKSPACE (List Barang -> Ceklis Landing -> Jual + Tgl Jual)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reseller_orders (
  id TEXT PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  batch_code TEXT NOT NULL,
  entry_mode TEXT NOT NULL DEFAULT 'PO' CHECK (entry_mode IN ('PO', 'LANDING')),
  tanggal_kirim DATE,
  nama_seller TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL DEFAULT '',
  tipe_hp TEXT NOT NULL,
  kapasitas TEXT DEFAULT '',
  warna TEXT DEFAULT '',
  imei1 TEXT DEFAULT '',
  imei2 TEXT DEFAULT '',
  harga_beli BIGINT NOT NULL DEFAULT 0,
  tanggal_landing DATE,
  status_landing TEXT NOT NULL DEFAULT 'PO',
  pj TEXT DEFAULT '',
  nama_tipper TEXT DEFAULT '',
  no_resi TEXT DEFAULT '',
  resi_lalamove TEXT DEFAULT '',
  pajak BIGINT NOT NULL DEFAULT 0,
  fee BIGINT NOT NULL DEFAULT 0,
  harga_total BIGINT GENERATED ALWAYS AS (harga_beli + pajak + fee) STORED,
  tanggal_jual DATE,
  harga_jual BIGINT NOT NULL DEFAULT 0,
  sold BOOLEAN NOT NULL DEFAULT FALSE,
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.reseller_orders ADD COLUMN IF NOT EXISTS no_resi TEXT DEFAULT '';
ALTER TABLE public.reseller_orders ADD COLUMN IF NOT EXISTS tanggal_jual DATE;

-- ============================================================================
-- 7. PENGELUARAN, MUTASI SALDO, STOCK OPNAME, JURNAL & AUDIT LOG
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.expenses (
  id TEXT PRIMARY KEY,
  store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  category_id TEXT REFERENCES public.expense_categories(id) ON DELETE SET NULL,
  account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  expense_date DATE NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.transfers (
  id TEXT PRIMARY KEY,
  source_account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  destination_account_id TEXT REFERENCES public.accounts(id) ON DELETE SET NULL,
  transfer_date DATE NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  transfer_fee BIGINT NOT NULL DEFAULT 0 CHECK (transfer_fee >= 0),
  notes TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.stock_opnames (
  id TEXT PRIMARY KEY,
  opname_number TEXT NOT NULL UNIQUE,
  store_id TEXT REFERENCES public.stores(id) ON DELETE SET NULL,
  opname_date DATE NOT NULL,
  auditor_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'FINALIZED')),
  summary_json JSONB,
  items_json JSONB,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finalized_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.journal_entries (
  id TEXT PRIMARY KEY,
  entry_date DATE NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  lines_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_data JSONB,
  after_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 8. SEED DEFAULT MASTER TEKNIS (Hanya dropdown dasar — 0 data transaksi/demo)
-- ============================================================================
INSERT INTO public.unit_origins (id, name) VALUES
  ('org_ibox', 'iBox'),
  ('org_inter', 'Inter'),
  ('org_cukai', 'Cukai')
ON CONFLICT DO NOTHING;

INSERT INTO public.storage_options (id, name, sort_order) VALUES
  ('stg_64', '64 GB', 1),
  ('stg_128', '128 GB', 2),
  ('stg_256', '256 GB', 3),
  ('stg_512', '512 GB', 4),
  ('stg_1tb', '1 TB', 5),
  ('stg_2tb', '2 TB', 6)
ON CONFLICT DO NOTHING;

INSERT INTO public.iphone_colors (id, name, hex) VALUES
  ('clr_nat_ti', 'Natural Titanium', '#B9B4AA'),
  ('clr_des_ti', 'Desert Titanium', '#C6A992'),
  ('clr_blk_ti', 'Black Titanium', '#2B2B2E'),
  ('clr_wht_ti', 'White Titanium', '#EFECE6'),
  ('clr_blu_ti', 'Blue Titanium', '#3E4C5E'),
  ('clr_mid', 'Midnight', '#1F2937'),
  ('clr_star', 'Starlight', '#F3EFE7'),
  ('clr_pink', 'Pink', '#F4C6D7'),
  ('clr_dp', 'Deep Purple', '#594A6E'),
  ('clr_ultra', 'Ultramarine', '#4B63D1'),
  ('clr_teal', 'Teal', '#4E8F8A')
ON CONFLICT DO NOTHING;

-- ============================================================================
-- 9. ROW LEVEL SECURITY (RLS) & POLICIES
-- ============================================================================
-- Bersihkan policy lama jika pernah menjalankan schema versi sebelumnya
DROP POLICY IF EXISTS "Authenticated users read profiles" ON public.app_user_profiles;
DROP POLICY IF EXISTS "Users update own profile" ON public.app_user_profiles;
DROP POLICY IF EXISTS "Authenticated read cloud state" ON public.istock_cloud_state;
DROP POLICY IF EXISTS "Authenticated insert cloud state" ON public.istock_cloud_state;
DROP POLICY IF EXISTS "Authenticated update cloud state" ON public.istock_cloud_state;
DROP POLICY IF EXISTS "Authenticated manage iphone_colors" ON public.iphone_colors;
DROP POLICY IF EXISTS "Authenticated manage barter_transactions" ON public.barter_transactions;
DROP POLICY IF EXISTS "Authenticated manage reseller_orders" ON public.reseller_orders;

DO $$
DECLARE
  tbl TEXT;
  all_tables TEXT[] := ARRAY[
    'app_user_profiles',
    'account_approval_settings',
    'account_requests',
    'stores',
    'product_models',
    'iphone_colors',
    'unit_origins',
    'storage_options',
    'master_dropdown_items',
    'payment_methods',
    'platforms',
    'settlement_rules',
    'accounts',
    'expense_categories',
    'inventory_units',
    'stock_movements',
    'sales',
    'barter_transactions',
    'payments',
    'reseller_orders',
    'expenses',
    'transfers',
    'stock_opnames',
    'journal_entries',
    'audit_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Authenticated full access %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Authenticated full access %s" ON public.%I FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);',
      tbl, tbl
    );
  END LOOP;

  -- Proteksi khusus istock_cloud_state:
  -- 1. Key internal (__*) tidak bisa diakses dari browser sama sekali.
  -- 2. Browser (authenticated) HANYA boleh SELECT (read-only) — SEMUA tulis/update/delete
  --    WAJIB lewat Cloudflare Worker (/api/supabase/sync-push) yang punya 6 kunci pengaman + auto-backup!
  ALTER TABLE public.istock_cloud_state ENABLE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS "Authenticated full access istock_cloud_state" ON public.istock_cloud_state;
  DROP POLICY IF EXISTS "Authenticated read only istock_cloud_state" ON public.istock_cloud_state;
  CREATE POLICY "Authenticated read only istock_cloud_state"
    ON public.istock_cloud_state
    FOR SELECT
    TO authenticated
    USING (workspace_key NOT LIKE '__%');
END $$;

-- ============================================================================
-- 9B. TRIGGER POSTGRESQL ANTI-WIPE (Gembok Mutlak di Level Database!)
--     Mencegah baris utama 'default' dihapus atau ditimpa state kosong / device baru
--     bahkan jika ada tab lama, script, atau client yang mencoba menulis langsung.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.istock_count_ops(doc JSONB)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT
    COALESCE(jsonb_array_length(doc->'inventoryUnits'), 0) +
    COALESCE(jsonb_array_length(doc->'sales'), 0) +
    COALESCE(jsonb_array_length(doc->'payments'), 0) +
    COALESCE(jsonb_array_length(doc->'expenses'), 0) +
    COALESCE(jsonb_array_length(doc->'transfers'), 0) +
    COALESCE(jsonb_array_length(doc->'capitalTransactions'), 0) +
    COALESCE(jsonb_array_length(doc->'stockOpnames'), 0) +
    COALESCE(jsonb_array_length(doc->'resellerOrders'), 0) +
    COALESCE(jsonb_array_length(doc->'barters'), 0) +
    COALESCE(jsonb_array_length(doc->'journalEntries'), 0);
$$;

CREATE OR REPLACE FUNCTION public.protect_istock_cloud_state()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  old_ops INTEGER;
  new_ops INTEGER;
  allow_reset BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.workspace_key = 'default' THEN
      RAISE EXCEPTION 'BLOCKED_DB_DELETE: Baris utama database iStock (default) dilindungi dan tidak boleh dihapus.';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.workspace_key = 'default' THEN
    allow_reset := COALESCE(NEW.state_json->>'_allowMasterReset', 'false') = 'true';
    IF COALESCE(NEW.state_json->>'isUnhydratedTemplate', 'false') = 'true' AND NOT allow_reset THEN
      RAISE EXCEPTION 'BLOCKED_UNHYDRATED_TEMPLATE: Perangkat baru belum sinkron tidak diizinkan menimpa database utama.';
    END IF;

    old_ops := public.istock_count_ops(COALESCE(OLD.state_json, '{}'::jsonb));
    new_ops := public.istock_count_ops(COALESCE(NEW.state_json, '{}'::jsonb));

    IF old_ops > 10 AND new_ops = 0 AND NOT allow_reset THEN
      RAISE EXCEPTION 'BLOCKED_EMPTY_OVERWRITE: Database utama berisi % record dan tidak boleh ditimpa kosong.', old_ops;
    END IF;

    IF old_ops >= 10 AND new_ops < (old_ops / 2) AND NOT allow_reset THEN
      RAISE EXCEPTION 'BLOCKED_MASS_DROP: Penurunan drastis data (% -> %) diblokir otomatis oleh trigger PostgreSQL.', old_ops, new_ops;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_istock_cloud_state ON public.istock_cloud_state;
CREATE TRIGGER trg_protect_istock_cloud_state
  BEFORE UPDATE OR DELETE ON public.istock_cloud_state
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_istock_cloud_state();

-- ============================================================================
-- 10. GRANT HAK AKSES SCHEMA & SEMUA TABEL UNTUK authenticated & service_role
-- ============================================================================
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO authenticated, service_role;
