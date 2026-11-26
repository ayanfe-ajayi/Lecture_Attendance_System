-- Retire the fixed registration code from earlier installations.
-- Apply once, then configure a private code using the owner-only setup file.
begin;
update private.lecturer_registration_access
set enabled = false,
    salt = gen_random_uuid()::text,
    code_hash = sha256(convert_to(gen_random_uuid()::text, 'UTF8'));
commit;
