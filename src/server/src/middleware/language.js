"use strict";
// Sets req.lang to 'vi' (the default) or 'en' from the Accept-Language header (API Contract, "Headers, Language").
function language(req, res, next) {
  const header = String(req.headers["accept-language"] || "").toLowerCase();
  if (header.startsWith("en")) req.lang = "en";
  else req.lang = "vi";
  next();
}

module.exports = language;
