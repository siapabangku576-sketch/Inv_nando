-- ============================================================================
-- iStock — GEMBOK ANTI-WIPE LEVEL DATABASE POSTGRESQL (1x Paste di SQL Editor)
-- Aman dijalankan kapan saja: TIDAK menghapus atau mengubah data yang sudah ada!
-- Melindungi database agar device baru / tab lama / cache kosong MUSTAHIL
-- menimpa atau menghapus data utama di Supabase.
-- ============================================================================

-- 1. Kunci RLS istock_cloud_state agar browser HANYA boleh baca (SELECT).
--    Semua simpan/ubah/hapus WAJIB lewat server Worker (/api/supabase/sync-push)
--    yang punya 6 gembok keamanan + auto-backup otomatis.
ALTER TABLE public.istock_cloud_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated full access istock_cloud_state" ON public.istock_cloud_state;
DROP POLICY IF EXISTS "Authenticated read only istock_cloud_state" ON public.istock_cloud_state;
CREATE POLICY "Authenticated read only istock_cloud_state"
  ON public.istock_cloud_state
  FOR SELECT
  TO authenticated
  USING (workspace_key NOT LIKE '__%');

-- 2. Trigger PostgreSQL Anti-Wipe langsung di mesin database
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
