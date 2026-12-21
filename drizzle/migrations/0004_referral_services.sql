CREATE TABLE public.referral_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  service_type text NOT NULL CHECK (service_type IN ('campus_counseling', 'helpline', 'emergency', 'private_therapy')),
  city_or_campus text,
  phone text,
  whatsapp text,
  email text,
  booking_url text,
  opening_hours text,
  cost text CHECK (cost IN ('free', 'subsidized', 'paid')),
  languages text[] NOT NULL DEFAULT '{}',
  eligibility text NOT NULL DEFAULT 'public' CHECK (eligibility IN ('students', 'public', 'referral_required')),
  crisis_flag boolean NOT NULL DEFAULT false,
  last_verified date,
  notes text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.referral_services TO authenticated;
GRANT ALL ON public.referral_services TO service_role;

ALTER TABLE public.referral_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read active services"
  ON public.referral_services FOR SELECT TO authenticated
  USING (is_active);

CREATE TRIGGER referral_services_set_updated_at
  BEFORE UPDATE ON public.referral_services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.referral_services
  (name, service_type, city_or_campus, phone, whatsapp, email, opening_hours, cost, languages, eligibility, crisis_flag, last_verified, notes, sort_order)
VALUES
  ('Your university''s counselling centre', 'campus_counseling', 'Your campus', NULL, NULL, NULL, NULL, NULL, '{}', 'students', false, NULL,
   'Ask at the student affairs office or look on your university''s website for the counselling or student wellness centre. Many centres take appointments by email or in person.', 10),
  ('Rozan Counseling Helpline', 'helpline', 'Islamabad, calls from anywhere in Pakistan', '0304-111-1741', NULL, 'helpline@rozan.org', 'Monday to Friday, 9:30am to 5pm', 'free', '{Urdu,English}', 'public', false, DATE '2026-12-17',
   'Toll-free number: 0800-22-444. Counselling is also offered by email.', 20),
  ('Taskeen Helpline', 'helpline', 'Karachi, calls from anywhere in Pakistan', '0316-827-5336', '0316-827-5336', 'hello@taskeen.org', 'Monday to Saturday, 11am to 11pm', 'free', '{}', 'public', false, DATE '2026-12-17',
   'Free counselling by phone with a clinical psychologist.', 30),
  ('Umang Pakistan', 'helpline', 'Anywhere in Pakistan', '0311-7786264', NULL, NULL, 'Day and night, according to Umang', 'free', '{Urdu,English,"regional languages"}', 'public', true, DATE '2026-12-17',
   'Mental health and suicide prevention support. The World Health Organization lists this number as Pakistan''s suicide crisis contact.', 40),
  ('Rescue 1122', 'emergency', 'Anywhere in Pakistan', '1122', NULL, NULL, 'Day and night, every day', 'free', '{}', 'public', true, DATE '2026-12-17',
   'Emergency rescue and ambulance. Call when you or someone else is in immediate danger.', 1),
  ('JPMC Psychiatry Emergency', 'emergency', 'Karachi', NULL, NULL, NULL, 'Day and night, every day', NULL, '{}', 'public', true, NULL,
   'Jinnah Postgraduate Medical Centre, Rafiqui Shaheed Road, Karachi. Go to the emergency department in person.', 2);