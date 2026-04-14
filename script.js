document.addEventListener("DOMContentLoaded", () => {
  const revealItems = document.querySelectorAll(".reveal");
  const consentModal = document.getElementById("consent-modal");
  const consentContinue = document.getElementById("consent-continue");
  const personalDataCheckbox = document.getElementById("consent-personal-data");
  const adsCheckbox = document.getElementById("consent-ads");
  const consentTriggers = document.querySelectorAll(".js-consent-trigger");
  const closeButtons = consentModal ? consentModal.querySelectorAll("[data-modal-close]") : [];
  const consentKey = "rafil-consent-record";
  const sessionKey = "rafil-session-id";
  const consentApiUrl = window.CONSENT_API_URL || "/api/consent";
  const versions = {
    privacy: window.PRIVACY_VERSION || "2026-04-09",
    consent: window.CONSENT_VERSION || "2026-04-09",
    ads: window.ADS_CONSENT_VERSION || "2026-04-09",
    cookies: window.COOKIES_VERSION || "2026-04-09"
  };
  let pendingRedirect = null;

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) {
          return;
        }

        entry.target.classList.add("is-visible");
        obs.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -24px 0px" });

    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }

  if (!consentModal || !consentContinue || !personalDataCheckbox || !adsCheckbox) {
    return;
  }

  const generateId = () => {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }

    return "consent-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  };

  const getSessionId = () => {
    try {
      const existingSessionId = window.sessionStorage.getItem(sessionKey);

      if (existingSessionId) {
        return existingSessionId;
      }

      const nextSessionId = generateId();
      window.sessionStorage.setItem(sessionKey, nextSessionId);
      return nextSessionId;
    } catch (error) {
      return generateId();
    }
  };

  const getStoredConsent = () => {
    try {
      const rawValue = window.localStorage.getItem(consentKey);

      if (!rawValue) {
        return null;
      }

      return JSON.parse(rawValue);
    } catch (error) {
      return null;
    }
  };

  const isConsentActual = () => {
    const record = getStoredConsent();

    return Boolean(
      record &&
      record.pd_consent === true &&
      record.ads_consent === true &&
      record.privacy_version === versions.privacy &&
      record.consent_version === versions.consent &&
      record.ads_consent_version === versions.ads &&
      record.cookies_version === versions.cookies
    );
  };

  const updateContinueState = () => {
    consentContinue.disabled = !(personalDataCheckbox.checked && adsCheckbox.checked);
  };

  const openModal = (redirect) => {
    pendingRedirect = redirect;
    personalDataCheckbox.checked = false;
    adsCheckbox.checked = false;
    updateContinueState();
    consentModal.classList.add("is-open");
    consentModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  };

  const closeModal = () => {
    consentModal.classList.remove("is-open");
    consentModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    pendingRedirect = null;
  };

  const saveConsentUx = (record) => {
    const storedRecord = {
      pd_consent: Boolean(record.pd_consent),
      ads_consent: Boolean(record.ads_consent),
      privacy_version: record.privacy_version,
      consent_version: record.consent_version,
      ads_consent_version: record.ads_consent_version,
      cookies_version: record.cookies_version,
      accepted_at: record.created_at
    };

    try {
      window.localStorage.setItem(consentKey, JSON.stringify(storedRecord));
    } catch (error) {
      // localStorage is used only to avoid repeated confirmation prompts.
    }
  };

  const buildConsentEvent = (target, overrides = {}) => {
    const storedConsent = getStoredConsent();
    const pdConsent = Object.prototype.hasOwnProperty.call(overrides, "pd_consent")
      ? overrides.pd_consent
      : storedConsent?.pd_consent;
    const adsConsent = Object.prototype.hasOwnProperty.call(overrides, "ads_consent")
      ? overrides.ads_consent
      : storedConsent?.ads_consent;

    return {
      consent_id: generateId(),
      created_at: new Date().toISOString(),
      target,
      pd_consent: Boolean(pdConsent),
      ads_consent: Boolean(adsConsent),
      privacy_version: versions.privacy,
      consent_version: versions.consent,
      ads_consent_version: versions.ads,
      cookies_version: versions.cookies,
      session_id: getSessionId(),
      user_agent: window.navigator.userAgent,
      referrer: document.referrer || null
    };
  };

  const logConsentEvent = async (eventPayload) => {
    if (!consentApiUrl || typeof window.fetch !== "function") {
      return false;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeoutId = controller
      ? window.setTimeout(() => controller.abort(), 2500)
      : null;
    const requestOptions = {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(eventPayload),
      keepalive: true
    };

    if (controller) {
      requestOptions.signal = controller.signal;
    }

    try {
      const response = await window.fetch(consentApiUrl, requestOptions);
      return response.ok;
    } catch (error) {
      return false;
    } finally {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
    }
  };

  const redirectToTarget = (redirect) => {
    window.open(redirect.url, "_blank", "noopener,noreferrer");
  };

  const persistConsentAndRedirect = async (redirect, overrides = {}) => {
    const eventPayload = buildConsentEvent(redirect.target, overrides);
    const hasFreshConsent = Object.prototype.hasOwnProperty.call(overrides, "pd_consent") ||
      Object.prototype.hasOwnProperty.call(overrides, "ads_consent");

    if (hasFreshConsent) {
      saveConsentUx(eventPayload);
    }

    await logConsentEvent(eventPayload);
    redirectToTarget(redirect);
  };

  consentTriggers.forEach((trigger) => {
    trigger.addEventListener("click", (event) => {
      const url = trigger.getAttribute("href");
      const target = trigger.dataset.targetKind;

      if (!url || !target) {
        return;
      }

      const redirect = { url, target };

      if (isConsentActual()) {
        event.preventDefault();
        persistConsentAndRedirect(redirect);
        return;
      }

      event.preventDefault();
      openModal(redirect);
    });
  });

  [personalDataCheckbox, adsCheckbox].forEach((checkbox) => {
    checkbox.addEventListener("change", updateContinueState);
  });

  closeButtons.forEach((button) => {
    button.addEventListener("click", closeModal);
  });

  consentModal.addEventListener("click", (event) => {
    if (event.target === consentModal) {
      closeModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && consentModal.classList.contains("is-open")) {
      closeModal();
    }
  });

  consentContinue.addEventListener("click", () => {
    if (!pendingRedirect || consentContinue.disabled) {
      return;
    }

    const redirect = pendingRedirect;

    closeModal();
    persistConsentAndRedirect(redirect, {
      pd_consent: personalDataCheckbox.checked,
      ads_consent: adsCheckbox.checked
    });
  });
});
