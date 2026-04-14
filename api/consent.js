"use strict";

const ALLOWED_METHOD = "POST";

function getClientIp(req) {
  const forwardedFor = req.headers["x-forwarded-for"];

  if (typeof forwardedFor === "string" && forwardedFor.trim()) {
    return forwardedFor.split(",")[0].trim();
  }

  return req.socket?.remoteAddress || null;
}

module.exports = async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== ALLOWED_METHOD) {
    res.setHeader("Allow", ALLOWED_METHOD);
    res.status(405).end(JSON.stringify({ ok: false, error: "method_not_allowed" }));
    return;
  }

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});

  const event = {
    consent_id: body.consent_id || null,
    created_at: body.created_at || null,
    target: body.target || null,
    pd_consent: Boolean(body.pd_consent),
    ads_consent: Boolean(body.ads_consent),
    privacy_version: body.privacy_version || null,
    consent_version: body.consent_version || null,
    ads_consent_version: body.ads_consent_version || null,
    cookies_version: body.cookies_version || null,
    session_id: body.session_id || null,
    user_agent: body.user_agent || req.headers["user-agent"] || null,
    referrer: body.referrer || null,
    ip_address: getClientIp(req)
  };

  const hasRequiredFields = Boolean(
    event.consent_id &&
    event.created_at &&
    event.target &&
    event.privacy_version &&
    event.consent_version &&
    event.ads_consent_version &&
    event.cookies_version &&
    event.session_id
  );

  if (!hasRequiredFields) {
    res.status(400).end(JSON.stringify({ ok: false, error: "invalid_payload" }));
    return;
  }

  res.status(202).end(JSON.stringify({
    ok: true,
    received: true,
    consent_id: event.consent_id,
    created_at: event.created_at,
    target: event.target
  }));
};
