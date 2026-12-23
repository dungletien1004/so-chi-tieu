// Script thường, chạy trước khi vẽ trang: đặt màu sáng/tối để không bị nháy.
(function () {
  var mq = matchMedia('(prefers-color-scheme: dark)');
  var mode = 'system';
  try { mode = localStorage.getItem('sct-theme') || 'system'; } catch (e) { /* không đọc được thì theo hệ thống */ }
  function apply() {
    var dark = mode === 'dark' || (mode !== 'light' && mq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    var bar = document.querySelector('meta[name=theme-color]');
    if (bar) bar.content = dark ? '#10201b' : '#e9edf6';
  }
  apply();
  mq.addEventListener('change', apply);
  window.sctTheme = {
    get: function () { return mode; },
    set: function (m) {
      mode = m;
      try { localStorage.setItem('sct-theme', m); } catch (e) { /* chỉ áp dụng cho phiên này */ }
      apply();
    },
  };
  // Trình duyệt chặn ES module khi mở bằng file://, nên phải nói rõ thay vì để trang trắng.
  if (location.protocol === 'file:') {
    addEventListener('DOMContentLoaded', function () {
      document.getElementById('main').textContent =
        'Không thể mở ứng dụng trực tiếp từ file. Hãy mở bằng đường link trên web, hoặc chạy "npm start" rồi vào http://127.0.0.1:5173.';
    });
  }
})();
