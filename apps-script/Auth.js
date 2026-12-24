/* Verifies a Google Identity Services ID token and returns the signed-in email. */
var Auth = (function () {
  'use strict';

  var TOKENINFO = 'https://oauth2.googleapis.com/tokeninfo?id_token=';
  var ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
  var CACHE_SECONDS = 300;

  function reject() {
    throw { code: 'UNAUTHENTICATED', message: 'Please sign in again.' };
  }

  function cacheKey(token) {
    var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8);
    return 'id_' + Utilities.base64EncodeWebSafe(digest);
  }

  function email(token) {
    if (typeof token !== 'string' || !token || token.length > 8000) reject();
    var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
    if (!clientId) {
      throw { code: 'SERVER', message: 'Sign-in is not set up yet. Ask your admin to set the client ID.' };
    }
    var now = Math.floor(Date.now() / 1000);
    var cache = CacheService.getScriptCache();
    var key = cacheKey(token);
    var hit = cache.get(key);
    if (hit) {
      var saved = JSON.parse(hit);
      if (saved.exp > now && saved.aud === clientId) return saved.email;
    }

    var response = UrlFetchApp.fetch(TOKENINFO + encodeURIComponent(token), { muteHttpExceptions: true });
    var status = response.getResponseCode();
    if (status >= 500 || status === 429) {
      throw { code: 'SERVER', message: 'Could not check your sign-in. Try again in a moment.' };
    }
    if (status !== 200) reject();
    var claims = JSON.parse(response.getContentText());
    var exp = Number(claims.exp);
    if (claims.aud !== clientId || ISSUERS.indexOf(claims.iss) < 0 || !(exp > now) ||
        String(claims.email_verified) !== 'true' || !claims.email) {
      reject();
    }
    var address = String(claims.email).toLowerCase();
    var ttl = Math.min(CACHE_SECONDS, exp - now);
    if (ttl > 0) cache.put(key, JSON.stringify({ email: address, exp: exp, aud: clientId }), ttl);
    return address;
  }

  return { email: email };
})();
