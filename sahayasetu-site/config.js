// SahayaSetu website settings.
// 1) Where is the backend API?
//    - Demo on your laptop (start-demo script): the website and API share one address, detected automatically.
//    - Real deployment (Netlify): paste your backend's address below, e.g. "https://sahayasetu-api.onrender.com/api"
window.SAHAYASETU_PRODUCTION_API = "https://sahayasetu-bc7q.onrender.com/api";   // <- your deployed backend URL (ending in /api) goes here before deploying to Netlify
window.SCHOLARMATCH_API_BASE = window.SAHAYASETU_PRODUCTION_API || (location.port === "4000" ? location.origin + "/api" : "http://localhost:4000/api");

// 2) (Optional) CAPTCHA site key from https://www.google.com/recaptcha/admin (reCAPTCHA v2 checkbox). Leave blank to skip.
window.SCHOLARMATCH_RECAPTCHA_SITE_KEY = "";
