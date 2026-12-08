// Protection anti-clickjacking (complément : l'en-tête X-Frame-Options / frame-ancestors
// ne peut pas être envoyé par GitHub Pages)
if (window.top !== window.self) {
  window.top.location = window.self.location.href;
}

// Animations désactivées si l'utilisateur a demandé à les réduire (réglage du système)
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Transitions fluides entre deux états de la page (navigateurs récents seulement)
const canViewTransition = typeof document.startViewTransition === 'function' && !reduceMotion;

// Crée un élément avec une classe et un texte (textContent : jamais interprété comme du HTML)
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const inViewport = (node) => {
  const r = node.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
};

// ===================================================
// LANGUE
// ===================================================
const toggleBtn = document.getElementById('lang-toggle');
const isEnglish = () => document.body.classList.contains('lang-en');

toggleBtn.addEventListener('click', () => {
  const en = document.body.classList.toggle('lang-en');
  document.getElementById('lang-label').textContent = en ? 'Français' : 'English';
  document.documentElement.lang = en ? 'en' : 'fr';
  renderCalendars();
  updateNextFree();
  positionPill(false);
  if (lightbox.classList.contains('active')) updateCaption();
});

// ===================================================
// THÈME CLAIR / SOMBRE (« soirée au coin du feu »)
// ===================================================
const themeBtn = document.getElementById('theme-toggle');
const currentTheme = () => document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

function updateThemeButton() {
  const dark = currentTheme() === 'dark';
  themeBtn.setAttribute('aria-label', dark ? 'Passer en mode clair' : 'Passer en mode sombre');
  themeBtn.setAttribute('aria-pressed', String(dark));
}

themeBtn.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  const apply = () => {
    if (window.setSiteTheme) window.setSiteTheme(next);
    else document.documentElement.setAttribute('data-theme', next);
    updateThemeButton();
  };
  if (!canViewTransition) { apply(); return; }

  // Le nouveau thème s'étend en cercle depuis le bouton
  const r = themeBtn.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const root = document.documentElement;
  root.classList.add('theme-vt');
  const transition = document.startViewTransition(apply);
  transition.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 750, easing: 'cubic-bezier(.2, .7, .2, 1)', pseudoElement: '::view-transition-new(root)' }
    );
  }).catch(() => {});
  transition.finished.finally(() => root.classList.remove('theme-vt'));
});

if (window.matchMedia) {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateThemeButton);
}
updateThemeButton();

// ===================================================
// ACCUEIL : titre mot à mot + diaporama
// ===================================================
const hero        = document.querySelector('.hero');
const heroLink    = document.querySelector('.hero-photo');
const heroContent = document.querySelector('.hero-content');
const heroTitle   = document.querySelector('.hero h1');

// Chaque mot du titre apparaît l'un après l'autre
if (!reduceMotion) {
  heroTitle.querySelectorAll(':scope > span').forEach(span => {
    const words = span.textContent.trim().split(/\s+/);
    span.textContent = '';
    words.forEach((word, i) => {
      const w = el('span', 'w', word);
      w.style.setProperty('--i', i);
      span.appendChild(w);
      if (i < words.length - 1) span.appendChild(document.createTextNode(' '));
    });
  });
}
heroTitle.classList.add('split');

// Diaporama en fondu enchaîné, avec un lent mouvement de caméra différent sur chaque photo
const slides = Array.from(heroLink.querySelectorAll('.hero-slide'));
const KEN_BURNS = ['kb-a', 'kb-b', 'kb-c'];
let slideIndex = 0;
let heroVisible = true;

function loadSlide(slide) {
  if (slide && slide.dataset.src && !slide.getAttribute('src')) slide.src = slide.dataset.src;
}

function goToSlide(n) {
  const prev = slides[slideIndex];
  const nextIndex = (n + slides.length) % slides.length;
  const next = slides[nextIndex];
  loadSlide(next);
  next.decode().then(() => {
    slideIndex = nextIndex;
    KEN_BURNS.forEach(c => next.classList.remove(c));
    void next.offsetWidth; // relance l'animation
    next.classList.add(KEN_BURNS[nextIndex % KEN_BURNS.length]);
    next.classList.add('is-active');
    prev.classList.remove('is-active');
    setTimeout(() => {
      if (!prev.classList.contains('is-active')) KEN_BURNS.forEach(c => prev.classList.remove(c));
    }, 1800);
    // Un clic sur l'accueil ouvre la photo affichée
    heroLink.setAttribute('href', next.getAttribute('src'));
    loadSlide(slides[(nextIndex + 1) % slides.length]);
  }).catch(() => {});
}

