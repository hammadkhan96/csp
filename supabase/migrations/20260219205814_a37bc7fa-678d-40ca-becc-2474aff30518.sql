
-- 1. Add new product_module enum values
ALTER TYPE public.product_module ADD VALUE IF NOT EXISTS 'Idenfo Direct';

-- 2. Region: We'll store it as a TEXT field (comma-separated or single value) since 
-- the new regions don't match the old enum values.
-- First change region column to text to support free-form multi-select values.
ALTER TABLE public.requests ALTER COLUMN region TYPE text USING region::text;

-- 3. Drop old region enum (can't drop if still referenced, so we do it after column change)
-- Note: The enum type may still exist but the column no longer uses it.
-- We'll leave the enum in place and just use text for the column going forward.

-- 4. Remove due_date column (soft remove - set to nullable and we stop using it)
-- Due date is already nullable, we just stop populating it from UI.
-- No schema change needed for removal from UI.

-- 5. Add 'Idenfo Direct' as a valid product_module - already done above via ADD VALUE
