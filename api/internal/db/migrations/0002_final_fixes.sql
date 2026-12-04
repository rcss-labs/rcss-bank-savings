-- Final review fixes. Kept separate from 0001 because databases already applied it.

-- A payout, withdrawal or their reversal can carry zero cash when penalty and tax take the whole
-- amount (a matured plan of pure profit at 100% tax); the row still records the profit part.
ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_nonzero_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_nonzero_check
    CHECK (amount_agorot <> 0 OR kind IN ('interest', 'withdrawal', 'payout', 'reversal'));

-- A tax rate is a percentage in basis points. The ledger column stays nullable.
ALTER TABLE plan_types ADD CONSTRAINT plan_types_tax_rate_bp_range_check CHECK (tax_rate_bp BETWEEN 0 AND 10000);
ALTER TABLE plans ADD CONSTRAINT plans_tax_rate_bp_range_check CHECK (tax_rate_bp BETWEEN 0 AND 10000);
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_tax_rate_bp_range_check
    CHECK (tax_rate_bp IS NULL OR tax_rate_bp BETWEEN 0 AND 10000);