if (!reduceMotion && slides.length > 1) {
  const start = () => {
    loadSlide(slides[1]);
    setInterval(() => {
      if (!document.hidden && heroVisible && !lightbox.classList.contains('active')) goToSlide(slideIndex + 1);
    }, 6500);
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
}

// ===================================================
// VISIONNEUSE PHOTOS (lightbox)
// ===================================================
const links    = Array.from(document.querySelectorAll('.lightbox-link'));
const lightbox = document.getElementById('lightbox');
const img      = document.getElementById('lightbox-img');
const nextBtn  = document.getElementById('next');
const prevBtn  = document.getElementById('prev');
const closeBtn = document.getElementById('lightbox-close');
const titleEl  = document.getElementById('lightbox-title');
const countEl  = document.getElementById('lightbox-count');
let currentIndex = 0;
let loadToken = 0;

// Nom de la pièce = titre du bloc de galerie qui contient la photo (dans la langue affichée)
function roomName(link) {
  const block = link.closest('.gallery-block');
  if (!block) return '';
  const span = block.querySelector('h3 ' + (isEnglish() ? '.en' : '.fr'));
  return span ? span.textContent.trim() : '';
}

function updateCaption() {
  titleEl.textContent = roomName(links[currentIndex]);
  countEl.textContent = `${currentIndex + 1} / ${links.length}`;
}

function preload(index) {
  const link = links[(index + links.length) % links.length];
  if (link) new Image().src = link.href;
}

// Miniature affichée sur la page pour un lien (sur l'accueil : la photo du diaporama visible)
const thumbOf = (link) => link.querySelector('.hero-slide.is-active') || link.querySelector('img');

// Affiche la photo : d'abord la miniature (floutée, instantanée), puis la grande photo une fois chargée
function setImage(index, direction) {
  currentIndex = (index + links.length) % links.length;
  const link  = links[currentIndex];
  const thumb = thumbOf(link);
  const full  = link.href;
  const token = ++loadToken;

  if (thumb && thumb.naturalWidth) img.style.setProperty('--ratio', thumb.naturalWidth / thumb.naturalHeight);
  img.alt = thumb ? thumb.alt : '';

  const thumbSrc = thumb ? (thumb.currentSrc || thumb.src) : '';
  if (thumbSrc && thumbSrc !== full) {
    img.src = thumbSrc;
    img.classList.add('is-loading');
    const hi = new Image();
    hi.onload = () => {
      if (token !== loadToken) return; // l'utilisateur est déjà passé à une autre photo
      img.style.setProperty('--ratio', hi.naturalWidth / hi.naturalHeight);
      img.src = full;
      img.classList.remove('is-loading');
    };
    hi.src = full;
  } else {
    img.src = full;
    img.classList.remove('is-loading');
  }

  if (direction) {
    img.classList.remove('slide-next', 'slide-prev');
    void img.offsetWidth;
    img.classList.add(direction > 0 ? 'slide-next' : 'slide-prev');
  }

  updateCaption();
  preload(currentIndex + 1);
  preload(currentIndex - 1);
}

function openLightbox(index) {
  const thumb = thumbOf(links[index]);
  const open = () => {
    setImage(index);
    lightbox.classList.add('active');
    document.body.classList.add('lightbox-open');
    closeBtn.focus({ preventScroll: true });
  };

  if (!canViewTransition || !thumb || !inViewport(thumb)) {
    lightbox.classList.remove('vt');
    open();
    return;
  }

  // La miniature s'agrandit jusqu'au plein écran
  lightbox.classList.add('vt');
  thumb.style.viewTransitionName = 'photo';
  const transition = document.startViewTransition(() => {
    thumb.style.viewTransitionName = '';
    open();
    img.style.viewTransitionName = 'photo';
  });
  transition.finished.finally(() => { img.style.viewTransitionName = ''; });
}

function closeLightbox() {
  const link  = links[currentIndex];
  const thumb = link ? thumbOf(link) : null;
  const close = () => {
    lightbox.classList.remove('active');
    document.body.classList.remove('lightbox-open');
    img.removeAttribute('src');
    loadToken++;
  };

  if (!canViewTransition || !thumb || !inViewport(thumb) || img.classList.contains('is-loading')) {
    close();
    if (link) link.focus({ preventScroll: true });
    return;
  }

  // La photo revient se ranger à sa place dans la page
  img.style.viewTransitionName = 'photo';
  const transition = document.startViewTransition(() => {
    img.style.viewTransitionName = '';
    close();
    thumb.style.viewTransitionName = 'photo';
  });
  transition.finished.finally(() => {
    thumb.style.viewTransitionName = '';
    link.focus({ preventScroll: true });
  });
}

links.forEach((link, index) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    openLightbox(index);
  });
});

