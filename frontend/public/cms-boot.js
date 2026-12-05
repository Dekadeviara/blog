(function () {
  try {
    var path = window.location && window.location.pathname ? window.location.pathname : '/';

    function optUnsplash(rawUrl, w, q) {
      if (!rawUrl || rawUrl.indexOf('images.unsplash.com') === -1) return rawUrl || '';
      try {
        var u = new URL(rawUrl);
        u.searchParams.set('auto', 'format');
        u.searchParams.set('fit', 'crop');
        u.searchParams.set('w', String(w));
        u.searchParams.set('q', String(q));
        return u.toString();
      } catch (_) {
        return rawUrl;
      }
    }

    function appendImagePreload(href, highPriority, srcSet, sizes) {
      if (!href || !document.head) return;
      var link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.href = href;
      if (highPriority) link.setAttribute('fetchpriority', 'high');
      if (srcSet) link.setAttribute('imagesrcset', srcSet);
      if (sizes) link.setAttribute('imagesizes', sizes);
      document.head.appendChild(link);
    }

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
          if (!j || !j.success) return null;
          window.__adtBootstrapData = j;

          try {
            if (j.cms && j.cms.brand && j.cms.brand.logoUrl) {
              var lUrl = String(j.cms.brand.logoUrl).trim();
              if (lUrl && lUrl.toLowerCase().indexOf('data:') !== 0) {
                appendImagePreload(lUrl, false);
              }
            }

            if ((path === '/' || path === '') && Array.isArray(j.articles) && j.articles.length > 0) {
              var hs = j.heroSettings || {};
              var mode = hs.selectionMode || 'auto_category';
              var sortBy = hs.sortBy === 'most_viewed' ? 'most_viewed' : 'latest';
              var heroArt = null;

              if (mode === 'manual' && Array.isArray(hs.selectedSlugs) && hs.selectedSlugs.length > 0) {
                var targetSlug = hs.selectedSlugs[0];
                for (var k = 0; k < j.articles.length; k++) {
                  if (j.articles[k] && j.articles[k].slug === targetSlug) {
                    heroArt = j.articles[k];
                    break;
                  }
                }
              }

              if (!heroArt) {
                var sorted = j.articles.slice().sort(function (a, b) {
                  if (sortBy === 'most_viewed') {
                    var diff = (b.views || 0) - (a.views || 0);
                    if (diff !== 0) return diff;
                  }
                  return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
                });
                heroArt = sorted[0];
              }

              if (heroArt && heroArt.coverImage) {
                var cover = String(heroArt.coverImage).trim();
                if (cover.indexOf('images.unsplash.com') !== -1) {
                  appendImagePreload(
                    optUnsplash(cover, 680, 68),
                    true,
                    [420, 680, 1000]
                      .map(function (w) {
                        return optUnsplash(cover, w, 68) + ' ' + w + 'w';
                      })
                      .join(', '),
                    '(max-width: 768px) 380px, 1000px'
                  );
                } else {
                  appendImagePreload(cover, true);
                }
              }
            }
          } catch (_) {}

          return j;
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
