(function () {
  try {
    var raw = localStorage.getItem('adt_site_cms_v1');
    if (!raw) return;
    var cms = JSON.parse(raw);
    if (!cms || !cms.brand) return;

    if (typeof cms.brand.faviconUrl === 'string' && cms.brand.faviconUrl.trim()) {
      var fav = cms.brand.faviconUrl.trim();
      var lower = fav.toLowerCase();
      if (
        (lower.startsWith('https://') ||
          lower.startsWith('http://') ||
          (lower.startsWith('/') && !lower.startsWith('//')) ||
          lower.startsWith('data:image/png;base64,') ||
          lower.startsWith('data:image/jpeg;base64,') ||
          lower.startsWith('data:image/webp;base64,'))
      ) {
        var icon = document.querySelector('link[rel="icon"]');
        if (icon) icon.setAttribute('href', fav);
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
