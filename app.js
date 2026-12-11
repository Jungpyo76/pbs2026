(function () {
  "use strict";
  var C = window.PBS_CONFIG;
  var PEOPLE = window.PBS_PEOPLE || {};
  var SALT = "PBS2026-DH"; // tools/build_data.py 의 SALT 와 같아야 합니다.
  var STORE = "pbs2026-user";
  var me = null;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  /* ---------- SHA-256 (오프라인·file:// 에서도 동작) ---------- */
  function sha256(str) {
    var bytes = unescape(encodeURIComponent(str));
    var K = [], H = [], i, j;
    var isPrime = function (n) { for (var f = 2; f * f <= n; f++) if (n % f === 0) return false; return true; };
    var frac = function (x) { return ((x - Math.floor(x)) * 4294967296) | 0; };
    for (var n = 2, c = 0; c < 64; n++) if (isPrime(n)) { if (c < 8) H[c] = frac(Math.pow(n, 1 / 2)); K[c++] = frac(Math.pow(n, 1 / 3)); }
    var words = [], len = bytes.length * 8;
    bytes += "\x80";
    while (bytes.length % 64 !== 56) bytes += "\x00";
    for (i = 0; i < bytes.length; i++) words[i >> 2] |= bytes.charCodeAt(i) << ((3 - (i % 4)) * 8);
    words.push((len / 4294967296) | 0, len | 0);
    var rot = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (j = 0; j < words.length; j += 16) {
      var w = words.slice(j, j + 16), a = H.slice(0);
      for (i = 0; i < 64; i++) {
        if (i >= 16) {
          var w15 = w[i - 15], w2 = w[i - 2];
          w[i] = (w[i - 16] + (rot(w15, 7) ^ rot(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rot(w2, 17) ^ rot(w2, 19) ^ (w2 >>> 10))) | 0;
        }
        var t1 = (a[7] + (rot(a[4], 6) ^ rot(a[4], 11) ^ rot(a[4], 25)) + ((a[4] & a[5]) ^ (~a[4] & a[6])) + K[i] + w[i]) | 0;
        var t2 = ((rot(a[0], 2) ^ rot(a[0], 13) ^ rot(a[0], 22)) + ((a[0] & a[1]) ^ (a[0] & a[2]) ^ (a[1] & a[2]))) | 0;
        a = [(t1 + t2) | 0].concat(a.slice(0, 7));
        a[4] = (a[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) H[i] = (H[i] + a[i]) | 0;
    }
    return H.map(function (h) { return ("00000000" + (h >>> 0).toString(16)).slice(-8); }).join("");
  }
  var keyOf = function (name, last4) { return sha256(SALT + "|" + name.replace(/\s+/g, "") + "|" + last4).slice(0, 24); };

  /* ---------- 공통 바인딩 ---------- */
  $$("[data-bind]").forEach(function (el) { el.textContent = C[el.getAttribute("data-bind")] || ""; });
  $$("[data-link]").forEach(function (el) { el.href = C.links[el.getAttribute("data-link")] || "#"; });

  function show(id) {
    $$(".screen").forEach(function (s) { s.classList.toggle("is-active", s.id === id); });
    window.scrollTo(0, 0);
  }
  function toast(msg) {
    var t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }

  /* ---------- 시간 계산 ---------- */
  var mins = function (hm) { var p = hm.split(":"); return +p[0] * 60 + +p[1]; };
  // 미리보기용: 주소에 ?now=2026-12-19T14:45 를 붙이면 그 시각으로 화면을 확인할 수 있습니다.
  var NOW_OVERRIDE = (function () {
    var q = /[?&]now=([^&#]+)/.exec(location.search);
    var d = q ? new Date(decodeURIComponent(q[1])) : null;
    return d && !isNaN(d) ? d.getTime() - Date.now() : 0;
  })();
  function nowInfo() {
    var d = new Date(Date.now() + NOW_OVERRIDE);
    var today = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    // 현장 진행이 늦어지면 config.js 의 delayMin 만큼 일정이 뒤로 밀린 것으로 계산합니다.
    var m = d.getHours() * 60 + d.getMinutes() - (+C.delayMin || 0);
    return { isDay: today === C.date, m: m, before: today < C.date, date: d };
  }

  /* ---------- 로그인 ---------- */
  // 휴대폰에서는 자동 포커스를 주지 않습니다. 손가락 탭 없이 포커스를 주면 키보드가 뜨지 않고,
  // 이미 선택된 칸으로 처리되어 다시 눌러도 입력이 안 되는 문제가 생깁니다(iOS·카카오톡 브라우저 등).
  // 일부 안드로이드 브라우저(삼성 인터넷 등)는 스스로를 '마우스 기기'로 알리기도 해서,
  // 터치가 가능한 기기면 모두 자동 포커스를 하지 않습니다.
  var touchDevice = (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window ||
    (window.matchMedia && matchMedia("(any-pointer: coarse)").matches);
  var finePointer = !touchDevice && window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  $("#go-login").addEventListener("click", function () {
    show("login");
    if (finePointer) setTimeout(function () { $("#in-name").focus(); }, 300);
  });
  // 그래도 칸이 '선택만 되고 키보드가 없는' 상태라면, 손가락으로 누르는 순간 선택을 풀어
  // 그 탭으로 다시 선택되게 합니다. (손가락 탭으로 선택돼야 키보드가 뜹니다)
  $$("#login-form input[type=text], #login-form input[inputmode=numeric], #login-form input[type=tel]").forEach(function (inp) {
    inp.addEventListener("touchstart", function () {
      if (document.activeElement === inp) inp.blur();
    }, { passive: true });
  });
  $("#back-splash").addEventListener("click", function () { show("splash"); });

  // 성명에 관리자 이름(config.js adminName)을 넣으면 둘째 칸이 '관리자 비밀번호'로 바뀝니다.
  var adminMode = false;
  function setAdminMode(on) {
    if (on === adminMode) return;
    adminMode = on;
    var ph = $("#in-phone"), lab = ph.closest(".field").querySelector("span");
    ph.value = "";
    lab.textContent = on ? "관리자 비밀번호" : "휴대전화 뒷자리";
    ph.setAttribute("inputmode", on ? "text" : "numeric");
    ph.setAttribute("placeholder", on ? "비밀번호" : "● ● ● ●");
    if (on) { ph.removeAttribute("maxlength"); ph.removeAttribute("pattern"); ph.setAttribute("autocapitalize", "off"); }
    else { ph.setAttribute("maxlength", "4"); ph.setAttribute("pattern", "[0-9]*"); }
    ph.classList.toggle("is-admin", on);
  }
  $("#in-name").addEventListener("input", function (e) {
    setAdminMode(!!C.adminName && e.target.value.replace(/\s+/g, "") === C.adminName);
  });
  $("#in-phone").addEventListener("input", function (e) {
    if (!adminMode) e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4);
  });

  $("#login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("#in-name").value.trim();
    var last4 = $("#in-phone").value.trim();
    var err = $("#login-error");
    if (adminMode) {
      if (!last4) return fail("관리자 비밀번호를 입력해 주세요.");
      var btn = $("#login-form button[type=submit]");
      btn.disabled = true; btn.textContent = "확인 중…";
      adminLogin(last4).then(function () {
        err.hidden = true;
        enter({ name: C.adminName, org: "🔑 관리자 미리보기 · 공개 전 강의자료와 교실 라운딩을 볼 수 있습니다", role: "", s: [null, null], admin: true });
      }, function (x) {
        fail(x && x.message === "nocrypto" ? "이 브라우저에서는 관리자 미리보기를 열 수 없습니다. (https 주소의 최신 브라우저에서 열어 주세요)"
          : x && x.message === "net" ? "관리자 자료를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요."
          : "관리자 비밀번호가 맞지 않습니다.");
      }).then(function () { btn.disabled = false; btn.textContent = "입장하기"; });
      return;
    }
    if (!name || !/^\d{4}$/.test(last4)) return fail("성명과 휴대전화 뒷자리 4자리를 모두 입력해 주세요.");
    var k = keyOf(name, last4);
    var p = PEOPLE[k];
    if (!p) return fail("일치하는 참가자를 찾지 못했습니다. 입력 내용을 확인하거나 " + C.contact + "에 문의해 주세요.");
    err.hidden = true;
    var user = { name: name, org: p[0], role: p[1], s: [p[2], p[3]] };
    if ($("#in-remember").checked) { try { localStorage.setItem(STORE, JSON.stringify(user)); } catch (x) {} }
    enter(user);

    function fail(msg) {
      err.textContent = msg;
      err.hidden = false;
      var card = $(".login-card");
      card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    }
  });

  $("#guest-btn").addEventListener("click", function () {
    enter({ name: "참가자", org: "명단 미확인 · 분과는 현장에서 안내받으세요", role: "", s: [null, null], guest: true });
  });

  function logout() {
    try { localStorage.removeItem(STORE); } catch (x) {}
    // 관리자는 풀어 둔 자료를 메모리에서 모두 지우도록 새로 고칩니다.
    if (ADMIN) { history.replaceState(null, "", location.pathname + location.search); location.reload(); return; }
    me = null;
    $("#login-form").reset();
    $("#in-remember").checked = true;
    show("splash");
  }
  $("#logout").addEventListener("click", logout);
  $("#logout-m").addEventListener("click", logout);

  /* ---------- 공개 예약 자료 (강의자료·교실 라운딩) ----------
     자료는 site/secure 에 암호화된 채로 미리 올라가 있습니다. 묶음마다 열쇠가 두 가지로 잠겨 있습니다.
       · 관리자 비밀번호(meta.json)  → 관리자는 공개 전에도 봄
       · drand 타임록(timelock.json) → 공개 시각이 지나야 drand 가 발표하는 값으로 누구나 풀림
     풀린 자료는 이 브라우저 메모리에서만 쓰입니다. (예비: site/book·site/rounding 에 원본을 직접 올려도 열립니다) */
  var ADMIN = null;           // { keys: { book: CryptoKey, … } }
  var URLS = {}, PACKS = {};  // 풀린 파일의 blob 주소, 묶음별 진행 중인 작업
  var U = function (p) { return URLS[p] || encodeURI(p); };
  var b64 = function (s) { var r = atob(s), a = new Uint8Array(r.length); for (var i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; };
  function aesOpen(key, buf) {
    var u = new Uint8Array(buf);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, key, u.slice(12));
  }
  function adminLogin(pw) {
    if (!window.crypto || !crypto.subtle || !window.fetch) return Promise.reject(new Error("nocrypto"));
    var meta;
    return fetch("secure/meta.json?t=" + Date.now()).then(function (r) {
      if (!r.ok) throw new Error("net");
      return r.json();
    }, function () { throw new Error("net"); }).then(function (m) {
      meta = m;
      return crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    }).then(function (base) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: b64(meta.salt), iterations: meta.iter, hash: "SHA-256" },
        base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    }).then(function (pk) {
      var names = Object.keys(meta.admin || {}), keys = {};
      // 비밀번호가 틀리면 여기서 풀리지 않습니다.
      return Promise.all(names.map(function (n) {
        return aesOpen(pk, b64(meta.admin[n])).then(rawKey).then(function (k) { keys[n] = k; });
      })).then(function () { ADMIN = { keys: keys }; });
    });
  }
  var rawKey = function (raw) { return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]); };
  // 공개 시각이 지나면: drand 가 발표한 값으로 타임록을 풀어 묶음 열쇠를 얻습니다.
  var TL = null;
  function timelockKey(name) {
    if (!window.crypto || !crypto.subtle || !window.fetch) return Promise.reject(new Error("nocrypto"));
    if (!TL) {
      TL = Promise.all([
        fetch("secure/timelock.json?t=" + Math.floor(Date.now() / 60000)).then(function (r) { if (!r.ok) throw new Error("net"); return r.json(); }),
        window.PBS_TLOCK ? null : new Promise(function (ok, no) {
          var s = document.createElement("script");
          s.src = "assets/tlock.js?v=20261230"; s.onload = ok; s.onerror = function () { no(new Error("net")); };
          document.head.appendChild(s);
        }),
      ]).then(function (r) { return r[0]; });
      TL.catch(function () { TL = null; });
    }
    return TL.then(function (tl) {
      var p = tl.packs && tl.packs[name];
      if (!p) throw new Error("none");
      return window.PBS_TLOCK(p.ct);
    }).then(rawKey);
  }
  // 암호화 묶음 하나를 받아 풀고, 안의 파일마다 blob 주소를 만듭니다.
  function unpack(name) {
    if (PACKS[name]) return PACKS[name];
    PACKS[name] = Promise.all([
      ADMIN ? ADMIN.keys[name] : timelockKey(name),
      fetch("secure/" + name + ".bin").then(function (r) { if (!r.ok) throw new Error("net"); return r.arrayBuffer(); }),
    ]).then(function (r) { return aesOpen(r[0], r[1]); }).then(function (plain) {
      var hl = new DataView(plain).getUint32(0), head = JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, hl)));
      head.files.forEach(function (f) {
        URLS[f[0]] = URL.createObjectURL(new Blob([new Uint8Array(plain, 4 + hl + f[2], f[3])], { type: f[1] }));
      });
    });
    PACKS[name].catch(function () { delete PACKS[name]; });
    return PACKS[name];
  }
  // 공개 예약 자료의 목록 파일(pages.js / data.js)을 불러옵니다.
  // 암호화 묶음을 먼저 풀어 보고, 안 되면(공개 전·연결 문제) 예비로 올려 둔 원본 파일을 찾습니다.
  function loadGated(pack, entry, ok, fail) {
    var add = function (src, onfail) {
      var s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = onfail;
      document.head.appendChild(s);
    };
    var plain = function () { add(entry + "?t=" + Math.floor(Date.now() / 60000), fail); };
    unpack(pack).then(function () { add(URLS[entry], fail); }, ADMIN ? fail : plain);
  }
  function isOpen(cfg) { return !!ADMIN || !cfg || !cfg.openAt || nowInfo().date >= new Date(cfg.openAt); }
  function untilText(at) {
    var left = Math.ceil((new Date(at) - nowInfo().date) / 60000);
    if (left > 1440) return "D-" + Math.ceil((new Date(at.slice(0, 10) + "T00:00") - new Date(nowInfo().date.toDateString())) / 86400000);
    return rel(left) + "후 공개";
  }
  function lockCard(icon, title, body) {
    return '<div class="card book-lock"><div class="book-lock-ico">' + icon + "</div><b>" + title + "</b><p>" + body + "</p></div>";
  }

  /* ---------- 탭 ---------- */
  var VIEWS = ["home", "rounding", "group", "schedule", "map", "book"];
  function go(view) {
    if (view === "book") renderBook();
    if (view === "rounding") renderRounding();
    $$(".view").forEach(function (v) { v.classList.toggle("is-active", v.getAttribute("data-view") === view); });
    $$(".nav-item, .tab").forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-view") === view); });
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (history.replaceState) history.replaceState(null, "", "#" + view);
  }
  $$(".nav-item[data-view], .tab[data-view]").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-view")); }); });
  // 메뉴의 바깥 링크(사이드바·하단 메뉴의 교실 라운딩): 링크가 없으면 '준비중'
  $$("[data-ext]").forEach(function (a) {
    var url = C.links[a.getAttribute("data-ext")], soon = a.querySelector(".nav-soon, .tab-soon");
    if (url) { a.href = url; a.target = "_blank"; a.rel = "noopener"; if (soon) soon.remove(); }
    else { a.classList.add("is-disabled"); a.setAttribute("aria-disabled", "true"); }
  });
  window.addEventListener("hashchange", function () {
    var h = location.hash.replace("#", "");
    if (me && VIEWS.indexOf(h) >= 0) go(h);
  });
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-go]");
    if (t) { e.preventDefault(); go(t.getAttribute("data-go")); }
    var oi = e.target.closest("[data-open-img]");
    if (oi) { e.preventDefault(); openImg(oi.getAttribute("data-open-img")); }
    var d = e.target.closest(".is-disabled");
    if (d) { e.preventDefault(); toast("링크가 아직 준비 중입니다. 곧 열립니다!"); }
  });

  /* ---------- 이미지 확대 (안내도·일정표) ---------- */
  var IMGS = {
    campus: ["캠퍼스 안내도", "assets/campus-map.jpg?v=20261211", "대구대학교 대명동캠퍼스 안내도 (확대)", true],
    schedule: ["일정표", "assets/schedule.jpg?v=20261212", "컨퍼런스 일정표 (확대)", false],
  };
  var dlg = $("#img-dialog");
  function openImg(key) {
    var m = IMGS[key];
    if (!m) { // 교실 라운딩 배치도·사진: 자료를 아직 불러오지 않았으면 라운딩 화면으로
      if (!isOpen(C.rounding)) return toast("교실 라운딩 안내는 " + C.rounding.openLabel + "됩니다.");
      rdPending = key; return go("rounding");
    }
    bookAt = 0; $("#lb-pager").hidden = true;
    $("#lb-title").textContent = m[0];
    $("#lb-img").src = m[1];
    $("#lb-img").alt = m[2];
    dlg.classList.toggle("is-wide", m[3]);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    setZoom(1);
  }
  $("#lb-close").addEventListener("click", function () { dlg.close(); });
  dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });

  /* 확대·축소: 1 = 화면에 맞춤, 최대 5배. 버튼, 두 손가락, 두 번 탭, Ctrl+휠 */
  var lbBody = $(".lb-body"), lbImg = $("#lb-img"), zoom = 1, fitW = 0, ZMAX = 5;
  function setZoom(z, cx, cy) {
    z = Math.max(1, Math.min(ZMAX, z));
    if (cx == null) { cx = lbBody.clientWidth / 2; cy = lbBody.clientHeight / 2; }
    var prevW = lbImg.offsetWidth || 1;
    // 확대 기준점(손가락·탭 위치)이 그대로 남도록 스크롤을 맞춥니다.
    var px = (lbBody.scrollLeft + cx - lbImg.offsetLeft) / prevW;
    var py = (lbBody.scrollTop + cy - lbImg.offsetTop) / (lbImg.offsetHeight || 1);
    if (zoom === 1 || !fitW) {
      dlg.classList.remove("is-zoomed"); lbImg.style.width = "";
      fitW = lbImg.offsetWidth;
    }
    zoom = z;
    dlg.classList.toggle("is-zoomed", z > 1);
    lbImg.style.width = z > 1 ? Math.round(fitW * z) + "px" : "";
    if (z > 1) {
      lbBody.scrollLeft = lbImg.offsetLeft + px * lbImg.offsetWidth - cx;
      lbBody.scrollTop = lbImg.offsetTop + py * lbImg.offsetHeight - cy;
    } else { lbBody.scrollTo(0, 0); fitW = 0; }
    $("#lb-out").disabled = z <= 1;
    $("#lb-in").disabled = z >= ZMAX;
    $("#lb-fit").textContent = z > 1 ? Math.round(z * 100) + "%" : "맞춤";
  }
  lbImg.addEventListener("load", function () { if (dlg.open) { fitW = 0; setZoom(1); } });
  $("#lb-in").addEventListener("click", function () { setZoom(zoom * 1.5); });
  $("#lb-out").addEventListener("click", function () { setZoom(zoom / 1.5); });
  $("#lb-fit").addEventListener("click", function () { setZoom(1); });
  window.addEventListener("resize", function () { if (dlg.open && zoom === 1) fitW = 0; });
  function local(e) { var r = lbBody.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  lbBody.addEventListener("dblclick", function (e) {
    var p = local(e); setZoom(zoom > 1 ? 1 : 2.5, p[0], p[1]);
  });
  lbBody.addEventListener("wheel", function (e) {
    if (!e.ctrlKey) return;
    e.preventDefault(); var p = local(e); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p[0], p[1]);
  }, { passive: false });
  // 두 손가락 확대·축소 (한 손가락 이동은 브라우저 기본 스크롤)
  var pinch = null, lastTap = 0;
  function two(t) {
    var a = local(t[0]), b = local(t[1]);
    return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  }
  var tapStart = null;
  lbBody.addEventListener("touchstart", function (e) {
    tapStart = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null;
    if (e.touches.length === 2) { var g = two(e.touches); pinch = { d: g.d, z: zoom, c: g.c }; e.preventDefault(); }
  }, { passive: false });
  lbBody.addEventListener("touchmove", function (e) {
    if (pinch && e.touches.length === 2) { e.preventDefault(); setZoom(pinch.z * two(e.touches).d / pinch.d, pinch.c[0], pinch.c[1]); }
  }, { passive: false });
  lbBody.addEventListener("touchend", function (e) {
    if (e.touches.length < 2) pinch = null;
    // iOS 에서도 두 번 탭이 확실히 되도록 직접 처리합니다.
    var c = e.changedTouches[0];
    var still = tapStart && Math.abs(c.clientX - tapStart[0]) < 12 && Math.abs(c.clientY - tapStart[1]) < 12;
    if (!still) { lastTap = 0; return; }
    if (e.touches.length === 0 && e.changedTouches.length === 1) {
      var now = Date.now();
      if (now - lastTap < 300) { e.preventDefault(); var p = local(e.changedTouches[0]); setZoom(zoom > 1 ? 1 : 2.5, p[0], p[1]); lastTap = 0; }
      else lastTap = now;
    }
  });

  /* ---------- 교실 라운딩 ---------- */
  var RD = null, RDC = [], rdState = "", rdPending = "";
  var VISIT_KEY = "pbs2026-visited", rdFloor = 0, rdTag = "", rdOpen = false, rdBuilt = false, rdAt = -1;
  // 키워드로 찾기: 반별 집중 관람 키워드와 세부 도구(톡북·메뉴지갑 등)를 모두 모읍니다.
  // 띄어쓰기만 다른 키워드는 하나로 봅니다. 많이 나온 순서로 보여 줍니다.
  var kwKey = function (s) { return s.replace(/\s+/g, ""); };
  var RD_TAGS = [], tagCount = {};
  var FLOOR_DESC = { 2: "초등 1~4학년", 3: "초등 4~6학년 · 중학 1·3학년", 4: "중학 2학년 · 고등" };
  var rdImg = function (stem) { return U("rounding/" + stem + ".webp"); };
  // 공개 전에는 잠금 화면만. 공개 뒤(또는 관리자)에 rounding/data.js 를 불러와 화면을 만듭니다.
  function loadRounding() {
    rdState = "loading";
    $("#rd-lock").innerHTML = lockCard("⏳", "교실 라운딩 안내를 불러오는 중…", "잠시만 기다려 주세요.");
    loadGated("rounding", "rounding/data.js", function () {
      if (!window.PBS_ROUNDING) return this.onerror();
      initRounding(window.PBS_ROUNDING);
      rdState = "ready";
      renderRounding();
      if (rdPending) { var k = rdPending; rdPending = ""; openImg(k); }
    }, function () {
      rdState = "";
      $("#rd-lock").innerHTML = lockCard("🏫", "곧 공개됩니다", "교실 라운딩 안내를 올리는 중입니다. 잠시 후 다시 확인해 주세요. (1분마다 자동으로 확인합니다)");
    });
  }
  function initRounding(data) {
    RD = data; RDC = data.classes || []; RD_TAGS = []; tagCount = {};
    IMGS.floorplan = ["교실 라운딩 배치도", U("rounding/floorplan.jpg"), "교실 라운딩 배치도 (확대)", true];
    RDC.forEach(initClass);
    RD_TAGS.sort(function (a, b) { return tagCount[b[0]] - tagCount[a[0]]; });
  }
  function initClass(c) {
    c._kw = {};
    c.keywords.forEach(function (k) {
      [k.t].concat(k.tags).forEach(function (t) {
        var key = kwKey(t);
        if (c._kw[key]) return;
        c._kw[key] = 1;
        if (!tagCount[key]) { tagCount[key] = 0; RD_TAGS.push([key, t]); }
        tagCount[key]++;
      });
    });
    c.photos.forEach(function (p) { IMGS["rd:" + p[0]] = [c.name + " · " + p[1], rdImg(p[0]), c.name + " 사진: " + p[1], p[2][0] > p[2][1]]; });
  }
  function visited() { try { return JSON.parse(localStorage.getItem(VISIT_KEY)) || []; } catch (e) { return []; } }
  function toggleVisit(code) {
    var v = visited(), i = v.indexOf(code);
    if (i >= 0) v.splice(i, 1); else v.push(code);
    try { localStorage.setItem(VISIT_KEY, JSON.stringify(v)); } catch (e) {}
    return i < 0;
  }
  function renderRounding() {
    var ready = rdState === "ready";
    $("#rd-content").hidden = !ready;
    $("#rd-plan-btn").hidden = !ready;
    if (!ready) {
      if (!isOpen(C.rounding)) {
        $("#rd-lock").innerHTML = lockCard("🔒", esc(C.rounding.openLabel || "공개 예정"),
          "반별 관람 포인트·사진·배치도는 행사 당일 공개됩니다. <em>" + untilText(C.rounding.openAt) + "</em><br>" +
          "교실 라운딩은 12:30–14:00, 대구덕희학교 2·3·4층에서 진행됩니다.");
      } else if (rdState !== "loading") loadRounding();
      return;
    }
    $("#rd-lock").innerHTML = "";
    if (!rdBuilt) {
      rdBuilt = true;
      $("#rd-when").textContent = "12월 19일(토) " + (RD.time || "") + " · " + (RD.place || "");
      $("#rd-note").textContent = RD.note || "";
      $("#rd-floors").innerHTML = [0, 2, 3, 4].map(function (f) {
        var n = RDC.filter(function (c) { return !f || c.floor === f; }).length;
        return '<button type="button" role="tab" data-rd-floor="' + f + '">' + (f ? f + "층" : "전체") + " <small>" + n + "</small></button>";
      }).join("");
      $("#rd-tags").innerHTML = '<div class="rd-row" id="rd-top"></div>' +
        '<div class="rd-more" id="rd-more"><div><div class="rd-row" id="rd-rest"></div></div></div>';
    }
    var v = visited();
    $$("#rd-floors button").forEach(function (b) { b.setAttribute("aria-selected", +b.getAttribute("data-rd-floor") === rdFloor); });
    renderTags(5);
    requestAnimationFrame(fitTags);
    var list = RDC.filter(function (c) { return (!rdFloor || c.floor === rdFloor) && (!rdTag || c._kw[rdTag]); });
    rdList(list, v);
  }
  // 키워드: 처음엔 많이 나온 것을 한 줄(최대 5개)만, '더보기'를 누르면 나머지가 아래로 펼쳐집니다.
  function fitTags() {
    var row = $("#rd-top"), n = 5;
    if (!row || !row.offsetParent) return;
    var wraps = function () {
      var b = row.lastElementChild;
      return b && b.offsetTop > row.firstElementChild.offsetTop + 4;
    };
    while (n > 1 && wraps()) renderTags(--n);
  }
  window.addEventListener("resize", function () { if ($("#rd-top") && $("#rd-top").offsetParent) { renderTags(5); fitTags(); } });
  function renderTags(TOP) {
    var chip = function (t) {
      return '<button type="button" class="' + (t[0] === rdTag ? "is-on" : "") + '" data-rd-tag="' + esc(t[0]) + '">#' + esc(t[1]) + " <small>" + tagCount[t[0]] + "</small></button>";
    };
    var top = RD_TAGS.slice(0, TOP), rest = RD_TAGS.slice(TOP);
    var hiddenSel = !rdOpen && rest.filter(function (t) { return t[0] === rdTag; })[0];
    $("#rd-top").innerHTML = top.map(chip).join("") + (hiddenSel ? chip(hiddenSel) : "") +
      (rest.length ? '<button type="button" class="rd-more-btn" data-rd-more aria-expanded="' + rdOpen + '" aria-controls="rd-more">' +
        (rdOpen ? "접기 ▴" : "+" + rest.length + "개 더보기 ▾") + "</button>" : "");
    $("#rd-rest").innerHTML = rest.map(chip).join("");
    $("#rd-more").classList.toggle("is-open", rdOpen);
    $("#rd-more").inert = !rdOpen;
  }
  function rdList(list, v) {
    var html = "";
    [2, 3, 4].forEach(function (f) {
      var fl = list.filter(function (c) { return c.floor === f; });
      if (!fl.length) return;
      html += '<section class="rd-floor"><h4><span>' + f + "층</span>" + FLOOR_DESC[f] + "<small>" + fl.length + "개 교실</small></h4><div class=\"rd-grid\">" +
        fl.map(function (c) {
          var on = v.indexOf(c.code) >= 0, p = c.photos[0];
          return '<article class="rd-card' + (on ? " is-visited" : "") + '">' +
            '<button type="button" class="rd-open" data-rd-open="' + c.code + '" aria-label="' + esc(c.name) + ' 자세히 보기">' +
            '<span class="rd-thumb"><img src="' + rdImg(p[0]) + '" width="' + p[2][0] + '" height="' + p[2][1] + '" loading="lazy" decoding="async" alt="" />' +
            '<em class="rd-code">' + c.code + "</em></span>" +
            '<span class="rd-body"><b>' + esc(c.name) + "</b>" +
            '<span class="rd-kws">' + c.keywords.map(function (k) { return "<i>" + esc(k.t) + "</i>"; }).join("") + "</span></span></button>" +
            '<button type="button" class="rd-check" data-rd-visit="' + c.code + '" aria-pressed="' + on + '">' + (on ? "✓ 둘러봄" : "둘러봤어요") + "</button></article>";
        }).join("") + "</div></section>";
    });
    $("#rd-list").innerHTML = html || '<p class="muted rd-empty">조건에 맞는 교실이 없습니다. 필터를 바꿔 보세요.</p>';
    var n = RDC.filter(function (c) { return v.indexOf(c.code) >= 0; }).length;
    $("#rd-count").textContent = n + "/" + RDC.length;
    $("#rd-ring").style.strokeDasharray = (RDC.length ? (n / RDC.length) * 97.4 : 0).toFixed(1) + " 97.4";
  }
  var rdDlg = $("#rd-dialog");
  function openRoom(i) {
    rdAt = (i + RDC.length) % RDC.length;
    var c = RDC[rdAt], on = visited().indexOf(c.code) >= 0;
    $("#rd-d-floor").textContent = "대구덕희학교 " + c.floor + "층 · " + c.code;
    $("#rd-d-title").textContent = c.name;
    $("#rd-d-body").innerHTML =
      '<div class="rd-photos">' + c.photos.map(function (p) {
        return '<button type="button" data-open-img="rd:' + esc(p[0]) + '"><img src="' + rdImg(p[0]) + '" width="' + p[2][0] + '" height="' + p[2][1] + '" alt="' + esc(p[1]) + '" /><span>' + esc(p[1]) + "</span></button>";
      }).join("") + "</div>" +
      '<h5>집중 관람 키워드</h5><div class="rd-kw-list">' + c.keywords.map(function (k, j) {
        return '<div><small>KEYWORD 0' + (j + 1) + "</small><b>" + esc(k.t) + "</b>" +
          (k.tags.length ? '<span class="rd-tags">' + k.tags.map(function (t) { return "<i>" + esc(t) + "</i>"; }).join("") + "</span>" : "") + "</div>";
      }).join("") + "</div>" +
      '<h5>관람 포인트</h5><ol class="rd-points">' + c.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ol>" +
      '<div class="rd-d-foot"><button type="button" class="btn btn-soft" data-rd-step="-1">‹ 이전 교실</button>' +
      '<button type="button" class="btn ' + (on ? "btn-soft" : "btn-primary") + '" data-rd-visit="' + c.code + '">' + (on ? "✓ 둘러봤어요" : "둘러봤어요 체크") + "</button>" +
      '<button type="button" class="btn btn-soft" data-rd-step="1">다음 교실 ›</button></div>';
    $("#rd-d-body").scrollTop = 0;
    if (!rdDlg.open) { if (rdDlg.showModal) rdDlg.showModal(); else rdDlg.setAttribute("open", ""); }
  }
  $("#rd-d-close").addEventListener("click", function () { rdDlg.close(); });
  rdDlg.addEventListener("click", function (e) { if (e.target === rdDlg) rdDlg.close(); });
  document.addEventListener("click", function (e) {
    var t;
    if ((t = e.target.closest("[data-rd-floor]"))) { rdFloor = +t.getAttribute("data-rd-floor"); renderRounding(); }
    if ((t = e.target.closest("[data-rd-tag]"))) { var g = t.getAttribute("data-rd-tag"); rdTag = rdTag === g ? "" : g; if (t.closest("#rd-rest")) rdOpen = false; renderRounding(); }
    if (e.target.closest("[data-rd-more]")) { rdOpen = !rdOpen; renderRounding(); }
    if ((t = e.target.closest("[data-rd-open]"))) {
      var code = t.getAttribute("data-rd-open");
      openRoom(RDC.findIndex ? RDC.findIndex(function (c) { return c.code === code; }) : 0);
    }
    if ((t = e.target.closest("[data-rd-visit]"))) {
      var nowOn = toggleVisit(t.getAttribute("data-rd-visit"));
      if (nowOn) toast("✓ 둘러본 교실로 표시했어요");
      renderRounding();
      if (rdDlg.open) openRoom(rdAt);
    }
    if ((t = e.target.closest("[data-rd-step]"))) openRoom(rdAt + +t.getAttribute("data-rd-step"));
  });

  /* ---------- 강의자료 (쪽 이미지로 바로 보기 + PDF 내려받기) ---------- */
  var BK = C.book || {}, PAGES = window.PBS_BOOK_PAGES || [], bookAt = 0, bookDone = false;
  var pageSrc = function (n) { return U("book/p" + ("00" + n).slice(-3) + ".webp"); };
  function sectionOf(n) {
    var s = null;
    (BK.sections || []).forEach(function (x) { if (x[0] <= n) s = x; });
    return s;
  }
  /* 공개 전에는 잠금 화면만. 공개 뒤에 book/pages.js 를 불러와 쪽 목록을 만듭니다.
     (파일이 아직 올라가 있지 않으면 '곧 공개' 안내 후 1분마다 다시 확인) */
  var bookState = "";
  function bookOpen() { return isOpen(BK); }
  function bookMsg(icon, title, body) {
    $("#book-dl").hidden = true;
    $("#book-toc").hidden = true;
    $("#book-note").textContent = "";
    $("#book-pages").innerHTML = lockCard(icon, title, body);
  }
  function renderBook() {
    if (!bookOpen()) {
      bookState = "";
      bookMsg("🔒", esc(BK.openLabel || "공개 예정"),
        "강의자료는 행사 당일 공개됩니다. <em>" + untilText(BK.openAt) + "</em><br>공개 시각이 되면 이 화면에서 바로 보고 내려받을 수 있어요.");
      return;
    }
    if (bookState === "ready" || bookState === "loading") return;
    bookState = "loading";
    bookMsg("⏳", "강의자료를 불러오는 중…", "잠시만 기다려 주세요.");
    var fail = function () {
      bookState = "";
      bookMsg("📚", "곧 공개됩니다", "강의자료를 올리는 중입니다. 잠시 후 다시 확인해 주세요. (1분마다 자동으로 확인합니다)");
    };
    loadGated("book", "book/pages.js", function () {
      PAGES = window.PBS_BOOK_PAGES || [];
      if (!PAGES.length) return fail();
      bookState = "ready"; bookDone = false; buildBook();
    }, fail);
  }
  // 1분마다: 메뉴의 자물쇠 표시를 바꾸고, 보고 있는 화면이 공개 시각을 넘기면 불러옵니다.
  function refreshBookLock() {
    [["book", "📚", BK], ["rounding", "🏫", C.rounding]].forEach(function (x) {
      var open = isOpen(x[2]);
      $$(".nav-item[data-view=" + x[0] + "] > i, .tab[data-view=" + x[0] + "] > i").forEach(function (i) { i.textContent = open ? x[1] : "🔒"; });
    });
    var v = $(".view.is-active");
    if (!v) return;
    if (v.getAttribute("data-view") === "book" && bookState !== "ready") renderBook();
    if (v.getAttribute("data-view") === "rounding" && rdState !== "ready") renderRounding();
  }
  // PDF 는 누를 때 암호화 묶음을 받아 풀어서 내려받습니다. (예비로 원본 PDF 가 올라가 있으면 그것을)
  $("#book-dl").addEventListener("click", function (e) {
    e.preventDefault();
    var path = BK.pdf, btn = this;
    if (URLS[path]) return save(URLS[path]);
    if (btn.classList.contains("is-busy")) return;
    btn.classList.add("is-busy");
    toast("PDF를 준비하는 중입니다… (" + (BK.pdfSize || "") + ")");
    unpack("pdf").then(function () { save(URLS[path]); }, function () {
      if (ADMIN) return toast("PDF를 불러오지 못했습니다. 다시 눌러 주세요.");
      fetch(path, { method: "HEAD" }).then(function (r) {
        if (r.ok) save(path); else toast("PDF를 불러오지 못했습니다. 잠시 후 다시 눌러 주세요.");
      }, function () { toast("PDF를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요."); });
    }).then(function () { btn.classList.remove("is-busy"); });
    function save(href) {
      var a = document.createElement("a");
      a.href = href; a.download = BK.pdfName || "강의자료.pdf";
      document.body.appendChild(a); a.click(); a.remove();
    }
  });
  function buildBook() {
    if (bookDone) return; bookDone = true;
    $("#book-dl").hidden = false; $("#book-toc").hidden = false;
    var dl = $("#book-dl");
    dl.href = BK.pdf; dl.setAttribute("download", BK.pdfName || "");
    dl.textContent = "⬇ PDF 내려받기" + (BK.pdfSize ? " (" + BK.pdfSize + ")" : "");
    $("#book-note").textContent = "총 " + PAGES.length + "쪽 · 쪽을 누르면 크게 볼 수 있어요. 원본 PDF는 와이파이에서 내려받기를 권합니다.";
    $("#book-toc").innerHTML = (BK.sections || []).map(function (s, i) {
      return '<button type="button" data-page="' + s[0] + '"><b>' + (i ? i <= 5 ? "사례 " + i : "강의" : "📖") + "</b>" +
        "<span>" + esc(s[1]) + "</span>" + (s[2] ? "<small>" + esc(s[2]) + "</small>" : "") + "</button>";
    }).join("");
    var heads = {};
    (BK.sections || []).forEach(function (s) { heads[s[0]] = s; });
    $("#book-pages").innerHTML = PAGES.map(function (wh, i) {
      var n = i + 1, h = heads[n];
      return (h ? '<h4 class="book-sec" id="sec-' + n + '">' + esc(h[1]) + (h[2] ? "<small>" + esc(h[2]) + "</small>" : "") + "</h4>" : "") +
        '<button type="button" class="book-page" id="page-' + n + '" data-zoom-page="' + n + '" aria-label="' + n + '쪽 크게 보기">' +
        '<img src="' + pageSrc(n) + '" width="' + wh[0] + '" height="' + wh[1] + '" loading="lazy" decoding="async" alt="강의자료 ' + n + '쪽" />' +
        "<span>" + n + "</span></button>";
    }).join("");
    // 지금 보고 있는 쪽 표시
    if ("IntersectionObserver" in window) {
      var pos = $("#book-pos"), hideT;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          var n = +e.target.getAttribute("data-zoom-page"), s = sectionOf(n);
          pos.textContent = n + " / " + PAGES.length + (s && s[2] ? " · " + s[2].split(" (")[0] : "");
          pos.classList.add("show"); clearTimeout(hideT);
          hideT = setTimeout(function () { pos.classList.remove("show"); }, 1600);
        });
      }, { rootMargin: "-45% 0px -50% 0px" });
      $$(".book-page").forEach(function (b) { io.observe(b); });
    }
  }
  document.addEventListener("click", function (e) {
    var t = e.target.closest("[data-page]");
    if (t) {
      var n = +t.getAttribute("data-page"), el = $("#sec-" + n) || $("#page-" + n);
      // 위에 붙어 있는 차례 띠에 가리지 않도록 그만큼 덜 내려갑니다.
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - $("#book-toc").offsetHeight - 12, behavior: "smooth" });
    }
    var z = e.target.closest("[data-zoom-page]");
    if (z) openPage(+z.getAttribute("data-zoom-page"));
  });
  function openPage(n) {
    n = Math.max(1, Math.min(PAGES.length, n));
    bookAt = n;
    $("#lb-title").textContent = n + " / " + PAGES.length + "쪽";
    $("#lb-img").src = pageSrc(n);
    $("#lb-img").alt = "강의자료 " + n + "쪽";
    var wh = PAGES[n - 1];
    dlg.classList.toggle("is-wide", wh[0] > wh[1]);
    $("#lb-pager").hidden = false;
    $("#lb-prev").disabled = n <= 1; $("#lb-next").disabled = n >= PAGES.length;
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", ""); }
    setZoom(1);
  }
  $("#lb-prev").addEventListener("click", function () { if (bookAt) openPage(bookAt - 1); });
  $("#lb-next").addEventListener("click", function () { if (bookAt) openPage(bookAt + 1); });
  dlg.addEventListener("close", function () {
    // 확대 보기에서 넘긴 쪽으로 목록도 맞춰 둡니다.
    if (bookAt) { var el = $("#page-" + bookAt); if (el) el.scrollIntoView({ block: "center" }); }
  });
  document.addEventListener("keydown", function (e) {
    if (!dlg.open || !bookAt) return;
    if (e.key === "ArrowRight") openPage(bookAt + 1);
    if (e.key === "ArrowLeft") openPage(bookAt - 1);
  });
  // 확대하지 않은 상태에서 좌우로 밀면 쪽 넘기기
  (function () {
    var sx = null, sy = 0;
    lbBody.addEventListener("touchstart", function (e) { sx = e.touches.length === 1 && zoom === 1 ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, { passive: true });
    lbBody.addEventListener("touchend", function (e) {
      if (sx == null || !bookAt || zoom !== 1) return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) openPage(bookAt + (dx < 0 ? 1 : -1));
      sx = null;
    });
  })();

  /* ---------- 진입 ---------- */
  function enter(user) {
    me = user;
    $("#hello-name").textContent = user.name;
    $("#hello-org").textContent = user.org + (user.role && user.role !== "일반 참가자" ? " · " + user.role : "");
    renderHome();
    renderGroups();
    renderTimeline();
    renderPlaces();
    show("app");
    var h = location.hash.replace("#", "");
    go(VIEWS.indexOf(h) >= 0 ? h : "home");
    tick();
  }

  function topicOf(s) { return s ? C.topics[s[0]] : null; }
  var unit = function (n) { return n + "분과"; };

  /* ---------- 홈 ---------- */
  function renderHome() {
    var ni = nowInfo();
    var html = '<h3 class="card-title">나의 분과 토의' +
      (me.role && me.role !== "일반 참가자" ? '<span class="role-badge">' + esc(me.role) + "</span>" : "") + "</h3>";
    if (!me.s[0] && !me.s[1]) {
      html += '<div class="empty-note">' + (me.guest
        ? "명단 확인 없이 둘러보는 중입니다. 분과 패들렛은 본인 확인 후에만 열립니다. " + esc(C.contact) + "에서 배정을 확인해 주세요."
        : "이번 행사에서는 분과 토의 배정이 없습니다(운영 지원).") + "</div>";
    } else {
      html += '<div class="hero-sessions">';
      C.sessions.forEach(function (ss, i) {
        var t = topicOf(me.s[i]);
        if (!t) return;
        var now = ni.isDay && ni.m >= mins(ss.start) && ni.m < mins(ss.end);
        html += '<div class="hs' + (now ? " is-now" : "") + '">' +
          '<div class="hs-time">' + ss.label + "<small>" + ss.time + "</small></div>" +
          '<div class="hs-body"><b>' + t.icon + " " + unit(me.s[i][1]) + " · " + esc(t.short) + "</b><span>📍 " + esc(t.room) + "</span></div>" +
          '<a class="btn" href="' + esc(t.padlet) + '" target="_blank" rel="noopener">패들렛 열기 ↗</a></div>';
      });
      html += "</div>";
    }
    $("#home-groups").innerHTML = html;

    var L = C.links;
    var items = [
      isOpen(C.rounding) ? ["go:rounding", "🏫", "교실 라운딩", "12:30–14:00 · 교실 19곳", "#FDE7EF"]
        : ["go:rounding", "🔒", "교실 라운딩", C.rounding.openLabel || "공개 예정", "#FDE7EF"],
      ["coffee", "☕", "커피 주문", "덕희 바리스타 커피&차", "#F5E6D3"],
      ["survey", "📝", "만족도 조사", "의견을 남겨 주세요", "#E3EEFF"],
      bookOpen() ? ["go:book", "📚", "강의자료", "바로 보기·내려받기", "#E6F4EA"]
        : ["go:book", "🔒", "강의자료", (C.book && C.book.openLabel) || "공개 예정", "#E6F4EA"],
      ["img:schedule", "🗓️", "일정표", "이미지로 보기", "#FFF2CC"],
      ["mapTransit", "🗺️", "길찾기", "네이버지도", "#E8F7F1"],
      ["img:campus", "🏫", "캠퍼스 안내도", "이미지로 보기", "#F3E8FF"],
    ];
    $("#link-grid").innerHTML = items.map(function (it) {
      if (it[0].indexOf("go:") === 0) {
        return '<button type="button" class="link-btn" data-go="' + it[0].slice(3) + '"><span class="ico" style="background:' + it[4] + '">' + it[1] +
          "</span><b>" + it[2] + "</b><small>" + it[3] + "</small></button>";
      }
      if (it[0].indexOf("img:") === 0) {
        return '<button type="button" class="link-btn" data-open-img="' + it[0].slice(4) + '"><span class="ico" style="background:' + it[4] + '">' + it[1] +
          "</span><b>" + it[2] + "</b><small>" + it[3] + "</small></button>";
      }
      var url = L[it[0]];
      return '<a class="link-btn' + (url ? "" : " is-disabled") + '" href="' + esc(url || "#") + '"' +
        (url ? ' target="_blank" rel="noopener"' : ' aria-disabled="true"') + ">" +
        '<span class="ico" style="background:' + it[4] + '">' + it[1] + "</span><b>" + it[2] + "</b><small>" + it[3] + "</small></a>";
    }).join("");
  }

  /* ---------- 다음 일정 / 진행률 ---------- */
  /* 시간대별로 함께 보여 줄 버튼 */
  function actionsFor(r) {
    var b = [];
    var idx = r[4] === "s1" ? 0 : r[4] === "s2" ? 1 : -1;
    if (idx >= 0) {
      var t = topicOf(me.s[idx]);
      if (t) b.push('<a class="btn btn-primary" href="' + esc(t.padlet) + '" target="_blank" rel="noopener">' + esc(t.short) + " 패들렛 ↗</a>");
      b.push('<button type="button" class="btn btn-soft" data-open-img="campus">장소 안내도 🔍</button>');
    } else if (r[4] === "reg") {
      b.push('<button type="button" class="btn btn-primary" data-go="map">오시는 길</button>');
      if (C.links.coffee) b.push('<a class="btn btn-soft" href="' + esc(C.links.coffee) + '" target="_blank" rel="noopener">커피 주문 ↗</a>');
    } else if (r[4] === "round") {
      b.push('<button type="button" class="btn btn-primary" data-go="rounding">교실 라운딩 안내</button>');
      b.push('<button type="button" class="btn btn-soft" data-open-img="floorplan">배치도 🔍</button>');
    } else if (r[4] === "lunch") {
      b.push('<button type="button" class="btn btn-primary" data-open-img="campus">캠퍼스 안내도 🔍</button>');
      b.push('<button type="button" class="btn btn-soft" data-go="rounding">다음: 교실 라운딩</button>');
    } else if (r[4] === "close") {
      if (C.links.survey) b.push('<a class="btn btn-primary" href="' + esc(C.links.survey) + '" target="_blank" rel="noopener">만족도 조사 ↗</a>');
    } else if (r[4] === "break" && C.links.coffee) {
      b.push('<a class="btn btn-soft" href="' + esc(C.links.coffee) + '" target="_blank" rel="noopener">커피 주문 ↗</a>');
    }
    return b;
  }
  var rel = function (n) { return n >= 60 ? Math.floor(n / 60) + "시간 " + (n % 60 ? (n % 60) + "분 " : "") : n + "분 "; };

  function renderNext() {
    var ni = nowInfo(), el = $("#next-card");
    var S = C.schedule, first = S[0], last = S[S.length - 1];
    var html, btns = [], finished = false;
    var delayNote = +C.delayMin > 0 ? '<span class="delay">현장 진행 ' + (+C.delayMin) + "분 지연</span>" : "";
    var photoNote = C.photoNotice ? '<p class="next-note"><i aria-hidden="true">📷</i><span>' + esc(C.photoNotice) + "</span></p>" : "";

    if (!ni.isDay && ni.before) {
      var dd = Math.round((new Date(C.date + "T00:00:00") - new Date(ni.date.toDateString())) / 86400000);
      html = '<span class="next-label">D-' + dd + "</span>" +
        '<p class="next-title">' + esc(C.dateLabel) + "</p>" +
        '<p class="next-meta">09:30부터 ' + esc(C.venue) + "에서 등록과 명찰 배부가 시작됩니다.</p>" + photoNote;
      btns.push('<button type="button" class="btn btn-primary" data-go="map">오시는 길</button>');
      btns.push('<button type="button" class="btn btn-soft" data-go="schedule">전체 일정</button>');
    } else if (!ni.isDay || ni.m >= mins(last[1])) {
      finished = true;
      html = '<span class="next-label">행사 종료</span><p class="next-title">참여해 주셔서 감사합니다 🙏</p>' +
        '<p class="next-meta">명찰을 반납하고 기념품을 받아 가세요' + (C.giftPlace ? " (" + esc(C.giftPlace) + ")" : "") + ". 만족도 조사에도 꼭 참여해 주세요.</p>";
      if (C.links.survey) btns.push('<a class="btn btn-primary" href="' + esc(C.links.survey) + '" target="_blank" rel="noopener">만족도 조사 ↗</a>');
    } else {
      var cur = null, nxt = null;
      S.forEach(function (r) {
        if (ni.m >= mins(r[0]) && ni.m < mins(r[1])) cur = r;
        if (!nxt && mins(r[0]) > ni.m) nxt = r;
      });
      if (!cur) {
        // 행사 당일, 시작 전
        var left = mins(first[0]) - ni.m;
        html = '<span class="next-label">오늘 · ' + rel(left) + "후 시작</span>" +
          '<p class="next-title">' + esc(first[2]) + "</p>" +
          '<p class="next-meta">' + first[0] + " · " + esc(first[3]) + "</p>" + photoNote;
        btns = actionsFor(first);
      } else {
        var total = mins(cur[1]) - mins(cur[0]), done = ni.m - mins(cur[0]);
        var pct = Math.max(0, Math.min(100, (done / total) * 100));
        // 휴식·이동 시간이고 곧 분과 토의라면 다음 분과 안내를 앞세웁니다.
        var focus = cur[4] === "break" && nxt && (nxt[4] === "s1" || nxt[4] === "s2") ? nxt : cur;
        html = '<span class="next-label live"><i></i>지금 진행 중</span>' +
          '<p class="next-title">' + esc(cur[2]) + "</p>" +
          '<p class="next-meta">' + cur[0] + "–" + cur[1] + " · " + esc(personal(cur) || cur[3] || " ") + "</p>" +
          (cur === first ? photoNote : "") +
          (cur[4] === "close" && C.giftPlace ? '<p class="next-meta">🎁 명찰 반납·기념품: ' + esc(C.giftPlace) + "</p>" : "") +
          '<div class="progress" role="progressbar" aria-valuenow="' + Math.round(pct) + '" aria-valuemin="0" aria-valuemax="100" aria-label="현재 순서 진행률"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
          '<p class="remain">' + (mins(cur[1]) - ni.m) + "분 남음</p>";
        if (nxt) {
          var p = personal(nxt);
          html += '<div class="next-up' + (p ? " is-mine" : "") + '"><span>다음</span><div><b>' + nxt[0] + " " + esc(nxt[2]) + "</b>" +
            "<small>" + esc(p ? "내 배정 → " + p : nxt[3]) + "</small></div><em>" + rel(mins(nxt[0]) - ni.m) + "후</em></div>";
        }
        btns = actionsFor(focus);
      }
    }
    if (!btns.length) btns.push('<button type="button" class="btn btn-soft" data-go="schedule">전체 일정</button>');
    el.className = "card card-next" + (finished ? " is-done" : "");
    el.innerHTML = delayNote + html + '<div class="btn-row">' + btns.join("") + "</div>";
  }
  function personal(r) {
    var idx = r[4] === "s1" ? 0 : r[4] === "s2" ? 1 : -1;
    if (idx < 0 || !me || !me.s[idx]) return "";
    var t = topicOf(me.s[idx]);
    return unit(me.s[idx][1]) + " " + t.short + " · " + t.room;
  }

  /* ---------- 내 분과 ---------- */
  function renderGroups() {
    var html = "";
    C.sessions.forEach(function (ss, i) {
      var t = topicOf(me.s[i]);
      if (!t) {
        html += '<div class="sc" style="--c:#7b8a82"><div class="sc-head"><span class="em">🗂️</span><div><small>' + ss.label + " · " + ss.time +
          "</small><h4>배정 정보 없음</h4></div></div><div class=\"sc-body\"><p class=\"muted\">" +
          (me.guest ? "본인 확인을 하면 배정된 분과와 패들렛 버튼이 표시됩니다." : "분과 토의 시간에는 운영 지원 업무가 배정되어 있습니다.") +
          "</p></div></div>";
        return;
      }
      html += '<div class="sc" style="--c:' + t.color + '">' +
        '<div class="sc-head"><span class="em">' + t.icon + "</span><div><small>" + ss.label + " · " + ss.time + "</small><h4>" + unit(me.s[i][1]) + " · " + esc(t.short) + "</h4></div></div>" +
        '<div class="sc-body"><dl class="kv"><dt>분과 주제</dt><dd>' + esc(t.name) + "</dd><dt>장소</dt><dd>" + esc(t.room) + "</dd><dt>분과장</dt><dd>" + esc(t.leader) + "</dd></dl>" +
        '<a class="btn btn-primary btn-xl" href="' + esc(t.padlet) + '" target="_blank" rel="noopener">' + esc(t.short) + " 패들렛 참여하기 ↗</a></div></div>";
    });
    $("#session-cards").innerHTML = html;
  }

  /* ---------- 일정 ---------- */
  function renderTimeline() {
    var ni = nowInfo();
    $("#timeline").innerHTML = C.schedule.map(function (r) {
      var cls = "tl", style = "", sub = r[3];
      var p = personal(r);
      if (p) {
        cls += " is-mine"; sub = "내 배정 → " + p;
        var t = topicOf(me.s[r[4] === "s1" ? 0 : 1]); style = ' style="--c:' + t.color + '"';
      }
      if (ni.isDay && ni.m >= mins(r[0]) && ni.m < mins(r[1])) cls += " is-now";
      else if ((ni.isDay && ni.m >= mins(r[1])) || (!ni.isDay && !ni.before)) cls += " is-past";
      return '<li class="' + cls + '"' + style + '><div class="tl-time">' + r[0] + "<small>~" + r[1] + "</small></div><div><b>" + esc(r[2]) + "</b>" + (sub ? "<span>" + esc(sub) + "</span>" : "") + "</div></li>";
    }).join("");
  }

  function renderPlaces() {
    $("#places").innerHTML = C.places.map(function (p) {
      return '<li><span class="n">' + esc(p[0]) + "</span><div><b>" + esc(p[1]) + "</b><small>" + esc(p[2]) + "</small></div></li>";
    }).join("");
  }

  function tick() {
    if (!me) return;
    renderNext();
    clearTimeout(tick._t);
    refreshBookLock();
    tick._t = setTimeout(function () { if (!me) return; renderHome(); renderTimeline(); tick(); }, 60000);
  }

  /* ---------- 자동 로그인 ---------- */
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && saved.name) enter(saved);
  } catch (x) {}
})();
