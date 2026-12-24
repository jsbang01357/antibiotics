import { germIcon } from "./art.js";
import { answers, drugs, germs, hosts, preferred } from "./data.js";

/** Tiny DOM helper: h("p.note", "text", child). */
export function h(tag, ...children) {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name);
  if (classes.length) node.className = classes.join(" ");
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
export function button(text, onclick, kind = "") {
  const node = h("button" + (kind && "." + kind), ...[text].flat());
  node.type = "button";
  node.onclick = onclick;
  return node;
}
export const chip = (id) => {
  const node = h("span.chip", drugs[id].name);
  node.style.setProperty("--drug", drugs[id].color);
  return node;
};
export const heading = (text) => {
  const node = h("h1", text);
  node.id = "heading";
  return node;
};

/** First-line drugs stand out; the other working drugs follow, dimmed. */
export function drugChips(firsts, others = []) {
  const box = h("div.chips", ...firsts.map(chip));
  if (firsts.length) box.prepend(h("b.rank", "1차"));
  for (const id of others) {
    const node = chip(id);
    node.classList.add("other");
    box.append(node);
  }
  return box;
}

/** With a hand, only the drugs on that stage; otherwise the whole table. */
export function germCard(id, hand) {
  const germ = germs[id];
  const pool = hand ?? Object.keys(drugs);
  const firsts = preferred(id, pool);
  const others = answers(id, pool).filter((d) => !firsts.includes(d));
  return card(id, germ.tip, null, drugChips(firsts, others));
}

/** The answer to one course item: only the drugs worth remembering. */
export const answerCard = ({ germ, host, why }) =>
  card(germ, why, host, drugChips(preferred(germ, Object.keys(drugs), host)));

function card(id, text, host, chips) {
  const germ = germs[id];
  return h(
    "article.germ",
    germIcon(id),
    h(
      "div",
      h("strong", germ.name),
      h("small", `${germ.ko} · ${germ.look}`),
      host ? h("em.who", hosts[host].name) : null,
      h("p", text),
      chips,
    ),
  );
}

export function hostCard(id) {
  const host = hosts[id];
  return h(
    "article.host",
    h("strong", host.name),
    h("p", host.tip),
    h("div.chips.no", ...host.bans.map(chip)),
  );
}
