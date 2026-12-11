-- ============================================================================
-- Migration 004: Supabase Auth Login Schema, 2-Role RBAC (Master & Karyawan),
-- 4-Digit IMEI, Inventory Readiness Statuses, Barter/Trade-In, Stock Opname,
-- and Saved WhatsApp Contacts
-- ============================================================================

-- 1. Update IMEI constraint to support 4-digit IMEI codes (and legacy 4-15 digits)
ALTER TABLE IF EXISTS inventory_units
  DROP CONSTRAINT IF EXISTS inventory_units_imei1_check,
  DROP CONSTRAINT IF EXISTS inventory_units_imei2_check;

ALTER TABLE IF EXISTS inventory_units
  ADD CONSTRAINT inventory_units_imei1_check CHECK (imei1 ~ '^[0-9]{4,15}$'),
  ADD CONSTRAINT inventory_units_imei2_check CHECK (imei2 IS NULL OR imei2 = '' OR imei2 ~ '^[0-9]{4,15}$');

-- 2. Readiness statuses (AVAILABLE = Siap Jual, MAINTENANCE, NOT_READY = Belum Siap Jual)
ALTER TABLE IF EXISTS inventory_units
  DROP CONSTRAINT IF EXISTS inventory_units_status_check;

ALTER TABLE IF EXISTS inventory_units
  ADD CONSTRAINT inventory_units_status_check
  CHECK (status IN ('AVAILABLE', 'MAINTENANCE', 'NOT_READY', 'SOLD', 'RETURNED_DAMAGED'));

-- 3. Barter / Trade-in columns on sales
ALTER TABLE IF EXISTS sales
  ADD COLUMN IF NOT EXISTS is_barter BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS barter_direction TEXT NOT NULL DEFAULT 'NONE'
    CHECK (barter_direction IN ('NONE', 'CUSTOMER_TOPS_UP', 'STORE_TOPS_UP', 'EVEN')),
  ADD COLUMN IF NOT EXISTS trade_in_unit_id UUID REFERENCES inventory_units(id),
  ADD COLUMN IF NOT EXISTS trade_in_value BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS store_top_up_amount BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS store_top_up_account_id UUID REFERENCES accounts(id);

-- 4. Receipt number & auto-settlement flag on payments
ALTER TABLE IF EXISTS payments
  ADD COLUMN IF NOT EXISTS receipt_number TEXT,
  ADD COLUMN IF NOT EXISTS auto_settle BOOLEAN NOT NULL DEFAULT TRUE;

-- 5. Saved WhatsApp Contacts for sending PDF payment receipts
CREATE TABLE IF NOT EXISTS saved_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Pelanggan',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Stock Opname (SO) tables
CREATE TABLE IF NOT EXISTS stock_opnames (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  store_id UUID REFERENCES stores(id),
  so_number TEXT NOT NULL,
  opname_date DATE NOT NULL,
  auditor_name TEXT NOT NULL,
  notes TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'COMPLETED')),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS stock_opname_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opname_id UUID NOT NULL REFERENCES stock_opnames(id) ON DELETE CASCADE,
  unit_id UUID REFERENCES inventory_units(id),
  imei1 TEXT NOT NULL,
  system_status TEXT NOT NULL,
  physical_status TEXT NOT NULL,
  check_status TEXT NOT NULL DEFAULT 'UNCHECKED' CHECK (check_status IN ('UNCHECKED', 'FOUND', 'MISSING')),
  notes TEXT DEFAULT '',
  checked_at TIMESTAMPTZ
);

-- 7. Supabase Auth User Profiles (2 Clean Roles: 'owner' = Master, 'staff' = Karyawan Penjualan)
CREATE TABLE IF NOT EXISTS app_user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  business_id UUID REFERENCES businesses(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'staff')),
  assigned_store_ids UUID[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE app_user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_opnames ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_opname_items ENABLE ROW LEVEL SECURITY;

-- Helper functions for RLS policies
CREATE OR REPLACE FUNCTION public.is_master_user()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.app_user_profiles
    WHERE id = auth.uid() AND role = 'owner' AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.current_business_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT business_id FROM public.app_user_profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

-- RLS for app_user_profiles: users can read own profile; Master can manage all profiles in same business
DROP POLICY IF EXISTS "Users read own profile" ON app_user_profiles;
CREATE POLICY "Users read own profile" ON app_user_profiles
  FOR SELECT USING (id = auth.uid() OR (public.is_master_user() AND business_id = public.current_business_id()));

DROP POLICY IF EXISTS "Master manages team profiles" ON app_user_profiles;
CREATE POLICY "Master manages team profiles" ON app_user_profiles
  FOR ALL USING (public.is_master_user() AND business_id = public.current_business_id());

-- Auto-create profile row when a new Supabase Auth user registers
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.app_user_profiles (id, email, display_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'display_name', split_part(NEW.email, '@', 1)),
    CASE WHEN (NEW.raw_user_meta_data->>'role') = 'owner' THEN 'owner' ELSE 'staff' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
