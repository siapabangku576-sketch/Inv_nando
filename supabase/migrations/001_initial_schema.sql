-- ============================================================================
-- iStock — iPhone Store Management System
-- Migration 001: Core Schema, Constraints, and Indexes
-- Target: Supabase PostgreSQL 15+
-- Currency: IDR (numeric(18,0)), Business Timezone: Asia/Jakarta
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Tenant, Stores, Profiles, Memberships, Store Access
-- ----------------------------------------------------------------------------
CREATE TABLE businesses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL,
    logo_path text,
    address text,
    contact text,
    timezone text NOT NULL DEFAULT 'Asia/Jakarta',
    allow_negative_cash boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name text NOT NULL,
    code text,
    address text,
    phone text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE profiles (
    id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name text NOT NULL,
    phone text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE user_role AS ENUM ('owner', 'branch_admin', 'cashier');

CREATE TABLE memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    role user_role NOT NULL DEFAULT 'cashier',
    can_view_cost boolean NOT NULL DEFAULT false,
    can_confirm_settlement boolean NOT NULL DEFAULT false,
    can_transfer_balance boolean NOT NULL DEFAULT false,
    can_manage_expenses boolean NOT NULL DEFAULT false,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, user_id)
);

CREATE TABLE store_access (
    membership_id uuid NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
    store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    PRIMARY KEY (membership_id, store_id)
);

-- ----------------------------------------------------------------------------
-- 2. Master Data: Products, Accounts, Payment Methods, Platforms, Rules
-- ----------------------------------------------------------------------------
CREATE TABLE product_models (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE product_variants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    model_id uuid NOT NULL REFERENCES product_models(id) ON DELETE RESTRICT,
    storage text NOT NULL,
    color text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, model_id, storage, color)
);

CREATE TYPE account_type AS ENUM ('cash', 'bank', 'main_bank', 'ewallet', 'other');

CREATE TABLE accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    store_id uuid REFERENCES stores(id) ON DELETE SET NULL,
    name text NOT NULL,
    type account_type NOT NULL DEFAULT 'cash',
    opening_balance numeric(18,0) NOT NULL DEFAULT 0,
    opening_date date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jakarta')::date,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE payment_methods (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE platforms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name text NOT NULL,
    requires_settlement boolean NOT NULL DEFAULT false,
    settlement_days integer NOT NULL DEFAULT 0 CHECK (settlement_days >= 0),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE settlement_rules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    platform_id uuid NOT NULL REFERENCES platforms(id) ON DELETE CASCADE,
    payment_method_id uuid NOT NULL REFERENCES payment_methods(id) ON DELETE CASCADE,
    requires_settlement boolean NOT NULL DEFAULT false,
    settlement_days integer NOT NULL DEFAULT 0 CHECK (settlement_days >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, platform_id, payment_method_id)
);

-- ----------------------------------------------------------------------------
-- 3. Inventory Units, IMEIs, and Stock Movements
-- ----------------------------------------------------------------------------
CREATE TYPE unit_status AS ENUM ('AVAILABLE', 'SOLD', 'RETURNED_DAMAGED');

CREATE TABLE inventory_units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    variant_id uuid NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    received_date date NOT NULL,
    purchase_store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
    current_store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
    purchase_price numeric(18,0) NOT NULL CHECK (purchase_price > 0),
    purchase_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    purchase_method_id uuid NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
    supplier_name text,
    purchase_invoice text,
    condition_grade text,
    battery_health integer CHECK (battery_health IS NULL OR (battery_health >= 0 AND battery_health <= 100)),
    serial_number text,
    description text,
    photo_path text,
    status unit_status NOT NULL DEFAULT 'AVAILABLE',
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE unit_imeis (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    unit_id uuid NOT NULL REFERENCES inventory_units(id) ON DELETE CASCADE,
    slot smallint NOT NULL CHECK (slot IN (1, 2)),
    imei text NOT NULL CHECK (imei ~ '^[0-9]{15}$'),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, imei),
    UNIQUE (unit_id, slot)
);

CREATE TABLE stock_movements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    unit_id uuid NOT NULL REFERENCES inventory_units(id) ON DELETE RESTRICT,
    from_store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
    to_store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
    moved_date date NOT NULL,
    notes text,
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (from_store_id <> to_store_id)
);

-- ----------------------------------------------------------------------------
-- 4. Sales, Payments, Settlements & Allocations
-- ----------------------------------------------------------------------------
CREATE TYPE sale_status AS ENUM ('ACTIVE', 'REVERSED');
CREATE TYPE payment_settlement_status AS ENUM ('PENDING', 'CLEARED', 'REVERSED');

CREATE TABLE sales (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_number text NOT NULL,
    unit_id uuid NOT NULL REFERENCES inventory_units(id) ON DELETE RESTRICT,
    store_id uuid NOT NULL REFERENCES stores(id) ON DELETE RESTRICT,
    sale_date date NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    sale_price numeric(18,0) NOT NULL CHECK (sale_price > 0),
    cogs numeric(18,0) NOT NULL CHECK (cogs >= 0),
    transaction_type text NOT NULL DEFAULT 'Retail',
    platform_id uuid NOT NULL REFERENCES platforms(id) ON DELETE RESTRICT,
    notes text,
    status sale_status NOT NULL DEFAULT 'ACTIVE',
    reversed_at timestamptz,
    reversed_by uuid REFERENCES profiles(id),
    reversal_reason text,
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, sale_number)
);

