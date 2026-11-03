INSERT INTO "Plan" (id, code, name, "maxDoctors", "chatbotEmbed", "priceCents")
VALUES ('plan_free', 'free', 'Free', 2, false, 0), ('plan_pro', 'pro', 'Pro', NULL, true, 3400)
ON CONFLICT (code) DO NOTHING;