nextBtn.addEventListener('click', (e) => { e.stopPropagation(); setImage(currentIndex + 1, 1); });
prevBtn.addEventListener('click', (e) => { e.stopPropagation(); setImage(currentIndex - 1, -1); });
closeBtn.addEventListener('click', (e) => { e.stopPropagation(); closeLightbox(); });

// Clic sur le fond sombre = fermer
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox || e.target.classList.contains('lightbox-figure')) closeLightbox();
});

document.addEventListener('keydown', (e) => {
  if (!lightbox.classList.contains('active')) return;
  if (e.key === 'ArrowRight') setImage(currentIndex + 1, 1);
  if (e.key === 'ArrowLeft')  setImage(currentIndex - 1, -1);
  if (e.key === 'Escape')     closeLightbox();
});

// Balayage sur mobile
let touchStartX = 0;
lightbox.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].clientX;
}, { passive: true });

lightbox.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(dx) < 50) return;
  const dir = dx < 0 ? 1 : -1;
  setImage(currentIndex + dir, dir);
});

// ===================================================
// DÉFILEMENT : barre de lecture, menu (pastille glissante), parallaxe
// ===================================================
const toTop    = document.getElementById('toTop');
const nav      = document.querySelector('.quick-nav');
const navLinks = Array.from(nav.querySelectorAll('a'));
const navTargets = navLinks.map(a => document.querySelector(a.getAttribute('href')));

// Pastille qui glisse sous le lien de la section en cours
const pill = el('span', 'nav-pill');
pill.setAttribute('aria-hidden', 'true');
nav.prepend(pill);

// Barre de progression de lecture en haut de l'écran
const progress = el('div', 'read-progress');
progress.setAttribute('aria-hidden', 'true');
document.body.prepend(progress);

// Silhouettes de collines dont la couche arrière bouge au défilement
const hillHosts = [hero, ...document.querySelectorAll('.availability-section, .gallery, .map-section, footer')];

let activeIndex = -1;
let scrollTicking = false;

function positionPill(animate = true) {
  const a = navLinks[activeIndex];
  if (!a) { pill.classList.remove('on'); return; }
  const wasHidden = !pill.classList.contains('on');
  if (!animate || wasHidden) pill.classList.add('no-anim');
  pill.style.width = `${a.offsetWidth}px`;
  pill.style.height = `${a.offsetHeight}px`;
  pill.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
  pill.classList.add('on');
  if (!animate || wasHidden) { void pill.offsetWidth; pill.classList.remove('no-anim'); }
}

