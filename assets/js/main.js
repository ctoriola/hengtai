// Hengtai Raytech — interactions

// Mobile menu
const header = document.querySelector('.site-header');
document.querySelector('.menu-toggle')?.addEventListener('click', (event) => {
  const open = header.classList.toggle('is-open');
  event.currentTarget.setAttribute('aria-expanded', String(open));
  event.currentTarget.textContent = open ? 'Close' : 'Menu';
});

// Wrap button labels so the hover fill can sit behind the text
document.querySelectorAll('.btn').forEach((btn) => {
  if (!btn.querySelector('span')) btn.innerHTML = `<span>${btn.innerHTML}</span>`;
});

// Split headings into words for the staggered reveal
document.querySelectorAll('.reveal').forEach((el) => {
  let i = 0;
  const wrap = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.append(' '); return; }
          const outer = document.createElement('span');
          outer.className = 'w';
          const inner = document.createElement('span');
          inner.style.setProperty('--i', i++);
          inner.textContent = part;
          outer.append(inner);
          frag.append(outer);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR') {
        wrap(child);
      }
    });
  };
  wrap(el);
});

// Reveal on scroll
const io = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-in');
      io.unobserve(entry.target);
    }
  });
}, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
document.querySelectorAll('.reveal, .fade').forEach((el) => io.observe(el));

// Duplicate marquee content for a seamless loop
document.querySelectorAll('.marquee__track').forEach((track) => {
  track.innerHTML += track.innerHTML;
});

// Header tint follows the section underneath it
const tintTargets = [...document.querySelectorAll('[data-header]')];
const setTint = () => {
  const probe = 60;
  const current = tintTargets.find((el) => {
    const r = el.getBoundingClientRect();
    return r.top <= probe && r.bottom > probe;
  });
  header.dataset.tone = current ? current.dataset.header : 'signal';
};
if (tintTargets.length) {
  addEventListener('scroll', setTint, { passive: true });
  setTint();
}

// Contact form → prefilled email
document.querySelector('#enquiry')?.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  const subject = `Hengtai Raytech enquiry: ${data.get('interest')}`;
  const body = [
    'Hello Hengtai Raytech team,',
    '',
    'I would like to discuss the following capability:',
    `${data.get('interest')}`,
    '',
    `Way to engage: ${data.get('engagement') || 'Not specified'}`,
    '',
    'CONTACT DETAILS',
    `Name: ${data.get('name')}`,
    `Organisation: ${data.get('organisation')}`,
    `Work email: ${data.get('email')}`,
    '',
    'MISSION REQUIREMENTS',
    data.get('message') || 'Not provided',
    '',
    'Kind regards,',
    `${data.get('name')}`,
  ].join('\n');
  window.location.href = `mailto:partnerships@hengtairaytech.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
});

document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });

// Footer wordmark fills the frame width on one line (two lines on phones, via CSS)
const word = document.querySelector('.footer__word');
const fitWord = () => {
  if (!word) return;
  word.style.fontSize = '';
  if (!matchMedia('(min-width: 601px)').matches) return;
  const styles = getComputedStyle(word);
  const room = word.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
  const probe = document.createElement('span');
  probe.textContent = word.textContent;
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:inherit;letter-spacing:inherit';
  word.append(probe);
  const size = parseFloat(styles.fontSize) * (room / probe.getBoundingClientRect().width);
  probe.remove();
  word.style.fontSize = `${Math.floor(size * 0.99)}px`;
};
if (word) {
  fitWord();
  document.fonts?.ready.then(fitWord);
  addEventListener('resize', fitWord);
}

// Hero video: plays muted when motion and data use are welcome, pauses off-screen, and can be paused
const heroVideo = document.querySelector('.hero-video video');
const videoToggle = document.querySelector('.video-toggle');
if (heroVideo) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || navigator.connection?.saveData;
  let userPaused = Boolean(calm);
  const label = () => {
    videoToggle.setAttribute('aria-pressed', String(userPaused));
    videoToggle.textContent = userPaused ? 'Play video' : 'Pause video';
  };
  const play = () => { heroVideo.preload = 'auto'; heroVideo.play().catch(() => {}); };
  if (videoToggle) {
    videoToggle.hidden = false;
    label();
    videoToggle.addEventListener('click', () => {
      userPaused = !userPaused;
      if (userPaused) heroVideo.pause(); else play();
      label();
    });
  }
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !userPaused) play(); else heroVideo.pause();
  }, { threshold: 0.2 }).observe(heroVideo);
}

// Reading progress, a hairline along the bottom of the header
if (header) {
  const bar = document.createElement('div');
  bar.className = 'progress';
  bar.setAttribute('aria-hidden', 'true');
  header.append(bar);
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();
}

// Figures count up once when they come into view: <span data-count="30" data-suffix="km+">30km+</span>
const counters = document.querySelectorAll('[data-count]');
if (counters.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const run = (el) => {
    const target = parseFloat(el.dataset.count);
    const places = (el.dataset.count.split('.')[1] || '').length;
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const start = performance.now();
    const dur = 1400;
    const step = (now) => {
      const t = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - t, 4);
      const value = (target * eased).toFixed(places);
      el.textContent = `${prefix}${Number(value).toLocaleString('en-GB', { minimumFractionDigits: places })}${suffix}`;
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const co = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) { run(entry.target); co.unobserve(entry.target); }
    });
  }, { threshold: 0.6 });
  counters.forEach((el) => co.observe(el));
}

// Technology sub-navigation follows the section in view
const spyLinks = [...document.querySelectorAll('.subnav a[href^="#"]')];
if (spyLinks.length) {
  const byId = new Map(spyLinks.map((a) => [a.getAttribute('href').slice(1), a]));
  const sections = [...byId.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  let last;
  const mark = () => {
    const probe = 140;
    let current = null;
    sections.forEach((s) => { if (s.getBoundingClientRect().top <= probe) current = s.id; });
    spyLinks.forEach((a) => a.classList.toggle('is-current', a.getAttribute('href') === `#${current}`));
    const active = current && byId.get(current);
    if (current === last) return;
    last = current;
    if (active) {
      const bar = active.parentElement;
      const left = active.offsetLeft - bar.clientWidth / 2 + active.clientWidth / 2;
      if (bar.scrollWidth > bar.clientWidth) bar.scrollTo({ left, behavior: 'smooth' });
    }
  };
  addEventListener('scroll', mark, { passive: true });
  mark();
}
