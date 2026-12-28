/* "Download worksheets" on a custom lesson's landing page (Tell Time, Shapes), the same control lesson-player.html shows
   (owner, 2026-12-28: "Where's the worksheets?"). Grade pills K to 5, then the download button. Inside the site the page
   asks the site, which checks the free family account and opens /worksheets/<slug>.html?grade=N (or shows Join);
   opened alone, the worksheet page does its own check.

   CCSWorksheet.mount({ slug, file, host, grade })
     slug  the lesson id in the site's LESSONS list ("tell-time")
     file  "worksheets/<slug>.html"
     host  the element to put the control in (the banner text)
     grade () => the lesson's current grade 0-5, followed until a pill is picked here
   Returns { paint } so the lesson can repaint when its own grade changes. */
(function(){
  "use strict";
  var NAMES = ["Kindergarten", "1st grade", "2nd grade", "3rd grade", "4th grade", "5th grade"];
  var SHORT = ["K", "1st", "2nd", "3rd", "4th", "5th"];
  var FILE_OK = /^worksheets\/[a-z0-9-]+\.html$/;
  var CSS = ".wsheet{ margin:10px 0 0; display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; }"
    + ".wsheet[hidden]{ display:none; }"
    + ".wsl{ font:800 13px 'Plus Jakarta Sans',system-ui,sans-serif; color:#1E2226; margin-right:2px; }"
    + ".wsg{ display:inline-flex; border:2px solid #1E2226; border-radius:999px; overflow:hidden; background:#fff; }"
    + ".wsg button{ min-width:32px; height:30px; padding:0 9px; border:0; border-left:2px solid #1E2226; background:#fff; color:#1E2226; font:800 13px 'Plus Jakarta Sans',system-ui,sans-serif; cursor:pointer; }"
    + ".wsg button:first-child{ border-left:0; }"
    + ".wsg button[aria-pressed='true']{ background:#F2C230; }"
    + ".wsg button:hover:not([aria-pressed='true']){ background:#FFF4D2; }"
    + ".wsdl{ width:34px; height:34px; display:grid; place-items:center; padding:0; border:2px solid #1E2226; border-radius:999px; background:#1273B0; color:#fff; cursor:pointer; }"
    + ".wsdl svg{ width:18px; height:18px; }"
    + ".wsdl:hover{ background:#0E5F93; }"
    + ".wsg button:focus-visible, .wsdl:focus-visible{ outline:3px solid #F2C230; outline-offset:2px; }"
    + ".wsnote{ font:700 12px 'Plus Jakarta Sans',system-ui,sans-serif; color:#616A70; }";

  function mount(o){
    if (!o || !o.host || !FILE_OK.test(o.file || "")) return { paint: function(){} };
    if (!document.getElementById("wsCss")){ var st = document.createElement("style"); st.id = "wsCss"; st.textContent = CSS; document.head.appendChild(st); }
    var inside = (function(){ try { return window.parent !== window; } catch (_e){ return true; } })();
    var toParent = function(msg){ if (!inside) return; try { window.parent.postMessage(msg, "*"); } catch (_e){ /* opened on its own */ } };
    var family = null, picked = null;
    var wrap = document.createElement("div");
    wrap.className = "wsheet";
    wrap.innerHTML = '<span class="wsl">Download worksheets</span><div class="wsg" role="group" aria-label="Worksheet grade"></div>'
      + '<button type="button" class="wsdl"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>'
      + '<span class="wsnote" hidden>Free with a family account</span>';
    o.host.appendChild(wrap);
    var pills = wrap.querySelector(".wsg"), btn = wrap.querySelector(".wsdl"), note = wrap.querySelector(".wsnote");
    var gradeNow = function(){ var g = picked === null ? Number(o.grade ? o.grade() : 0) : picked; return g >= 0 && g <= 5 ? Math.floor(g) : 0; };
    function paint(){
      var g = gradeNow();
      pills.innerHTML = SHORT.map(function(s, i){ return '<button type="button" data-wg="' + i + '" aria-pressed="' + (i === g) + '" aria-label="' + NAMES[i] + ' worksheet">' + s + "</button>"; }).join("");
      btn.setAttribute("aria-label", "Download the " + NAMES[g] + " worksheet (PDF)");
      btn.title = family === false ? "Free with a family account" : "Download PDF";
      note.hidden = family !== false;
    }
    pills.addEventListener("click", function(ev){
      var b = ev.target.closest("button[data-wg]");
      if (!b) return;
      picked = Number(b.dataset.wg);
      paint();
      var again = pills.querySelector('[data-wg="' + picked + '"]');
      if (again) again.focus();
    });
    btn.addEventListener("click", function(){
      var g = gradeNow();
      if (inside) toParent({ ccsWorksheet: { lesson: o.slug, grade: g } });
      else window.open("/" + o.file + "?grade=" + g, "_blank", "noopener");
    });
    if (inside){
      window.addEventListener("message", function(ev){
        if (ev.source !== window.parent) return;
        var d = ev.data;
        if (!d || d.ccsWorksheet !== "status") return;
        family = d.ok === true;
        paint();
      });
      toParent({ ccsWorksheet: "status" });
    }
    paint();
    return { paint: paint };
  }
  window.CCSWorksheet = { mount: mount };
})();