function onScroll() {
  scrollTicking = false;
  const y = window.scrollY;
  const vh = window.innerHeight;
  const maxScroll = document.documentElement.scrollHeight - vh;

  toTop.classList.toggle('show', y > 600);
  nav.classList.toggle('scrolled', nav.getBoundingClientRect().top <= 0 && y > 0);
  progress.style.transform = `scaleX(${maxScroll > 0 ? clamp(y / maxScroll, 0, 1) : 0})`;

  // Section active = la dernière dont le haut est passé sous le menu
  let active = -1;
  navTargets.forEach((target, i) => {
    if (target && target.getBoundingClientRect().top < 160) active = i;
  });
  if (y >= maxScroll - 4) active = navLinks.length - 1;
  if (active !== activeIndex) {
    activeIndex = active;
    navLinks.forEach((a, i) => a.classList.toggle('active', i === active));
    positionPill();
    // Sur mobile, le menu défile horizontalement pour garder le lien actif visible
    const a = navLinks[active];
    if (a && nav.scrollWidth > nav.clientWidth) {
      nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }

  heroVisible = y < hero.offsetHeight;
  if (reduceMotion) return;

  // Accueil : la photo défile plus lentement que la page, le titre s'efface doucement
  if (heroVisible) {
    heroLink.style.transform = `translate3d(0, ${(y * 0.3).toFixed(1)}px, 0)`;
    heroContent.style.transform = `translate3d(0, ${(y * 0.15).toFixed(1)}px, 0)`;
    heroContent.style.opacity = clamp(1 - y / (hero.offsetHeight * 0.7), 0, 1).toFixed(3);
  }

  // Collines : la couche arrière se décale selon la position à l'écran (effet de profondeur)
  hillHosts.forEach(host => {
    const r = host.getBoundingClientRect();
    const edge = host === hero ? r.bottom : r.top;
    if (edge < -150 || edge > vh + 150) return;
    host.style.setProperty('--hp', clamp(((edge - vh / 2) / vh) * 26, -6, 16).toFixed(1));
  });
}

window.addEventListener('scroll', () => {
  if (!scrollTicking) { scrollTicking = true; requestAnimationFrame(onScroll); }
}, { passive: true });
window.addEventListener('resize', () => positionPill(false));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => positionPill(false));
onScroll();

toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

// ===================================================
// CALENDRIER DISPONIBILITÉS
// ===================================================
// Les réservations sont dans reservations.json — éditez ce fichier pour les mettre à jour.
// Format : { "start": "AAAA-MM-JJ", "end": "AAAA-MM-JJ" } — les deux bornes sont INCLUSES.
// Les dates ci-dessous servent de secours si le fichier JSON ne charge pas (ex : ouverture locale).
let bookedRanges = [
  { start: "2026-04-04", end: "2026-04-06" },
  { start: "2026-04-16", end: "2026-04-19" },
  { start: "2026-04-29", end: "2026-05-02" },
  { start: "2026-05-07", end: "2026-05-09" },
  { start: "2026-05-14", end: "2026-05-17" },
  { start: "2026-05-22", end: "2026-05-25" },
  { start: "2026-06-12", end: "2026-06-13" },
  { start: "2026-07-02", end: "2026-07-06" },
  { start: "2026-07-04", end: "2026-07-08" },
  { start: "2026-08-01", end: "2026-08-15" },
];

// Ne garde que les plages au format attendu (AAAA-MM-JJ) : un fichier mal
// formé ou modifié ne peut ni casser le calendrier ni y injecter du contenu.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function sanitizeRanges(data) {
  if (!Array.isArray(data)) return null;
  return data.filter(r =>
    r && typeof r.start === 'string' && typeof r.end === 'string' &&
    DATE_RE.test(r.start) && DATE_RE.test(r.end)
  );
}

