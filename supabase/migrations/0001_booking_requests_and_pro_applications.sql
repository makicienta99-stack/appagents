-- CleanConnect MVP schema.
-- The browser uses ONLY the project URL + publishable key (role "anon").
-- RLS is enabled on every table. Anonymous visitors may INSERT a request,
-- but can never read, update or delete anything. Staff read rows in the
-- Supabase dashboard (or later through a Netlify Function with the secret key).

-- ---------- booking_requests ----------
create table public.booking_requests (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  status          text not null default 'new'
                  check (status in ('new','contacted','confirmed','completed','cancelled')),
  service         text not null check (service in ('standard','deep','move_out','str_turnover')),
  bedrooms        smallint not null check (bedrooms between 1 and 10),
  baths           smallint not null check (baths between 1 and 10),
  frequency       text not null default 'once' check (frequency in ('once','monthly','biweekly','weekly')),
  add_ons         text[] not null default '{}'
                  check (add_ons <@ array['oven','fridge','windows','laundry','balcony','pet_hair']::text[]),
  same_day        boolean not null default false,
  zip             text not null check (zip ~ '^33[0-4][0-9]{2}$'),
  preferred_date  date not null,
  preferred_time  text not null check (preferred_time in ('morning','afternoon','evening')),
  -- Estimate shown to the customer. Informational only: the real price is
  -- recomputed on the server before any payment.
  estimate_cents  integer check (estimate_cents between 0 and 500000),
  name            text not null check (char_length(name) between 1 and 100),
  phone           text not null check (phone ~ '^[0-9]{10}$'),
  email           text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  language        text not null default 'en' check (language in ('en','es')),
  notes           text check (char_length(notes) <= 1000)
);

alter table public.booking_requests enable row level security;

revoke all on public.booking_requests from anon, authenticated;
grant insert (service, bedrooms, baths, frequency, add_ons, same_day, zip,
              preferred_date, preferred_time, estimate_cents, name, phone,
              email, language, notes)
  on public.booking_requests to anon, authenticated;

create policy "anyone can submit a booking request"
  on public.booking_requests
  for insert
  to anon, authenticated
  with check (status = 'new');
-- No select/update/delete policies: requests are write-only from the browser.

create index booking_requests_created_at_idx on public.booking_requests (created_at desc);
create index booking_requests_status_idx on public.booking_requests (status);

-- ---------- pro_applications ----------
create table public.pro_applications (
  id                uuid primary key default gen_random_uuid(),
  created_at        timestamptz not null default now(),
  status            text not null default 'new'
                    check (status in ('new','screening','approved','rejected')),
  name              text not null check (char_length(name) between 1 and 100),
  phone             text not null check (phone ~ '^[0-9]{10}$'),
  email             text not null check (char_length(email) <= 200 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  zip               text not null check (zip ~ '^33[0-4][0-9]{2}$'),
  experience_years  smallint not null default 0 check (experience_years between 0 and 60),
  languages         text[] not null default '{}'
                    check (languages <@ array['en','es','ht','pt']::text[]),
  has_insurance     boolean not null default false
);

alter table public.pro_applications enable row level security;

revoke all on public.pro_applications from anon, authenticated;
grant insert (name, phone, email, zip, experience_years, languages, has_insurance)
  on public.pro_applications to anon, authenticated;

create policy "anyone can apply to be a pro"
  on public.pro_applications
  for insert
  to anon, authenticated
  with check (status = 'new');

create index pro_applications_created_at_idx on public.pro_applications (created_at desc);
