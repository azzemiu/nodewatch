-- A separate migration, because PostgreSQL cannot use a new enum value in the transaction that
-- adds it. Existing memberships keep their role.
ALTER TYPE "Role" ADD VALUE 'OWNER' BEFORE 'ADMIN';
