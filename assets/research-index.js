const archive = document.querySelector(".research-archive");
const filters = archive.querySelector("[data-archive-filters]");
const query = filters.querySelector('input[type="search"]');
const topic = filters.querySelector("select");
const count = archive.querySelector("[data-record-count]");
const empty = archive.querySelector("[data-archive-empty]");

const records = [...archive.querySelectorAll(".archive-index li")].map(item => {
  const link = item.querySelector("a");
  const article = document.getElementById(link.hash.slice(1));
  const topics = item.dataset.topics.split("|");
  const searchableText = [item.textContent, article.textContent, topics.join(" ")].join(" ").toLowerCase();
  return { item, link, article, topics, searchableText };
});

for (const name of [...new Set(records.flatMap(record => record.topics))].sort()) {
  topic.add(new Option(name, name));
}

function matchingRecords() {
  const terms = query.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return records.filter(record =>
    (!topic.value || record.topics.includes(topic.value)) &&
    terms.every(term => record.searchableText.includes(term)));
}

let selected = records.find(record => record.link.hash === location.hash) ?? records[0];

function render() {
  const visible = matchingRecords();
  if (!visible.includes(selected)) selected = visible[0];
  for (const record of records) {
    const active = record === selected;
    record.item.hidden = !visible.includes(record);
    record.article.hidden = !active;
    if (active) record.link.setAttribute("aria-current", "location");
    else record.link.removeAttribute("aria-current");
  }
  const label = visible.length + (visible.length === 1 ? " record" : " records");
  if (count.textContent !== label) count.textContent = label;
  empty.hidden = visible.length > 0;
}

for (const record of records) {
  record.link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selected = record;
    render();
    if (location.hash !== record.link.hash) history.pushState(null, "", record.link.hash);
    if (window.matchMedia("(max-width: 760px)").matches) record.article.focus();
  });
}

window.addEventListener("hashchange", () => {
  selected = records.find(record => record.link.hash === location.hash) ?? records[0];
  render();
});
query.addEventListener("input", render);
topic.addEventListener("change", render);
filters.addEventListener("submit", event => event.preventDefault());

count.setAttribute("role", "status");
filters.hidden = false;
render();
