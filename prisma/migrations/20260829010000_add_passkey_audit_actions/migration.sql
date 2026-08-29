-- New audit actions for passkey (WebAuthn) credential management.
ALTER TYPE "AuditAction" ADD VALUE 'PASSKEY_REGISTERED';
ALTER TYPE "AuditAction" ADD VALUE 'PASSKEY_REMOVED';
