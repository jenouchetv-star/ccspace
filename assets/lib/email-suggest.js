/* Email suggestions on every email field (owner, 2026-12-17: "SITE WIDE, any form fields that requires an email address
   make sure that when the user types in "@" then auto suggest/auto complete the email client in the form").
   Type "sam@" and a short list offers sam@gmail.com, sam@yahoo.com ... ; typing more narrows it ("sam@ho" -> hotmail.com).
   Tap or click one, or use the arrow keys and Enter, and the field is filled in. Works on any <input type="email"> on the
   page, including ones added later (the site draws most forms on the fly); a field can opt out with data-no-suggest.
   Nothing typed is kept anywhere: the list is built from a fixed set of services each time. Loaded by index.html,
   kiosk/index.html and the Studio apps. */
(function(){
  "use strict";
  /* BEGIN pure */
  var DOMAINS = ["gmail.com", "yahoo.com", "icloud.com", "outlook.com", "hotmail.com", "aol.com"];
  function suggest(value){
    var v = String(value == null ? "" : value).trim();
    var at = v.indexOf("@");
    if (at < 1 || v.indexOf("@", at + 1) !== -1) return [];
    var name = v.slice(0, at), typed = v.slice(at + 1).toLowerCase();
    if (DOMAINS.indexOf(typed) !== -1) return [];
    return DOMAINS.filter(function(d){ return d.indexOf(typed) === 0; }).map(function(d){ return name + "@" + d; });
  }
  /* END pure */
  if (typeof document === "undefined") return;

  var css = ".ccs-esug{position:fixed;z-index:2147483000;margin:0;padding:6px;list-style:none;background:#fff;border:2.5px solid #1E2226;"
    + "border-radius:12px;box-shadow:4px 4px 0 #1E2226;font:inherit;max-height:280px;overflow-y:auto;box-sizing:border-box;"
    + "animation:ccs-esug-in .14s cubic-bezier(.2,.8,.2,1)}"
    + "@keyframes ccs-esug-in{from{opacity:0;transform:translateY(-4px)}}"
    + ".ccs-esug li{display:flex;align-items:center;min-height:44px;padding:0 12px;border-radius:8px;cursor:pointer;color:#1E2226;"
    + "font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".ccs-esug li span{color:#5A6168}.ccs-esug li b{font-weight:800}"
    + ".ccs-esug li[aria-selected=true],.ccs-esug li:hover{background:#E1F0F9}"
    + "@media (prefers-reduced-motion:reduce){.ccs-esug{animation:none}}";
  var style = document.createElement("style");
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  var list = null, field = null, items = [], active = -1, uid = 0;

  function isEmailField(el){
    return el && el.tagName === "INPUT" && (el.type === "email") && !el.hasAttribute("data-no-suggest") && !el.readOnly && !el.disabled;
  }
  function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]; }); }

  function close(){
    if (list){ list.remove(); list = null; }
    if (field){ field.setAttribute("aria-expanded", "false"); field.removeAttribute("aria-activedescendant"); }
    items = []; active = -1;
  }
  function place(){
    if (!list || !field) return;
    var r = field.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > window.innerHeight){ close(); return; }
    list.style.left = Math.max(4, r.left) + "px";
    list.style.minWidth = r.width + "px";
    list.style.maxWidth = Math.max(r.width, Math.min(360, window.innerWidth - 8)) + "px";
    var below = window.innerHeight - r.bottom;
    if (below < 200 && r.top > below){ list.style.top = ""; list.style.bottom = (window.innerHeight - r.top + 6) + "px"; }
    else { list.style.bottom = ""; list.style.top = (r.bottom + 6) + "px"; }
  }
  function mark(i){
    active = i;
    if (!list) return;
    Array.prototype.forEach.call(list.children, function(li, k){ li.setAttribute("aria-selected", String(k === i)); });
    if (i >= 0){ field.setAttribute("aria-activedescendant", list.children[i].id); list.children[i].scrollIntoView({ block: "nearest" }); }
    else field.removeAttribute("aria-activedescendant");
  }
  function open(el, found){
    if (field && field !== el) close();
    field = el;
    if (!el.id) el.id = "ccs-esug-field-" + (++uid);
    if (!list){
      list = document.createElement("ul");
      list.className = "ccs-esug";
      list.id = "ccs-esug-list";
      list.setAttribute("role", "listbox");
      list.setAttribute("aria-label", "Email suggestions");
      /* a tap or click picks without taking the cursor out of the field */
      list.addEventListener("pointerdown", function(e){ e.preventDefault(); });
      list.addEventListener("mousedown", function(e){ e.preventDefault(); });
      list.addEventListener("click", function(e){
        var li = e.target.closest("li");
        if (li) pick(+li.getAttribute("data-i"));
      });
      (el.closest("dialog[open]") || document.body).appendChild(list);
    }
    items = found;
    var at = found[0].indexOf("@");
    list.innerHTML = found.map(function(a, i){
      return '<li role="option" id="ccs-esug-' + i + '" data-i="' + i + '" aria-selected="false"><span>' + esc(a.slice(0, at + 1)) + '</span><b>' + esc(a.slice(at + 1)) + '</b></li>';
    }).join("");
    el.setAttribute("aria-autocomplete", "list");
    el.setAttribute("aria-controls", "ccs-esug-list");
    el.setAttribute("aria-expanded", "true");
    mark(-1);
    place();
  }
  function pick(i){
    if (!field || !items[i]) return;
    var el = field, value = items[i];
    close();
    /* set it the way typing would, so the page's own listeners (and frameworks) see the change */
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    if (setter && setter.set) setter.set.call(el, value); else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.focus();
    try { el.setSelectionRange(value.length, value.length); } catch(_e){ /* type=email has no selection API in some browsers */ }
  }
  function update(el){
    var found = suggest(el.value);
    if (found.length) open(el, found); else if (field === el) close();
  }

  document.addEventListener("input", function(e){
    var el = e.target;
    if (!isEmailField(el)) return;
    update(el);   /* after a pick the address is complete, so this closes the list */
  }, true);
  document.addEventListener("keydown", function(e){
    if (!list || e.target !== field) return;
    if (e.key === "ArrowDown"){ e.preventDefault(); mark(active < items.length - 1 ? active + 1 : 0); }
    else if (e.key === "ArrowUp"){ e.preventDefault(); mark(active > 0 ? active - 1 : items.length - 1); }
    else if (e.key === "Enter" && active >= 0){ e.preventDefault(); e.stopPropagation(); pick(active); }
    else if (e.key === "Tab" && active >= 0){ e.preventDefault(); pick(active); }
    else if (e.key === "Escape"){ e.stopPropagation(); close(); }
  }, true);
  document.addEventListener("focusout", function(e){ if (e.target === field) setTimeout(function(){ if (document.activeElement !== field) close(); }, 0); }, true);
  window.addEventListener("resize", place);
  document.addEventListener("scroll", place, true);
})();
