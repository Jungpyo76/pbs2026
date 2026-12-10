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
  var finePointer = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;
  $("#go-login").addEventListener("click", function () {
    show("login");
    if (finePointer) setTimeout(function () { $("#in-name").focus(); }, 300);
  });
  $("#back-splash").addEventListener("click", function () { show("splash"); });

  $("#in-phone").addEventListener("input", function (e) { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); });

  $("#login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("#in-name").value.trim();
    var last4 = $("#in-phone").value.trim();
    var err = $("#login-error");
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
    me = null;
    $("#login-form").reset();
    $("#in-remember").checked = true;
    show("splash");
  }
  $("#logout").addEventListener("click", logout);
  $("#logout-m").addEventListener("click", logout);

  /* ---------- 탭 ---------- */
  function go(view) {
    $$(".view").forEach(function (v) { v.classList.toggle("is-active", v.getAttribute("data-view") === view); });
    $$(".nav-item, .tab").forEach(function (b) { b.classList.toggle("is-active", b.getAttribute("data-view") === view); });
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (history.replaceState) history.replaceState(null, "", "#" + view);
  }
  $$(".nav-item, .tab").forEach(function (b) { b.addEventListener("click", function () { go(b.getAttribute("data-view")); }); });
  window.addEventListener("hashchange", function () {
    var h = location.hash.replace("#", "");
    if (me && ["home", "group", "schedule", "map"].indexOf(h) >= 0) go(h);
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
    schedule: ["일정표", "assets/schedule.jpg?v=20261211", "컨퍼런스 일정표 (확대)", false],
  };
  var dlg = $("#img-dialog");
  function openImg(key) {
    var m = IMGS[key];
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
    go(["home", "group", "schedule", "map"].indexOf(h) >= 0 ? h : "home");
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
      ["coffee", "☕", "커피 주문", "덕희 바리스타 커피&차", "#F5E6D3"],
      ["survey", "📝", "만족도 조사", "의견을 남겨 주세요", "#E3EEFF"],
      ["handbook", "📚", "강의자료 다운로드", "발표·강의 자료", "#E6F4EA"],
      ["img:schedule", "🗓️", "일정표", "이미지로 보기", "#FFF2CC"],
      ["mapTransit", "🗺️", "길찾기", "네이버지도", "#E8F7F1"],
      ["img:campus", "🏫", "캠퍼스 안내도", "이미지로 보기", "#F3E8FF"],
    ];
    $("#link-grid").innerHTML = items.map(function (it) {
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
    } else if (r[4] === "lunch" || r[4] === "round") {
      b.push('<button type="button" class="btn btn-primary" data-open-img="campus">캠퍼스 안내도 🔍</button>');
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

    if (!ni.isDay && ni.before) {
      var dd = Math.round((new Date(C.date + "T00:00:00") - new Date(ni.date.toDateString())) / 86400000);
      html = '<span class="next-label">D-' + dd + "</span>" +
        '<p class="next-title">' + esc(C.dateLabel) + "</p>" +
        '<p class="next-meta">09:30부터 ' + esc(C.venue) + "에서 등록과 명찰 배부가 시작됩니다.</p>";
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
          '<p class="next-meta">' + first[0] + " · " + esc(first[3]) + "</p>";
        btns = actionsFor(first);
      } else {
        var total = mins(cur[1]) - mins(cur[0]), done = ni.m - mins(cur[0]);
        var pct = Math.max(0, Math.min(100, (done / total) * 100));
        // 휴식·이동 시간이고 곧 분과 토의라면 다음 분과 안내를 앞세웁니다.
        var focus = cur[4] === "break" && nxt && (nxt[4] === "s1" || nxt[4] === "s2") ? nxt : cur;
        html = '<span class="next-label live"><i></i>지금 진행 중</span>' +
          '<p class="next-title">' + esc(cur[2]) + "</p>" +
          '<p class="next-meta">' + cur[0] + "–" + cur[1] + " · " + esc(personal(cur) || cur[3] || " ") + "</p>" +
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
    tick._t = setTimeout(function () { renderHome(); renderTimeline(); tick(); }, 60000);
  }

  /* ---------- 자동 로그인 ---------- */
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && saved.name) enter(saved);
  } catch (x) {}
})();