fetch('reservations.json', { cache: 'no-cache' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(data => {
    const clean = sanitizeRanges(data);
    if (clean) { bookedRanges = clean; renderCalendars(); updateNextFree(); }
  })
  .catch(() => {});

// Date locale au format AAAA-MM-JJ (et non UTC, qui décale d'un jour autour de minuit)
function toYMD(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const isBooked = (dateStr) => bookedRanges.some(r => dateStr >= r.start && dateStr <= r.end);

const MONTHS_FR = ["Janvier","Février","Mars","Avril","Mai","Juin","Juillet","Août","Septembre","Octobre","Novembre","Décembre"];
const MONTHS_EN = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS_FR   = ["Lun","Mar","Mer","Jeu","Ven","Sam","Dim"];
const DAYS_EN   = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];

// 3 mois sur grand écran, 2 sinon
const wideScreen = window.matchMedia('(min-width: 1120px)');
let calOffset = 0; // nombre de mois depuis aujourd'hui (0 = mois courant)

// direction : 1 = mois suivants (glisse depuis la droite), -1 = précédents, absent = simple apparition
function renderCalendars(direction) {
  const grid = document.getElementById("calendars-grid");
  const en = isEnglish();
  const today = toYMD(new Date());
  const monthsToShow = wideScreen.matches ? 3 : 2;
  const fragment = document.createDocumentFragment();

  grid.dataset.dir = direction > 0 ? 'next' : direction < 0 ? 'prev' : '';

  for (let m = 0; m < monthsToShow; m++) {
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() + calOffset + m, 1);
    const year  = target.getFullYear();
    const month = target.getMonth(); // 0-based

    const monthName = (en ? MONTHS_EN : MONTHS_FR)[month];
    const dayLabels = en ? DAYS_EN : DAYS_FR;

    // Premier jour de la semaine (lundi = 0)
    let firstDow = target.getDay(); // 0=Sun..6=Sat
    firstDow = (firstDow === 0) ? 6 : firstDow - 1;

    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const monthEl = el('div', 'cal-month');
    monthEl.appendChild(el('div', 'cal-month-title', `${monthName} ${year}`));

    const calGrid = el('div', 'cal-grid');
    dayLabels.forEach(d => calGrid.appendChild(el('div', 'cal-cell cal-day-label', d)));

    for (let i = 0; i < firstDow; i++) {
      calGrid.appendChild(el('div', 'cal-cell cal-empty'));
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      let cls = "cal-cell cal-day";
      if (dateStr === today)     cls += " cal-today";
      if (dateStr < today)       cls += " cal-past";
      else if (isBooked(dateStr)) cls += " cal-booked";
      else                       cls += " cal-available";
      calGrid.appendChild(el('div', cls, String(day)));
    }

    monthEl.appendChild(calGrid);
    fragment.appendChild(monthEl);
  }

  grid.replaceChildren(fragment);

  // Désactive "mois précédent" sur le mois courant
  document.getElementById("cal-prev").disabled = (calOffset <= 0);
}

// « Prochaine date libre » au-dessus du calendrier
function updateNextFree() {
  const out = document.getElementById('next-free');
  if (!out) return;
  const en = isEnglish();
  const d = new Date();
  const today = toYMD(d);
  for (let i = 0; i < 730 && isBooked(toYMD(d)); i++) d.setDate(d.getDate() + 1);
  if (toYMD(d) === today) {
    out.textContent = en ? 'Available from today' : 'Disponible dès aujourd’hui';
  } else {
    const date = d.toLocaleDateString(en ? 'en-GB' : 'fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    out.textContent = en ? `Next available date: ${date}` : `Prochaine date libre : ${date}`;
  }
}

document.getElementById("cal-prev").addEventListener("click", () => {
  if (calOffset > 0) { calOffset--; renderCalendars(-1); }
});
document.getElementById("cal-next").addEventListener("click", () => {
  calOffset++;
  renderCalendars(1);
});
wideScreen.addEventListener('change', () => renderCalendars());

renderCalendars();
updateNextFree();

// ===================================================
// CHIFFRES CLÉS : comptent jusqu'à leur valeur
// ===================================================
function countUp(node) {
  const match = (node.dataset.final || '').match(/^(\d+)(.*)$/s);
  if (!match) return;
  const target = Number(match[1]);
  const suffix = match[2];
  const duration = 1500;
  let start = null;
  node.classList.add('counting');
  const step = (t) => {
    if (start === null) start = t;
    const p = Math.min((t - start) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 4);
    node.textContent = Math.round(target * eased) + suffix;
    if (p < 1) requestAnimationFrame(step);
    else node.classList.remove('counting');
  };
  requestAnimationFrame(step);
}

if (!reduceMotion && 'IntersectionObserver' in window) {
  const counters = Array.from(document.querySelectorAll('.fact-value'))
    .filter(n => n.children.length === 0 && /^\d/.test(n.textContent));
  const counterObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      countUp(entry.target);
    });
  }, { threshold: 0.6 });
  counters.forEach(n => {
    n.dataset.final = n.textContent.trim();
    n.textContent = n.dataset.final.replace(/^\d+/, '0');
    counterObserver.observe(n);
  });
}

// ===================================================
// ANIMATION D'APPARITION AU DÉFILEMENT
// ===================================================
// Les éléments apparaissent en douceur (en cascade dans les grilles) quand ils arrivent à l'écran.
// Seuls les éléments encore sous l'écran sont concernés : ce qui est déjà visible au chargement ne clignote pas.
const belowFold = (node) => node.getBoundingClientRect().top > window.innerHeight;

