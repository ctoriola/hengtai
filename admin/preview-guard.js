// Loaded only inside the editor's live preview: keeps clicks in the preview and shows content without entrance animations.
(function () {
  var style = document.createElement('style');
  style.textContent = '*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}.cms-preview-flag{position:fixed;left:12px;bottom:12px;z-index:9999;background:#051230;color:#fff;font:600 11px/1 Outfit,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;padding:8px 10px;pointer-events:none}';
  document.head.appendChild(style);
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href');
    if (href && href.charAt(0) === '#') return;
    e.preventDefault();
  }, true);
  // New uploads are not public until the site redeploys; show them from the editor API meanwhile.
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || el.tagName !== 'IMG' || el.dataset.cmsRaw) return;
    var src = el.getAttribute('src') || '';
    if (src.indexOf('/assets/uploads/') !== 0) return;
    el.dataset.cmsRaw = '1';
    el.src = '/api/cms/media/raw?src=' + encodeURIComponent(src);
  }, true);
  document.addEventListener('submit', function (e) { e.preventDefault(); }, true);
  function reveal() {
    document.querySelectorAll('.reveal,.fade').forEach(function (el) { el.classList.add('is-in'); });
  }
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(reveal, 0); setTimeout(reveal, 120);
    var flag = document.createElement('div'); flag.className = 'cms-preview-flag'; flag.textContent = 'Preview';
    document.body.appendChild(flag);
  });
})();
