-- ============================================================================
-- iStock — Migration 002: Row Level Security (RLS) & Private Storage Policies
-- ============================================================================

-- Helper functions for tenant & store authorization
CREATE OR REPLACE FUNCTION app_user_has_business(p_business_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM memberships m
        WHERE m.business_id = p_business_id
          AND m.user_id = auth.uid()
          AND m.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION app_user_role(p_business_id uuid)
RETURNS user_role
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT m.role FROM memberships m
    WHERE m.business_id = p_business_id
      AND m.user_id = auth.uid()
      AND m.is_active = true
    LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION app_user_can_access_store(p_business_id uuid, p_store_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT EXISTS (
        SELECT 1 FROM memberships m
        LEFT JOIN store_access sa ON sa.membership_id = m.id
        WHERE m.business_id = p_business_id
          AND m.user_id = auth.uid()
          AND m.is_active = true
          AND (m.role = 'owner' OR sa.store_id = p_store_id)
    );
$$;

-- Enable RLS on all business tables
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE platforms ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlement_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE unit_imeis ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE settlement_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE capital_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles
CREATE POLICY profiles_self_select ON profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY profiles_self_update ON profiles FOR UPDATE USING (id = auth.uid());

-- Businesses
CREATE POLICY businesses_member_select ON businesses FOR SELECT USING (app_user_has_business(id));
CREATE POLICY businesses_owner_update ON businesses FOR UPDATE USING (app_user_role(id) = 'owner');

-- Stores (owners see all, others see assigned stores)
CREATE POLICY stores_access_select ON stores FOR SELECT
    USING (app_user_can_access_store(business_id, id));
CREATE POLICY stores_owner_manage ON stores FOR ALL
    USING (app_user_role(business_id) = 'owner');

-- Memberships & Store Access
CREATE POLICY memberships_select ON memberships FOR SELECT
    USING (user_id = auth.uid() OR app_user_role(business_id) = 'owner');
CREATE POLICY memberships_owner_manage ON memberships FOR ALL
    USING (app_user_role(business_id) = 'owner');
CREATE POLICY store_access_select ON store_access FOR SELECT
    USING (EXISTS (SELECT 1 FROM memberships m WHERE m.id = membership_id AND (m.user_id = auth.uid() OR app_user_role(m.business_id) = 'owner')));
CREATE POLICY store_access_owner_manage ON store_access FOR ALL
    USING (EXISTS (SELECT 1 FROM memberships m WHERE m.id = membership_id AND app_user_role(m.business_id) = 'owner'));

-- Master Data (readable by business members, writable by owner / branch_admin for non-restricted)
CREATE POLICY models_select ON product_models FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY models_manage ON product_models FOR ALL USING (app_user_role(business_id) IN ('owner', 'branch_admin'));

CREATE POLICY variants_select ON product_variants FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY variants_manage ON product_variants FOR ALL USING (app_user_role(business_id) IN ('owner', 'branch_admin'));

CREATE POLICY accounts_select ON accounts FOR SELECT
    USING (app_user_has_business(business_id) AND (store_id IS NULL OR app_user_can_access_store(business_id, store_id)));
CREATE POLICY accounts_owner_manage ON accounts FOR ALL USING (app_user_role(business_id) = 'owner');

CREATE POLICY payment_methods_select ON payment_methods FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY payment_methods_manage ON payment_methods FOR ALL USING (app_user_role(business_id) = 'owner');

CREATE POLICY platforms_select ON platforms FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY platforms_manage ON platforms FOR ALL USING (app_user_role(business_id) = 'owner');

CREATE POLICY settlement_rules_select ON settlement_rules FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY settlement_rules_manage ON settlement_rules FOR ALL USING (app_user_role(business_id) = 'owner');

CREATE POLICY expense_categories_select ON expense_categories FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY expense_categories_manage ON expense_categories FOR ALL USING (app_user_role(business_id) IN ('owner', 'branch_admin'));

-- Operational Tables (branch-scoped read; mutations enforced via SECURITY DEFINER RPCs)
CREATE POLICY units_select ON inventory_units FOR SELECT
    USING (app_user_can_access_store(business_id, current_store_id));

CREATE POLICY unit_imeis_select ON unit_imeis FOR SELECT
    USING (EXISTS (SELECT 1 FROM inventory_units u WHERE u.id = unit_id AND app_user_can_access_store(u.business_id, u.current_store_id)));

CREATE POLICY movements_select ON stock_movements FOR SELECT
    USING (app_user_can_access_store(business_id, from_store_id) OR app_user_can_access_store(business_id, to_store_id));

CREATE POLICY sales_select ON sales FOR SELECT
    USING (app_user_can_access_store(business_id, store_id));

CREATE POLICY payments_select ON payments FOR SELECT
    USING (EXISTS (SELECT 1 FROM sales s WHERE s.id = sale_id AND app_user_can_access_store(s.business_id, s.store_id)));

CREATE POLICY settlements_select ON settlements FOR SELECT
    USING (app_user_has_business(business_id));

CREATE POLICY allocations_select ON settlement_allocations FOR SELECT
    USING (EXISTS (SELECT 1 FROM settlements st WHERE st.id = settlement_id AND app_user_has_business(st.business_id)));

CREATE POLICY expenses_select ON expenses FOR SELECT
    USING (app_user_has_business(business_id) AND (store_id IS NULL OR app_user_can_access_store(business_id, store_id)));

CREATE POLICY transfers_select ON transfers FOR SELECT
    USING (app_user_role(business_id) IN ('owner', 'branch_admin'));

CREATE POLICY capital_select ON capital_transactions FOR SELECT
    USING (app_user_role(business_id) = 'owner');

-- Ledger & Audit Logs (read-only for authorized roles; written exclusively by RPCs)
CREATE POLICY coa_select ON chart_of_accounts FOR SELECT USING (app_user_has_business(business_id));
CREATE POLICY journal_entries_select ON journal_entries FOR SELECT USING (app_user_role(business_id) IN ('owner', 'branch_admin'));
CREATE POLICY journal_lines_select ON journal_lines FOR SELECT
    USING (EXISTS (SELECT 1 FROM journal_entries je WHERE je.id = journal_entry_id AND app_user_role(je.business_id) IN ('owner', 'branch_admin')));
CREATE POLICY audit_logs_select ON audit_logs FOR SELECT USING (app_user_role(business_id) = 'owner');

-- Private Storage Bucket for iPhone Photos & Receipts (path format: {business_id}/{folder}/{filename})
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('istock-private', 'istock-private', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY storage_istock_select ON storage.objects FOR SELECT
    USING (bucket_id = 'istock-private' AND app_user_has_business((storage.foldername(name))[1]::uuid));

CREATE POLICY storage_istock_insert ON storage.objects FOR INSERT
    WITH CHECK (bucket_id = 'istock-private' AND app_user_has_business((storage.foldername(name))[1]::uuid));
