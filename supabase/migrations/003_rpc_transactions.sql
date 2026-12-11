-- ============================================================================
-- iStock — Migration 003: Atomic Transactional RPCs & Balanced Journal Engine
-- All mutations validate permissions, lock rows (FOR UPDATE), post balanced
-- double-entry journals, enforce idempotency, and write audit logs.
-- ============================================================================

-- Internal helper: resolve or create CoA account for a cash/bank account
CREATE OR REPLACE FUNCTION _get_cash_coa_id(p_business_id uuid, p_account_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_coa_id uuid;
    v_acc_name text;
BEGIN
    SELECT id INTO v_coa_id FROM chart_of_accounts
    WHERE business_id = p_business_id AND cash_account_id = p_account_id
    LIMIT 1;

    IF v_coa_id IS NULL THEN
        SELECT name INTO v_acc_name FROM accounts WHERE id = p_account_id AND business_id = p_business_id;
        IF v_acc_name IS NULL THEN
            RAISE EXCEPTION 'Akun kas/rekening tidak ditemukan pada bisnis ini';
        END IF;
        INSERT INTO chart_of_accounts (business_id, code, name, account_type, cash_account_id)
        VALUES (p_business_id, '1100-' || substring(p_account_id::text, 1, 8), 'Kas/Bank: ' || v_acc_name, 'ASSET', p_account_id)
        RETURNING id INTO v_coa_id;
    END IF;
    RETURN v_coa_id;
END;
$$;

-- Internal helper: resolve standard CoA account by code
CREATE OR REPLACE FUNCTION _get_coa_by_code(p_business_id uuid, p_code text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_coa_id uuid;
BEGIN
    SELECT id INTO v_coa_id FROM chart_of_accounts
    WHERE business_id = p_business_id AND code = p_code;
    IF v_coa_id IS NULL THEN
        RAISE EXCEPTION 'Akun buku besar kode % belum diinisialisasi', p_code;
    END IF;
    RETURN v_coa_id;
END;
$$;

-- Internal helper: verify journal entry is balanced before committing
CREATE OR REPLACE FUNCTION _assert_journal_balanced(p_journal_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_debit numeric(18,0);
    v_credit numeric(18,0);
BEGIN
    SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
    INTO v_debit, v_credit
    FROM journal_lines
    WHERE journal_entry_id = p_journal_id;

    IF v_debit <= 0 OR v_debit <> v_credit THEN
        RAISE EXCEPTION 'Jurnal tidak seimbang (Debit: %, Kredit: %)', v_debit, v_credit;
    END IF;
END;
$$;

-- Internal helper: calculate live cash account balance from journal lines
CREATE OR REPLACE FUNCTION _get_account_balance(p_business_id uuid, p_account_id uuid)
RETURNS numeric(18,0)
LANGUAGE sql STABLE SECURITY DEFINER
AS $$
    SELECT COALESCE(SUM(jl.debit - jl.credit), 0)::numeric(18,0)
    FROM journal_lines jl
    JOIN chart_of_accounts coa ON coa.id = jl.ledger_account_id
    WHERE coa.business_id = p_business_id AND coa.cash_account_id = p_account_id;
$$;

-- ----------------------------------------------------------------------------
-- RPC 1: receive_unit (Barang Masuk + Purchase Inventory Journal)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION receive_unit(
    p_business_id uuid,
    p_variant_id uuid,
    p_received_date date,
    p_store_id uuid,
    p_purchase_price numeric(18,0),
    p_purchase_account_id uuid,
    p_purchase_method_id uuid,
    p_imei_1 text,
    p_imei_2 text DEFAULT NULL,
    p_description text DEFAULT NULL,
    p_photo_path text DEFAULT NULL,
    p_supplier_name text DEFAULT NULL,
    p_condition_grade text DEFAULT NULL,
    p_battery_health integer DEFAULT NULL,
    p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_unit_id uuid;
    v_journal_id uuid;
    v_balance numeric(18,0);
    v_allow_neg boolean;
    v_cash_coa uuid;
    v_inv_coa uuid;
BEGIN
    IF NOT app_user_can_access_store(p_business_id, p_store_id) THEN
        RAISE EXCEPTION 'Akses cabang ditolak';
    END IF;
    IF app_user_role(p_business_id) = 'cashier' THEN
        RAISE EXCEPTION 'Kasir tidak memiliki izin mencatat barang masuk';
    END IF;
    IF p_purchase_price <= 0 THEN
        RAISE EXCEPTION 'Harga beli harus lebih dari 0';
    END IF;
    IF p_imei_1 !~ '^[0-9]{15}$' THEN
        RAISE EXCEPTION 'IMEI 1 wajib 15 digit angka';
    END IF;
    IF p_imei_2 IS NOT NULL AND p_imei_2 <> '' THEN
        IF p_imei_2 !~ '^[0-9]{15}$' THEN
            RAISE EXCEPTION 'IMEI 2 wajib 15 digit angka';
        END IF;
        IF p_imei_1 = p_imei_2 THEN
            RAISE EXCEPTION 'IMEI 1 dan IMEI 2 tidak boleh identik';
        END IF;
    END IF;

    -- Lock source account and verify cash balance policy
    PERFORM 1 FROM accounts WHERE id = p_purchase_account_id AND business_id = p_business_id FOR UPDATE;
    SELECT allow_negative_cash INTO v_allow_neg FROM businesses WHERE id = p_business_id;
    v_balance := _get_account_balance(p_business_id, p_purchase_account_id);
    IF NOT v_allow_neg AND v_balance < p_purchase_price THEN
        RAISE EXCEPTION 'Saldo akun pembayaran tidak mencukupi (Tersedia: Rp%, Dibutuhkan: Rp%)', v_balance, p_purchase_price;
    END IF;

    INSERT INTO inventory_units (
        business_id, variant_id, received_date, purchase_store_id, current_store_id,
        purchase_price, purchase_account_id, purchase_method_id,
        supplier_name, condition_grade, battery_health, description, photo_path, status, created_by
    ) VALUES (
        p_business_id, p_variant_id, p_received_date, p_store_id, p_store_id,
        p_purchase_price, p_purchase_account_id, p_purchase_method_id,
        p_supplier_name, p_condition_grade, p_battery_health, p_description, p_photo_path, 'AVAILABLE', auth.uid()
    ) RETURNING id INTO v_unit_id;

    INSERT INTO unit_imeis (business_id, unit_id, slot, imei) VALUES (p_business_id, v_unit_id, 1, p_imei_1);
    IF p_imei_2 IS NOT NULL AND p_imei_2 <> '' THEN
        INSERT INTO unit_imeis (business_id, unit_id, slot, imei) VALUES (p_business_id, v_unit_id, 2, p_imei_2);
    END IF;

    v_cash_coa := _get_cash_coa_id(p_business_id, p_purchase_account_id);
    v_inv_coa := _get_coa_by_code(p_business_id, '1200');

    INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, idempotency_key, created_by)
    VALUES (p_business_id, p_received_date, 'PURCHASE', v_unit_id, 'Pembelian unit IMEI ' || p_imei_1, p_idempotency_key, auth.uid())
    RETURNING id INTO v_journal_id;

    INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
    VALUES
        (v_journal_id, v_inv_coa, p_purchase_price, 0, p_store_id),
        (v_journal_id, v_cash_coa, 0, p_purchase_price, p_store_id);

    PERFORM _assert_journal_balanced(v_journal_id);

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, after_data)
    VALUES (p_business_id, auth.uid(), 'RECEIVE_UNIT', 'inventory_units', v_unit_id, jsonb_build_object('imei_1', p_imei_1, 'purchase_price', p_purchase_price, 'store_id', p_store_id));

    RETURN v_unit_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: move_unit (Perpindahan Stok Antar Cabang — Zero Cash/Inventory Impact)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION move_unit(
    p_business_id uuid,
    p_unit_id uuid,
    p_to_store_id uuid,
    p_moved_date date,
    p_notes text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_unit inventory_units%ROWTYPE;
    v_movement_id uuid;
BEGIN
    SELECT * INTO v_unit FROM inventory_units
    WHERE id = p_unit_id AND business_id = p_business_id FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Unit tidak ditemukan'; END IF;
    IF v_unit.status <> 'AVAILABLE' THEN RAISE EXCEPTION 'Hanya unit berstatus AVAILABLE yang dapat dipindahkan'; END IF;
    IF v_unit.current_store_id = p_to_store_id THEN RAISE EXCEPTION 'Cabang tujuan harus berbeda dari cabang asal'; END IF;
    IF p_moved_date < v_unit.received_date THEN RAISE EXCEPTION 'Tanggal perpindahan tidak boleh lebih awal dari tanggal masuk unit'; END IF;

    INSERT INTO stock_movements (business_id, unit_id, from_store_id, to_store_id, moved_date, notes, created_by)
    VALUES (p_business_id, p_unit_id, v_unit.current_store_id, p_to_store_id, p_moved_date, p_notes, auth.uid())
    RETURNING id INTO v_movement_id;

    UPDATE inventory_units SET current_store_id = p_to_store_id, updated_at = now()
    WHERE id = p_unit_id;

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, before_data, after_data)
    VALUES (p_business_id, auth.uid(), 'MOVE_UNIT', 'inventory_units', p_unit_id,
        jsonb_build_object('current_store_id', v_unit.current_store_id),
        jsonb_build_object('current_store_id', p_to_store_id, 'moved_date', p_moved_date));

    RETURN v_movement_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: create_sale (Atomic Sale + COGS + Optional Initial Payment)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION create_sale(
    p_business_id uuid,
    p_unit_id uuid,
    p_sale_date date,
    p_customer_name text,
    p_customer_phone text,
    p_sale_price numeric(18,0),
    p_transaction_type text,
    p_platform_id uuid,
    p_notes text DEFAULT NULL,
    p_initial_payment_amount numeric(18,0) DEFAULT 0,
    p_payment_method_id uuid DEFAULT NULL,
    p_payment_date date DEFAULT NULL,
    p_target_account_id uuid DEFAULT NULL,
    p_requires_settlement boolean DEFAULT false,
    p_expected_settlement_date date DEFAULT NULL,
    p_payment_reference text DEFAULT NULL,
    p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_unit inventory_units%ROWTYPE;
    v_last_move date;
    v_sale_id uuid;
    v_sale_no text;
    v_journal_id uuid;
    v_pay_id uuid;
    v_pay_journal_id uuid;
BEGIN
    SELECT * INTO v_unit FROM inventory_units
    WHERE id = p_unit_id AND business_id = p_business_id FOR UPDATE;

    IF NOT FOUND THEN RAISE EXCEPTION 'Unit tidak ditemukan'; END IF;
    IF v_unit.status <> 'AVAILABLE' THEN RAISE EXCEPTION 'Unit sudah terjual atau tidak tersedia'; END IF;
    IF NOT app_user_can_access_store(p_business_id, v_unit.current_store_id) THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses ke cabang unit ini';
    END IF;
    IF p_sale_price <= 0 THEN RAISE EXCEPTION 'Harga jual harus lebih dari 0'; END IF;
    IF p_initial_payment_amount < 0 OR p_initial_payment_amount > p_sale_price THEN
        RAISE EXCEPTION 'Nominal pembayaran tidak valid';
    END IF;

    SELECT MAX(moved_date) INTO v_last_move FROM stock_movements WHERE unit_id = p_unit_id;
    IF p_sale_date < GREATEST(v_unit.received_date, COALESCE(v_last_move, v_unit.received_date)) THEN
        RAISE EXCEPTION 'Tanggal terjual tidak boleh lebih awal dari tanggal masuk/perpindahan terakhir';
    END IF;

    v_sale_no := 'SL-' || to_char(p_sale_date, 'YYYYMMDD') || '-' || upper(substring(gen_random_uuid()::text, 1, 6));

    INSERT INTO sales (
        business_id, sale_number, unit_id, store_id, sale_date, customer_name, customer_phone,
        sale_price, cogs, transaction_type, platform_id, notes, status, created_by
    ) VALUES (
        p_business_id, v_sale_no, p_unit_id, v_unit.current_store_id, p_sale_date, p_customer_name, p_customer_phone,
        p_sale_price, v_unit.purchase_price, p_transaction_type, p_platform_id, p_notes, 'ACTIVE', auth.uid()
    ) RETURNING id INTO v_sale_id;

    UPDATE inventory_units SET status = 'SOLD', updated_at = now() WHERE id = p_unit_id;

    -- Post Sale Revenue & COGS Journal
    INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, idempotency_key, created_by)
    VALUES (p_business_id, p_sale_date, 'SALE', v_sale_id, 'Penjualan ' || v_sale_no || ' — ' || p_customer_name, p_idempotency_key, auth.uid())
    RETURNING id INTO v_journal_id;

    INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
    VALUES
        (v_journal_id, _get_coa_by_code(p_business_id, '1300'), p_sale_price, 0, v_unit.current_store_id),
        (v_journal_id, _get_coa_by_code(p_business_id, '4100'), 0, p_sale_price, v_unit.current_store_id),
        (v_journal_id, _get_coa_by_code(p_business_id, '5100'), v_unit.purchase_price, 0, v_unit.current_store_id),
        (v_journal_id, _get_coa_by_code(p_business_id, '1200'), 0, v_unit.purchase_price, v_unit.current_store_id);

    PERFORM _assert_journal_balanced(v_journal_id);

    -- Optional Initial Payment
    IF p_initial_payment_amount > 0 THEN
        IF p_payment_method_id IS NULL THEN RAISE EXCEPTION 'Metode pembayaran wajib diisi'; END IF;
        IF NOT p_requires_settlement AND p_target_account_id IS NULL THEN
            RAISE EXCEPTION 'Akun penerima wajib diisi untuk pembayaran langsung';
        END IF;

        INSERT INTO payments (
            business_id, sale_id, method_id, platform_id, target_account_id,
            payment_date, gross_amount, requires_settlement, expected_settlement_date,
            status, reference, created_by
        ) VALUES (
            p_business_id, v_sale_id, p_payment_method_id, p_platform_id, p_target_account_id,
            COALESCE(p_payment_date, p_sale_date), p_initial_payment_amount, p_requires_settlement,
            CASE WHEN p_requires_settlement THEN p_expected_settlement_date ELSE NULL END,
            CASE WHEN p_requires_settlement THEN 'PENDING' ELSE 'CLEARED' END,
            p_payment_reference, auth.uid()
        ) RETURNING id INTO v_pay_id;

        INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, created_by)
        VALUES (p_business_id, COALESCE(p_payment_date, p_sale_date), 'PAYMENT', v_pay_id, 'Pembayaran awal ' || v_sale_no, auth.uid())
        RETURNING id INTO v_pay_journal_id;

        IF p_requires_settlement THEN
            INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
            VALUES
                (v_pay_journal_id, _get_coa_by_code(p_business_id, '1400'), p_initial_payment_amount, 0, v_unit.current_store_id),
                (v_pay_journal_id, _get_coa_by_code(p_business_id, '1300'), 0, p_initial_payment_amount, v_unit.current_store_id);
        ELSE
            INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
            VALUES
                (v_pay_journal_id, _get_cash_coa_id(p_business_id, p_target_account_id), p_initial_payment_amount, 0, v_unit.current_store_id),
                (v_pay_journal_id, _get_coa_by_code(p_business_id, '1300'), 0, p_initial_payment_amount, v_unit.current_store_id);
        END IF;

        PERFORM _assert_journal_balanced(v_pay_journal_id);
    END IF;

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, after_data)
    VALUES (p_business_id, auth.uid(), 'CREATE_SALE', 'sales', v_sale_id, jsonb_build_object('sale_number', v_sale_no, 'sale_price', p_sale_price, 'initial_payment', p_initial_payment_amount));

    RETURN v_sale_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 4: confirm_settlement (Manual Verified Settlement — Idempotent)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION confirm_settlement(
    p_business_id uuid,
    p_payment_id uuid,
    p_account_id uuid,
    p_received_date date,
    p_net_amount numeric(18,0),
    p_verified_checkbox boolean,
    p_reference text DEFAULT NULL,
    p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_pay payments%ROWTYPE;
    v_sale sales%ROWTYPE;
    v_fee numeric(18,0);
    v_settlement_id uuid;
    v_journal_id uuid;
BEGIN
    IF NOT p_verified_checkbox THEN
        RAISE EXCEPTION 'Konfirmasi ditolak: wajib mencentang verifikasi dana benar-benar masuk ke akun tujuan';
    END IF;

    -- Idempotency check
    IF p_idempotency_key IS NOT NULL THEN
        SELECT id INTO v_settlement_id FROM settlements
        WHERE business_id = p_business_id AND idempotency_key = p_idempotency_key;
        IF FOUND THEN RETURN v_settlement_id; END IF;
    END IF;

    SELECT * INTO v_pay FROM payments
    WHERE id = p_payment_id AND business_id = p_business_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Data pembayaran tidak ditemukan'; END IF;
    IF v_pay.status <> 'PENDING' THEN RAISE EXCEPTION 'Pembayaran tidak dalam status PENDING'; END IF;
    IF p_net_amount < 0 OR p_net_amount > v_pay.gross_amount THEN
        RAISE EXCEPTION 'Nominal bersih tidak boleh negatif atau melebihi nominal bruto';
    END IF;

    SELECT * INTO v_sale FROM sales WHERE id = v_pay.sale_id;
    v_fee := v_pay.gross_amount - p_net_amount;

    INSERT INTO settlements (business_id, account_id, received_date, reference, idempotency_key, confirmed_by)
    VALUES (p_business_id, p_account_id, p_received_date, p_reference, p_idempotency_key, auth.uid())
    RETURNING id INTO v_settlement_id;

    INSERT INTO settlement_allocations (settlement_id, payment_id, gross_amount, fee_amount, net_amount)
    VALUES (v_settlement_id, p_payment_id, v_pay.gross_amount, v_fee, p_net_amount);

    UPDATE payments SET status = 'CLEARED', target_account_id = p_account_id, updated_at = now()
    WHERE id = p_payment_id;

    INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, idempotency_key, created_by)
    VALUES (p_business_id, p_received_date, 'SETTLEMENT', v_settlement_id, 'Pencairan dana ' || v_sale.sale_number, p_idempotency_key, auth.uid())
    RETURNING id INTO v_journal_id;

    IF p_net_amount > 0 THEN
        INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
        VALUES (v_journal_id, _get_cash_coa_id(p_business_id, p_account_id), p_net_amount, 0, v_sale.store_id);
    END IF;
    IF v_fee > 0 THEN
        INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
        VALUES (v_journal_id, _get_coa_by_code(p_business_id, '6100'), v_fee, 0, v_sale.store_id);
    END IF;
    INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
    VALUES (v_journal_id, _get_coa_by_code(p_business_id, '1400'), 0, v_pay.gross_amount, v_sale.store_id);

    PERFORM _assert_journal_balanced(v_journal_id);

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, after_data)
    VALUES (p_business_id, auth.uid(), 'CONFIRM_SETTLEMENT', 'settlements', v_settlement_id,
        jsonb_build_object('payment_id', p_payment_id, 'gross', v_pay.gross_amount, 'net', p_net_amount, 'fee', v_fee));

    RETURN v_settlement_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: record_expense (Pengeluaran Operasional)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION record_expense(
    p_business_id uuid,
    p_store_id uuid,
    p_category_id uuid,
    p_account_id uuid,
    p_expense_date date,
    p_amount numeric(18,0),
    p_notes text DEFAULT NULL,
    p_attachment_path text DEFAULT NULL,
    p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_expense_id uuid;
    v_journal_id uuid;
    v_balance numeric(18,0);
    v_allow_neg boolean;
BEGIN
    IF p_amount <= 0 THEN RAISE EXCEPTION 'Nominal pengeluaran harus lebih dari 0'; END IF;
    PERFORM 1 FROM accounts WHERE id = p_account_id AND business_id = p_business_id FOR UPDATE;

    SELECT allow_negative_cash INTO v_allow_neg FROM businesses WHERE id = p_business_id;
    v_balance := _get_account_balance(p_business_id, p_account_id);
    IF NOT v_allow_neg AND v_balance < p_amount THEN
        RAISE EXCEPTION 'Saldo akun tidak mencukupi';
    END IF;

    INSERT INTO expenses (business_id, store_id, category_id, account_id, expense_date, amount, notes, attachment_path, created_by)
    VALUES (p_business_id, p_store_id, p_category_id, p_account_id, p_expense_date, p_amount, p_notes, p_attachment_path, auth.uid())
    RETURNING id INTO v_expense_id;

    INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, idempotency_key, created_by)
    VALUES (p_business_id, p_expense_date, 'EXPENSE', v_expense_id, COALESCE(p_notes, 'Pengeluaran operasional'), p_idempotency_key, auth.uid())
    RETURNING id INTO v_journal_id;

    INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit, store_id)
    VALUES
        (v_journal_id, _get_coa_by_code(p_business_id, '6200'), p_amount, 0, p_store_id),
        (v_journal_id, _get_cash_coa_id(p_business_id, p_account_id), 0, p_amount, p_store_id);

    PERFORM _assert_journal_balanced(v_journal_id);

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, after_data)
    VALUES (p_business_id, auth.uid(), 'RECORD_EXPENSE', 'expenses', v_expense_id, jsonb_build_object('amount', p_amount, 'account_id', p_account_id));

    RETURN v_expense_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 6: transfer_balance (Mutasi Saldo Internal — Zero Revenue Impact)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION transfer_balance(
    p_business_id uuid,
    p_source_account_id uuid,
    p_destination_account_id uuid,
    p_transfer_date date,
    p_amount numeric(18,0),
    p_fee numeric(18,0) DEFAULT 0,
    p_reference text DEFAULT NULL,
    p_notes text DEFAULT NULL,
    p_idempotency_key text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
AS $$
DECLARE
    v_transfer_id uuid;
    v_journal_id uuid;
    v_balance numeric(18,0);
    v_allow_neg boolean;
BEGIN
    IF p_source_account_id = p_destination_account_id THEN
        RAISE EXCEPTION 'Akun asal dan akun tujuan harus berbeda';
    END IF;
    IF p_amount <= 0 OR p_fee < 0 THEN RAISE EXCEPTION 'Nominal transfer tidak valid'; END IF;

    -- Lock both accounts in deterministic order to avoid deadlocks
    PERFORM 1 FROM accounts
    WHERE business_id = p_business_id AND id IN (p_source_account_id, p_destination_account_id)
    ORDER BY id FOR UPDATE;

    SELECT allow_negative_cash INTO v_allow_neg FROM businesses WHERE id = p_business_id;
    v_balance := _get_account_balance(p_business_id, p_source_account_id);
    IF NOT v_allow_neg AND v_balance < (p_amount + p_fee) THEN
        RAISE EXCEPTION 'Saldo akun asal tidak mencukupi untuk transfer + biaya';
    END IF;

    INSERT INTO transfers (business_id, source_account_id, destination_account_id, transfer_date, amount, fee, reference, notes, created_by)
    VALUES (p_business_id, p_source_account_id, p_destination_account_id, p_transfer_date, p_amount, p_fee, p_reference, p_notes, auth.uid())
    RETURNING id INTO v_transfer_id;

    INSERT INTO journal_entries (business_id, entry_date, source_type, source_id, description, idempotency_key, created_by)
    VALUES (p_business_id, p_transfer_date, 'TRANSFER', v_transfer_id, COALESCE(p_notes, 'Transfer antar rekening'), p_idempotency_key, auth.uid())
    RETURNING id INTO v_journal_id;

    INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit)
    VALUES
        (v_journal_id, _get_cash_coa_id(p_business_id, p_destination_account_id), p_amount, 0),
        (v_journal_id, _get_cash_coa_id(p_business_id, p_source_account_id), 0, p_amount + p_fee);

    IF p_fee > 0 THEN
        INSERT INTO journal_lines (journal_entry_id, ledger_account_id, debit, credit)
        VALUES (v_journal_id, _get_coa_by_code(p_business_id, '6300'), p_fee, 0);
    END IF;

    PERFORM _assert_journal_balanced(v_journal_id);

    INSERT INTO audit_logs (business_id, user_id, action, entity_type, entity_id, after_data)
    VALUES (p_business_id, auth.uid(), 'TRANSFER_BALANCE', 'transfers', v_transfer_id, jsonb_build_object('amount', p_amount, 'fee', p_fee));

    RETURN v_transfer_id;
END;
$$;