-- Enforce maximum ONE active sale per inventory unit
CREATE UNIQUE INDEX uq_sales_one_active_per_unit
    ON sales (unit_id)
    WHERE status = 'ACTIVE';

CREATE TABLE payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sale_id uuid NOT NULL REFERENCES sales(id) ON DELETE RESTRICT,
    method_id uuid NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
    platform_id uuid NOT NULL REFERENCES platforms(id) ON DELETE RESTRICT,
    target_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
    payment_date date NOT NULL,
    gross_amount numeric(18,0) NOT NULL CHECK (gross_amount > 0),
    requires_settlement boolean NOT NULL DEFAULT false,
    expected_settlement_date date,
    status payment_settlement_status NOT NULL DEFAULT 'CLEARED',
    reference text,
    idempotency_key text,
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_payments_idempotency
    ON payments (business_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE settlements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    received_date date NOT NULL,
    reference text,
    idempotency_key text,
    confirmed_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_settlements_idempotency
    ON settlements (business_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE settlement_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    settlement_id uuid NOT NULL REFERENCES settlements(id) ON DELETE CASCADE,
    payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
    gross_amount numeric(18,0) NOT NULL CHECK (gross_amount > 0),
    fee_amount numeric(18,0) NOT NULL CHECK (fee_amount >= 0),
    net_amount numeric(18,0) NOT NULL CHECK (net_amount >= 0),
    CHECK (gross_amount = fee_amount + net_amount)
);

-- ----------------------------------------------------------------------------
-- 5. Expenses, Transfers, Capital Transactions
-- ----------------------------------------------------------------------------
CREATE TABLE expense_categories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    name text NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, name)
);

CREATE TABLE expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    store_id uuid REFERENCES stores(id) ON DELETE RESTRICT,
    category_id uuid NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    expense_date date NOT NULL,
    amount numeric(18,0) NOT NULL CHECK (amount > 0),
    notes text,
    attachment_path text,
    status sale_status NOT NULL DEFAULT 'ACTIVE',
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE transfers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    source_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    destination_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    transfer_date date NOT NULL,
    amount numeric(18,0) NOT NULL CHECK (amount > 0),
    fee numeric(18,0) NOT NULL DEFAULT 0 CHECK (fee >= 0),
    reference text,
    notes text,
    status sale_status NOT NULL DEFAULT 'ACTIVE',
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (source_account_id <> destination_account_id)
);

CREATE TYPE capital_tx_type AS ENUM ('OPENING', 'INJECTION', 'DRAWING', 'ADJUSTMENT');

CREATE TABLE capital_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
    tx_type capital_tx_type NOT NULL,
    tx_date date NOT NULL,
    amount numeric(18,0) NOT NULL CHECK (amount > 0),
    direction text NOT NULL CHECK (direction IN ('IN', 'OUT')),
    notes text,
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 6. Double-Entry General Ledger & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TYPE ledger_account_type AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE');

CREATE TABLE chart_of_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    code text NOT NULL,
    name text NOT NULL,
    account_type ledger_account_type NOT NULL,
    cash_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (business_id, code)
);

CREATE TABLE journal_entries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    entry_date date NOT NULL,
    source_type text NOT NULL,
    source_id uuid NOT NULL,
    description text,
    idempotency_key text,
    status sale_status NOT NULL DEFAULT 'ACTIVE',
    created_by uuid REFERENCES profiles(id),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_journal_idempotency
    ON journal_entries (business_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE journal_lines (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    journal_entry_id uuid NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
    ledger_account_id uuid NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
    debit numeric(18,0) NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit numeric(18,0) NOT NULL DEFAULT 0 CHECK (credit >= 0),
    store_id uuid REFERENCES stores(id) ON DELETE SET NULL,
    CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);

CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    user_id uuid REFERENCES profiles(id),
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    before_data jsonb,
    after_data jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 7. Performance Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX idx_units_business_store_status ON inventory_units (business_id, current_store_id, status);
CREATE INDEX idx_units_received_date ON inventory_units (business_id, received_date);
CREATE INDEX idx_imeis_imei ON unit_imeis (imei);
CREATE INDEX idx_movements_unit ON stock_movements (unit_id, moved_date DESC);
CREATE INDEX idx_sales_business_date ON sales (business_id, sale_date);
CREATE INDEX idx_sales_store_status ON sales (business_id, store_id, status);
CREATE INDEX idx_payments_sale ON payments (sale_id);
CREATE INDEX idx_payments_status_expected ON payments (business_id, status, expected_settlement_date);
CREATE INDEX idx_allocations_payment ON settlement_allocations (payment_id);
CREATE INDEX idx_expenses_business_date ON expenses (business_id, expense_date);
CREATE INDEX idx_transfers_business_date ON transfers (business_id, transfer_date);
CREATE INDEX idx_journal_entries_business_date ON journal_entries (business_id, entry_date);
CREATE INDEX idx_journal_lines_entry ON journal_lines (journal_entry_id);
CREATE INDEX idx_journal_lines_account ON journal_lines (ledger_account_id);
CREATE INDEX idx_audit_logs_business_created ON audit_logs (business_id, created_at DESC);
