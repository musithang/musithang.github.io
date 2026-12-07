const sections = [...document.querySelectorAll(".article-nav a")].map(link => ({
  link,
  heading: document.getElementById(link.hash.slice(1)),
}));

// Keep native fragment links and use the margin marker to show the reading position.
function markSection(current) {
  for (const section of sections) {
    if (section === current) section.link.setAttribute("aria-current", "location");
    else section.link.removeAttribute("aria-current");
  }
}

function updateReadingPosition() {
  const readingLine = Math.min(180, window.innerHeight * .3);
  const atBottom = window.scrollY > 0 &&
    window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const current = atBottom ? sections.at(-1) :
    sections.findLast(section => section.heading.getBoundingClientRect().top <= readingLine) ?? sections[0];
  markSection(current);
}

function updateFromFragment() {
  const current = sections.find(section => section.link.hash === location.hash);
  if (current) markSection(current);
  else updateReadingPosition();
}

updateFromFragment();
window.addEventListener("hashchange", updateFromFragment);
window.addEventListener("scroll", updateReadingPosition, { passive: true });
