-- Member alerts (Avisos do Diretório): birth date, marital status and membership status (Situação) on members.
-- The app compares the birth date + marital status with the member's class (category) and suggests promotions,
-- and suggests a Situação change (e.g. Candidato a Batismo). See src/lib/memberAlerts.js.
--
-- Values are stable codes; the app shows them in PT / EN:
--   marital_status:    single | married | widowed | divorced
--   membership_status: member | unbaptized_member | visitor | frequent_visitor | assisted | baptism_candidate
-- All three stay NULL until someone fills them (the "Dados cadastrais incompletos" alert lists who is missing them).
-- `members` already has its browser grants, so nothing else changes.

ALTER TABLE members ADD COLUMN IF NOT EXISTS birth_date date;
ALTER TABLE members ADD COLUMN IF NOT EXISTS marital_status text;
ALTER TABLE members ADD COLUMN IF NOT EXISTS membership_status text;

ALTER TABLE members DROP CONSTRAINT IF EXISTS members_birth_date_check;
ALTER TABLE members ADD CONSTRAINT members_birth_date_check
  CHECK (birth_date IS NULL OR birth_date >= DATE '1900-01-01');  -- "not in the future" is checked in the app

ALTER TABLE members DROP CONSTRAINT IF EXISTS members_marital_status_check;
ALTER TABLE members ADD CONSTRAINT members_marital_status_check
  CHECK (marital_status IS NULL OR marital_status IN ('single', 'married', 'widowed', 'divorced'));

ALTER TABLE members DROP CONSTRAINT IF EXISTS members_membership_status_check;
ALTER TABLE members ADD CONSTRAINT members_membership_status_check
  CHECK (membership_status IS NULL OR membership_status IN
    ('member', 'unbaptized_member', 'visitor', 'frequent_visitor', 'assisted', 'baptism_candidate'));

-- Months of the year when classes are promoted (1–12). Default: March and August. Admins change them in
-- Configurações › Listas; the class alert measures each child's age at the latest of these months.
ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS class_promotion_months integer[] NOT NULL DEFAULT '{3,8}';
ALTER TABLE app_settings DROP CONSTRAINT IF EXISTS app_settings_class_promotion_months_check;
ALTER TABLE app_settings ADD CONSTRAINT app_settings_class_promotion_months_check
  CHECK (cardinality(class_promotion_months) BETWEEN 1 AND 12
         AND class_promotion_months <@ ARRAY[1,2,3,4,5,6,7,8,9,10,11,12]);

NOTIFY pgrst, 'reload schema';
