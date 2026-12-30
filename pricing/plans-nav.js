/* Plans & Pricing navigation (DRAFT, owner 2026-12-29). One source for the three plan pages:
   - the For Grown-Ups menu in the header, with the new Plans & Pricing column (Family account moves into it as Family Plan)
   - the sub-menu row of the three plan pages under the header
   A page marks its place with <body data-plans="pricing|family|schools">, an empty <span id="pnMenu"></span> in the
   header nav, and an empty <div id="pnSub"></div> after the header. Styles: plans-nav.css. */
(function(){
  "use strict";
  var ICON = {
    guide: '<path d="M10 2v8l3-3 3 3V2"/><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>',
    news: '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8"/><path d="M15 18h-5"/><path d="M10 6h8v4h-8V6Z"/>',
    sheets: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    school: '<path d="M14 22v-4a2 2 0 1 0-4 0v4"/><path d="m18 10 3.447 1.724a1 1 0 0 1 .553.894V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-7.382a1 1 0 0 1 .553-.894L6 10"/><path d="M18 5v17"/><path d="m4 6 7.106-3.553a2 2 0 0 1 1.788 0L20 6"/><path d="M6 5v17"/><circle cx="12" cy="9" r="2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    sparkles: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    briefcase: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
    teacher: '<path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/>',
    down: '<path d="m6 9 6 6 6-6"/>'
  };
  function svg(name){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>'; }

  /* the three plan pages, in menu order */
  var PLAN_PAGES = [
    { id: "pricing", href: "/pricing/",         label: "Plans & Pricing",       icon: "tag" },
    { id: "family",  href: "/pricing/family/",  label: "Family Plan",           icon: "house" },
    { id: "teachers", href: "/pricing/teachers/", label: "Teachers & Classrooms", icon: "teacher" },
    { id: "schools", href: "/pricing/schools/", label: "Schools & Districts", icon: "school" }
  ];
  var COLS = [
    { h: "For grown-ups", items: [
      { href: "/grown-ups", label: "Parent & Teacher Guide", icon: "guide" },
      { href: "/grown-ups/articles", label: "News & Articles", icon: "news" },
      { href: "/grown-ups/worksheets", label: "Worksheets", icon: "sheets" },
      { href: "/grown-ups/help", label: "Help and Support", icon: "help" } ] },
    { h: "Plans & Pricing", cls: "pn-plans", items: PLAN_PAGES },
    { h: "About us", items: [
      { href: "/about/team", label: "About Us", icon: "info" },
      { href: "/about/mission", label: "Our Mission", icon: "target" },
      { href: "/about/vision", label: "Our Vision", icon: "eye" },
      { href: "/about/steamm", label: "STEAMM Methodology", icon: "sparkles" } ] },
    { h: "Get in touch", items: [
      { href: "/grown-ups/contact", label: "Contact Us", icon: "mail" },
      { href: "/about/business", label: "Business Inquiries", icon: "briefcase" } ] }
  ];
  function esc(s){ return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }
  var here = document.body.getAttribute("data-plans") || "";

  function link(i){
    return '<a class="pn-link" href="' + i.href + '"' + (i.id && i.id === here ? ' aria-current="page"' : "") + '>' + svg(i.icon) + esc(i.label) + '</a>';
  }
  var menu = document.getElementById("pnMenu");
  if (menu){
    var item = document.createElement("span");
    item.className = "pn-item";
    item.innerHTML = '<button type="button" class="pn-trigger" aria-expanded="false" aria-current="page">For Grown-Ups' + svg("down") + '</button>'
      + '<div class="pn-tray" role="group" aria-label="For Grown-Ups, Plans & Pricing, About and Get in touch pages"><div class="pn-cols">'
      + COLS.map(function(c){ return '<div class="pn-col' + (c.cls ? " " + c.cls : "") + '"><p class="pn-h">' + esc(c.h) + '</p>' + c.items.map(link).join("") + '</div>'; }).join("")
      + '</div><a class="pn-link pn-foot" href="/shop">' + svg("bag") + 'Shop</a></div>';
    menu.replaceWith(item);
    var btn = item.querySelector(".pn-trigger");
    btn.addEventListener("click", function(){ var open = !item.classList.contains("open"); item.classList.toggle("open", open); btn.setAttribute("aria-expanded", String(open)); });
    document.addEventListener("click", function(e){ if (!item.contains(e.target)){ item.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", function(e){ if (e.key === "Escape"){ item.classList.remove("open"); btn.setAttribute("aria-expanded", "false"); } });
  }
  var sub = document.getElementById("pnSub");
  if (sub){
    sub.className = "pn-sub";
    sub.innerHTML = '<nav aria-label="Plans & Pricing pages">' + PLAN_PAGES.map(function(p){
      return '<a href="' + p.href + '"' + (p.id === here ? ' aria-current="page"' : "") + '>' + esc(p.label) + '</a>';
    }).join("") + '</nav>';
  }
})();
