-- =============================================================================================
-- DEV ONLY — local development fixtures loaded by `supabase start` / `supabase db reset`.
-- Never pushed to a cloud project (staging/production get reference data from migrations only).
-- Tests must not depend on this file: they create their own users, salons and neighborhoods.
-- No auth users here.
-- =============================================================================================

-- A few real neighborhoods so the salon-creation form can be tried locally. In staging and
-- production, neighborhoods are entered by admins once verified (docs/decisions.md R-13).
insert into public.neighborhoods (city_id, slug, name_fr, name_ar, name_en)
select c.id, v.slug, v.name_fr, v.name_ar, v.name_en
from (
  values
    ('casablanca', 'maarif', 'Maârif', 'المعاريف', 'Maarif'),
    ('casablanca', 'gauthier', 'Gauthier', 'غوتييه', 'Gauthier'),
    ('casablanca', 'ain-diab', 'Aïn Diab', 'عين الذئاب', 'Ain Diab'),
    ('casablanca', 'sidi-maarouf', 'Sidi Maârouf', 'سيدي معروف', 'Sidi Maarouf'),
    ('casablanca', 'hay-hassani', 'Hay Hassani', 'الحي الحسني', 'Hay Hassani'),
    ('casablanca', 'bourgogne', 'Bourgogne', 'بوركون', 'Bourgogne'),
    ('rabat', 'agdal', 'Agdal', 'أكدال', 'Agdal'),
    ('rabat', 'hassan', 'Hassan', 'حسان', 'Hassan'),
    ('rabat', 'souissi', 'Souissi', 'السويسي', 'Souissi'),
    ('rabat', 'hay-riad', 'Hay Riad', 'حي الرياض', 'Hay Riad')
) as v (city_slug, slug, name_fr, name_ar, name_en)
join public.cities c on c.slug = v.city_slug
on conflict (city_id, slug) do nothing;
