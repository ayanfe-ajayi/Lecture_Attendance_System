-- Owner-only: paste into Supabase SQL Editor, replace the placeholder there,
-- and run after ALL migrations. Never save your chosen code in this repository.
begin;
do $$
declare
  new_code text := 'REPLACE_IN_SQL_EDITOR';
  new_salt text := gen_random_uuid()::text;
begin
  if new_code !~ '^[0-9]{6}$' then
    raise exception 'Set a private six-digit code in SQL Editor before running.';
  end if;
  update private.lecturer_registration_access
  set salt = new_salt,
      code_hash = sha256(convert_to(new_salt || new_code, 'UTF8')),
      enabled = true;
  if not found then
    raise exception 'Apply the lecturer registration migrations first.';
  end if;
end;
$$;
commit;
