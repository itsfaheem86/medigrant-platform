INSERT INTO "Plan" (id, code, name, "maxDoctors", "chatbotEmbed", "priceCents")
VALUES ('plan_free', 'free', 'Free', 2, false, 0), ('plan_pro', 'pro', 'Pro', NULL, true, 3400)
ON CONFLICT (code) DO NOTHING;

-- The specialty catalog. Doctors pick from these, and the patient site and the chat assistant only offer specialties listed here.
INSERT INTO "Specialty" (id, name, slug)
VALUES ('spec_general_practice', 'General Practice', 'general-practice'),
       ('spec_gastroenterology', 'Gastroenterology', 'gastroenterology'),
       ('spec_cardiology', 'Cardiology', 'cardiology'),
       ('spec_dermatology', 'Dermatology', 'dermatology')
ON CONFLICT (slug) DO NOTHING;
