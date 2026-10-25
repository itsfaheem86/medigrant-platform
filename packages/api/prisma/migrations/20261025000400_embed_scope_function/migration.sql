-- Embed widget check. Returns the hospital only when its key is valid, the hospital is active,
-- and its plan allows the embed. Subscription is not readable by the public role, so this
-- SECURITY DEFINER function returns only the three fields the widget needs.
CREATE OR REPLACE FUNCTION hospital_embed_scope(p_key text)
RETURNS TABLE (id text, name text, "allowedOrigins" text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT h.id, h.name, h."allowedOrigins"
  FROM "Hospital" h
  JOIN "Subscription" s ON s."hospitalId" = h.id
  JOIN "Plan" p ON p.id = s."planId"
  WHERE h."publicKey" = p_key
    AND h.status = 'active'
    AND p."chatbotEmbed" = true
    AND s.status IN ('active', 'past_due')
$$;

GRANT EXECUTE ON FUNCTION hospital_embed_scope(text) TO medigrant_app;
