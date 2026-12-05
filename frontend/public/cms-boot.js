(function () {
  try {
    var path = window.location && window.location.pathname ? window.location.pathname : '/';
    if (path.indexOf('/admin') !== 0 && path.indexOf('/super-admin') !== 0) {
      var ep = '/api/bootstrap';
      try {
        if (localStorage.getItem('polindra_auth_user')) ep = '/api/bootstrap?auth=1';
      } catch (_) {}
      window.__adtBootstrapPromise = fetch(ep, { credentials: 'same-origin' })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (j) {
          return j && j.success ? j : null;
        })
        .catch(function () {
          return null;
        });
    }

    var raw = localStorage.getItem('adt_site_cms_v1');
    if (!raw) return;
    var cms = JSON.parse(raw);
    if (!cms || !cms.brand) return;

    if (typeof cms.brand.faviconUrl === 'string' && cms.brand.faviconUrl.trim()) {
      var fav = cms.brand.faviconUrl.trim();
      var lower = fav.toLowerCase();
      var isDefault =
        fav === '/favicon.png' ||
        fav.indexOf('/favicon.png?') === 0 ||
        fav === '/favicon.ico' ||
        fav.indexOf('/favicon.ico?') === 0;
      if (!isDefault) {
        var resolvedFav = lower.indexOf('data:') === 0 ? '/api/brand/favicon?v=6' : fav;
        var resolvedLower = resolvedFav.toLowerCase();
        if (
          resolvedLower.indexOf('https://') === 0 ||
          resolvedLower.indexOf('http://') === 0 ||
          (resolvedFav.charAt(0) === '/' && resolvedFav.indexOf('//') !== 0)
        ) {
          var icons = document.querySelectorAll(
            'link[rel="icon"]:not([href*=".ico"]), link[rel="apple-touch-icon"]'
          );
          for (var i = 0; i < icons.length; i++) {
            icons[i].setAttribute('href', resolvedFav);
          }
        }
      }
    }

    if (typeof cms.brand.siteName === 'string' && cms.brand.siteName.trim()) {
      document.title =
        cms.brand.siteName + (cms.brand.siteTagline ? ' — ' + cms.brand.siteTagline : '');
    }
  } catch (_) {
    // ignore storage parse error
  }
})();
