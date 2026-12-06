-- Product scope (owner decision, 2026-12-06): Salonix covers hair (salons, barbers) and beauty
-- (face care, makeup, eyebrows, nails, waxing, henna) — not spa, hammam or massage.
-- The categories are deactivated, not deleted: existing rows keep their links, and search,
-- create_salon and the filters already ignore inactive categories. Reversible by reactivating.

update public.salon_categories
set is_active = false
where slug = 'spa-hammam';

update public.service_categories
set is_active = false
where slug in ('hammam', 'massage');
