CREATE TRIGGER contracts_update BEFORE UPDATE ON contracts
BEGIN SELECT RAISE(ABORT, 'El contrato es inmutable'); END;
CREATE TRIGGER contracts_delete BEFORE DELETE ON contracts
BEGIN SELECT RAISE(ABORT, 'El contrato es inmutable'); END;
CREATE TRIGGER subscriptions_update BEFORE UPDATE ON subscriptions
BEGIN SELECT RAISE(ABORT, 'Las condiciones de alta son inmutables'); END;
CREATE TRIGGER subscriptions_delete BEFORE DELETE ON subscriptions
BEGIN SELECT RAISE(ABORT, 'Las condiciones de alta son inmutables'); END;
CREATE TRIGGER ledger_update BEFORE UPDATE ON ledger
BEGIN SELECT RAISE(ABORT, 'El libro de movimientos es inmutable'); END;
CREATE TRIGGER ledger_delete BEFORE DELETE ON ledger
BEGIN SELECT RAISE(ABORT, 'El libro de movimientos es inmutable'); END;
CREATE TRIGGER audit_update BEFORE UPDATE ON audit
BEGIN SELECT RAISE(ABORT, 'La auditoría es inmutable'); END;
CREATE TRIGGER audit_delete BEFORE DELETE ON audit
BEGIN SELECT RAISE(ABORT, 'La auditoría es inmutable'); END;
CREATE TRIGGER quotes_immutable BEFORE UPDATE ON quotes
WHEN EXISTS (SELECT 1 FROM contracts WHERE job_id = OLD.job_id AND quote_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'El presupuesto contratado es inmutable'); END;
