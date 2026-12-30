/*
 * Jembatan ke backend Apps Script (Api.gs).
 * Menyediakan google.script.run seperti di dalam Apps Script, sehingga kode setiap halaman tidak berubah.
 */
(function () {
  var URL_API = window.API_URL || '';
  var siap = /^https:\/\/script\.google\.com\/.+\/exec$/.test(URL_API) || /^http:\/\/localhost:/.test(URL_API);
  // hanya membaca data: aman diulang otomatis bila koneksi tersendat
  var BACA = /^api(Info|Tema|Jelajah|Koreksi|Verifikasi|MhsData|PtgData|PtgCariAkun|SekData|SekPerbaikan|AdminData|AdminDPA|AdminPratinjau|AdminFile)$/;
  var MASUK = /(Masuk|Keluar|CekAkun)$/;
  var PUBLIK = /^api(Info|Tema)$/; // hasil terakhir ditampilkan seketika, lalu diperbarui
  var BEKAL = {};                  // data awal yang ikut terkirim bersama balasan masuk

  function kirim(isi) {
    return fetch(URL_API, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // text/plain: Apps Script tidak melayani preflight CORS
      body: isi, redirect: 'follow', credentials: 'omit', cache: 'no-store'
    }).then(function (r) { return r.text(); }).then(function (t) {
      try { return JSON.parse(t); } catch (e) { throw new Error('BUKAN_JSON'); }
    });
  }
  function minta(fn, args) {
    if (!siap) return Promise.reject(new Error('Alamat server belum diisi. Admin: isi API_URL di file js/config.js.'));
    var isi = JSON.stringify({ aksi: fn, args: args }), baca = BACA.test(fn);
    function coba(n) {
      return kirim(isi).catch(function (e) {
        if (baca && n < 2) return new Promise(function (r) { setTimeout(r, 700 * (n + 1)); }).then(function () { return coba(n + 1); });
        throw new Error(e.message === 'BUKAN_JSON' && baca ? 'Server membalas dengan format yang salah. Admin: pastikan akses deployment = "Siapa saja" dan API_URL sudah benar.'
          : baca || MASUK.test(fn) ? 'Tidak bisa terhubung ke server. Periksa koneksi internet, lalu coba lagi.'
          : 'Koneksi terputus sebelum server menjawab. Data mungkin sudah tersimpan — klik Muat ulang dan periksa dulu sebelum mengulang.');
      });
    }
    return coba(0).then(function (r) {
      if (!r || !r.ok) throw new Error((r && r.error) || 'Server tidak memberi jawaban yang dikenal.');
      if (r.lanjut && r.data && r.data.token) BEKAL[r.lanjut.aksi + '|' + r.data.token] = r.lanjut.data;
      // sheet CARI_JUDUL & REKAP diperbarui di latar belakang setelah admin/sekprodi/petugas menyimpan
      if (/^api(Admin|Sek|Ptg)/.test(fn) && !baca && !MASUK.test(fn)) kirim(JSON.stringify({ aksi: 'apiSegarkanRekap', args: [args[0]] })).catch(function () {});
      return r.data;
    });
  }
  function jalankan(fn, args, ok, gagal) {
    ok = ok || function () {}; gagal = gagal || function (e) { console.error(e); };
    var bekal = fn + '|' + args[0];
    if (args.length === 1 && Object.prototype.hasOwnProperty.call(BEKAL, bekal)) {
      var d = BEKAL[bekal]; delete BEKAL[bekal];
      setTimeout(function () { ok(d); }, 0);
      return;
    }
    var lama = null, k = 'ipol_' + fn;
    if (PUBLIK.test(fn)) {
      try { lama = localStorage.getItem(k); } catch (e) {}
      if (lama) setTimeout(function () { try { ok(JSON.parse(lama)); } catch (e) { console.error(e); } }, 0);
    }
    minta(fn, args).then(function (d) {
      if (PUBLIK.test(fn)) {
        var baru = JSON.stringify(d);
        try { localStorage.setItem(k, baru); } catch (e) {}
        if (baru === lama) return;
      }
      ok(d);
    }, gagal);
  }
  function pelari(ok, gagal) {
    return new Proxy({}, { get: function (t, nama) {
      if (nama === 'withSuccessHandler') return function (f) { return pelari(f, gagal); };
      if (nama === 'withFailureHandler') return function (f) { return pelari(ok, f); };
      return function () { jalankan(String(nama), Array.prototype.slice.call(arguments), ok, gagal); };
    } });
  }
  window.google = window.google || {};
  window.google.script = { run: pelari(null, null) };
})();