// Les photos de chaque pièce se dévoilent l'une après l'autre (effet rideau)
document.querySelectorAll('.room').forEach(room => {
  room.querySelectorAll('.lightbox-link').forEach((a, i) => a.style.setProperty('--i', Math.min(i, 5)));
});

if (!reduceMotion && 'IntersectionObserver' in window) {
  const staggered = ['.fact', '.price-card'];
  staggered.forEach(sel => {
    document.querySelectorAll(sel).forEach((node, i) => {
      if (!belowFold(node)) return;
      node.classList.add('reveal');
      node.style.setProperty('--delay', `${(i % 3) * 90}ms`);
    });
  });
  document.querySelectorAll(
    '.badges, .price-contact, .lead, .lead-sub, .description > h3, .description > ul, .more, ' +
    '.gallery-title, .room, .around > h2, .around > p, .map-container'
  ).forEach(node => { if (belowFold(node)) node.classList.add('reveal'); });
}

const revealObserver = new IntersectionObserver((entries, observer) => {
  entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    const node = entry.target;
    node.classList.add('visible');
    observer.unobserve(node);
    // Une fois l'animation finie, on rend l'élément à son état normal (survols, etc.)
    setTimeout(() => node.classList.remove('reveal', 'visible'), 2600);
  });
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

document.querySelectorAll('.reveal').forEach(r => revealObserver.observe(r));

// ===================================================
// CARTE ILLUSTRÉE « AUTOUR DU GÎTE » : les routes se tracent à l'arrivée
// ===================================================
const aroundMap = document.querySelector('.around-map');
if (aroundMap) {
  aroundMap.querySelectorAll('.m-place').forEach((g, i) => g.style.setProperty('--d', `${0.3 + i * 0.13}s`));

  if (!reduceMotion && 'IntersectionObserver' in window) {
    aroundMap.classList.add('will-draw');
    new IntersectionObserver((entries, observer) => {
      if (!entries[0].isIntersecting) return;
      aroundMap.classList.add('drawn');
      observer.disconnect();
    }, { threshold: 0.35 }).observe(aroundMap);
  }

  // Sur mobile la carte défile horizontalement : on la centre sur le gîte
  const scroller = aroundMap.querySelector('.around-scroll');
  const centre = () => { scroller.scrollLeft = (scroller.scrollWidth - scroller.clientWidth) / 2; };
  centre();
  window.addEventListener('load', centre);
}

// ===================================================
// PIED DE PAGE : ciel étoilé
// ===================================================
const sky = document.querySelector('.sky');
if (sky) {
  for (let i = 0; i < 48; i++) {
    const star = el('span', 'star');
    const big = Math.random() < 0.15;
    star.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    star.style.top  = `${(Math.random() * 70).toFixed(2)}%`;
    star.style.setProperty('--s',  `${big ? 2.6 : (1 + Math.random() * 1.2).toFixed(1)}px`);
    star.style.setProperty('--t',  `${(2.5 + Math.random() * 4).toFixed(2)}s`);
    star.style.setProperty('--dl', `${(-Math.random() * 6).toFixed(2)}s`);
    sky.appendChild(star);
  }
}

// ===================================================
// CARTE GOOGLE MAPS — chargée seulement après un clic (RGPD)
// ===================================================
const MAP_URL = "https://maps.google.com/maps?q=Asni%C3%A8res-sous-Bois%2C+89660%2C+France&t=m&z=14&ie=UTF8&iwloc=&output=embed";
const mapLoadBtn = document.getElementById('map-load');

if (mapLoadBtn) {
  mapLoadBtn.addEventListener('click', () => {
    const iframe = document.createElement('iframe');
    iframe.src = MAP_URL;
    iframe.title = 'Carte Asnières-sous-Bois';
    iframe.width = '100%';
    iframe.height = '380';
    iframe.allowFullscreen = true;
    // Isolation : la carte peut fonctionner et ouvrir Google Maps dans un nouvel onglet,
    // mais ne peut ni rediriger votre page, ni ouvrir de formulaire, ni télécharger.
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox');
    document.getElementById('map-container').replaceChildren(iframe);
  });
}
