'use strict';

/** Sets req.lang to 'vi' (default) or 'en' from the Accept-Language header (API Contract, "Headers, Language"). */
module.exports = (req, _res, next) => {
  const h = String(req.headers['accept-language'] || '').toLowerCase();
  req.lang = h.startsWith('en') ? 'en' : 'vi';
  next();
};
