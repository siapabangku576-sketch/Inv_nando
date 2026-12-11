-- ============================================================================
-- iStock — ALL-IN-ONE SUPABASE SETUP SQL
-- Paste & klik "Run" di Supabase Dashboard -> SQL Editor
-- Idempotent (aman dijalankan lebih dari sekali)
-- ============================================================================

-- 1. Tabel Profil Pengguna (2 Hak Akses: 'owner' = Master, 'staff' = Karyawan)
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

-- 2. Tabel Sinkronisasi Cloud State iStock (Stok IMEI, Penjualan, Barter, SO, Keuangan, Jurnal)
CREATE TABLE IF NOT EXISTS public.istock_cloud_state (
  workspace_key TEXT PRIMARY KEY DEFAULT 'default',
  business_name TEXT NOT NULL DEFAULT 'iStock Indonesia',
  schema_version INTEGER NOT NULL DEFAULT 3,
  state_json JSONB NOT NULL,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Aktifkan Row Level Security (RLS)
ALTER TABLE public.app_user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.istock_cloud_state ENABLE ROW LEVEL SECURITY;

-- 4. Kebijakan RLS untuk app_user_profiles
DROP POLICY IF EXISTS "Authenticated users read profiles" ON public.app_user_profiles;
CREATE POLICY "Authenticated users read profiles"
  ON public.app_user_profiles
  FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Users update own profile" ON public.app_user_profiles;
CREATE POLICY "Users update own profile"
  ON public.app_user_profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- 5. Kebijakan RLS untuk istock_cloud_state (pengguna terautentikasi bisa baca & sinkronkan workspace)
DROP POLICY IF EXISTS "Authenticated read cloud state" ON public.istock_cloud_state;
CREATE POLICY "Authenticated read cloud state"
  ON public.istock_cloud_state
  FOR SELECT
  TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS "Authenticated insert cloud state" ON public.istock_cloud_state;
CREATE POLICY "Authenticated insert cloud state"
  ON public.istock_cloud_state
  FOR INSERT
  TO authenticated
  WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Authenticated update cloud state" ON public.istock_cloud_state;
CREATE POLICY "Authenticated update cloud state"
  ON public.istock_cloud_state
  FOR UPDATE
  TO authenticated
  USING (TRUE)
  WITH CHECK (TRUE);

-- 6. Trigger otomatis membuat baris profil saat user baru daftar lewat Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.app_user_profiles (id, email, display_name, role, assigned_store_ids)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(NEW.raw_user_meta_data->>'display_name', ''), split_part(NEW.email, '@', 1)),
    CASE WHEN (NEW.raw_user_meta_data->>'role') = 'owner' THEN 'owner' ELSE 'staff' END,
    COALESCE(
      ARRAY(SELECT jsonb_array_elements_text(COALESCE(NEW.raw_user_meta_data->'store_ids', '[]'::jsonb))),
      '{}'::text[]
    )
  )
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    role = EXCLUDED.role,
    assigned_store_ids = EXCLUDED.assigned_store_ids,
    updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 7. Tabel Master Warna iPhone
CREATE TABLE IF NOT EXISTS public.iphone_colors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  hex TEXT NOT NULL DEFAULT '#64748B',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Tabel Barter / Tukar Tambah & Draft Transaksi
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

-- 9. Tabel Reseller (PO Malaysia & Barang Landing)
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
  resi_lalamove TEXT DEFAULT '',
  pajak BIGINT NOT NULL DEFAULT 0,
  fee BIGINT NOT NULL DEFAULT 0,
  harga_total BIGINT GENERATED ALWAYS AS (harga_beli + pajak + fee) STORED,
  harga_jual BIGINT NOT NULL DEFAULT 0,
  sold BOOLEAN NOT NULL DEFAULT FALSE,
  keterangan TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.iphone_colors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barter_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reseller_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated manage iphone_colors" ON public.iphone_colors;
CREATE POLICY "Authenticated manage iphone_colors" ON public.iphone_colors FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Authenticated manage barter_transactions" ON public.barter_transactions;
CREATE POLICY "Authenticated manage barter_transactions" ON public.barter_transactions FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

DROP POLICY IF EXISTS "Authenticated manage reseller_orders" ON public.reseller_orders;
CREATE POLICY "Authenticated manage reseller_orders" ON public.reseller_orders FOR ALL TO authenticated USING (TRUE) WITH CHECK (TRUE);

-- 10. Pastikan hak akses GRANT tersedia untuk authenticated & service_role
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL ON TABLE public.app_user_profiles, public.istock_cloud_state, public.iphone_colors, public.barter_transactions, public.reseller_orders TO authenticated, service_role;


