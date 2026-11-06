-- Reference data: the two plans the sign-up flow uses, and the specialty catalog. Runs with every deploy, through the
-- core migrate job. Every insert uses ON CONFLICT DO NOTHING, so it is safe on a database that already has these rows.
-- To change a row later, add a new migration. Editing this file does nothing for databases that have already run it.

-- The two plans.
--   Free: up to 2 doctors, no chatbot embed.
--   Pro:  no doctor limit, chatbot embed on, priceCents 3400 ($34.00).
-- The price is copied from Stripe into the DB. Changing the Pro price in Stripe does not change this row.
INSERT INTO "Plan" (id, code, name, "maxDoctors", "chatbotEmbed", "priceCents")
VALUES ('plan_free', 'free', 'Free', 2, false, 0), ('plan_pro', 'pro', 'Pro', NULL, true, 3400)
ON CONFLICT (code) DO NOTHING;

-- The specialty catalog. Doctors pick from these, and the patient site and the chat assistant only offer specialties listed here.
-- The slug is the URL-safe key, so conflicts are checked on slug.
INSERT INTO "Specialty" (id, name, slug)
VALUES ('spec_general_practice', 'General Practice', 'general-practice'),
       ('spec_gastroenterology', 'Gastroenterology', 'gastroenterology'),
       ('spec_cardiology', 'Cardiology', 'cardiology'),
       ('spec_dermatology', 'Dermatology', 'dermatology')
ON CONFLICT (slug) DO NOTHING;
