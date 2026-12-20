-- meBall v7: Allow Step 2 in step_ledger tier constraint
ALTER TABLE public.step_ledger
  DROP CONSTRAINT IF EXISTS step_ledger_tier_check;

ALTER TABLE public.step_ledger
  ADD CONSTRAINT step_ledger_tier_check CHECK (tier IN (2, 3, 4, 5));
