import { escapeHtml, readableInk, stickerCode } from "./album-view.js";

export function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}" /></svg>`;
}

export function flagUrl(section) {
  return `./assets/flags/${section.id}.svg`;
}

export function teamStyle(section) {
  const [main, second] = section.colors;
  return `--team:${main};--team-ink:${readableInk(main)};--team-2:${second};--team-2-ink:${readableInk(second)}`;
}

function flag(section, size) {
  return `<img class="flag" src="${flagUrl(section)}" alt="" width="${size}" height="${size}" />`;
}

export function rulerTemplate(groups) {
  return groups
    .map((group) => `<button class="notch" type="button" data-group="${group.id}"><span class="notch-level"></span><span class="notch-label">${group.label ?? icon("star")}</span></button>`)
    .join("");
}

export function groupTemplate(group) {
  return `
    <section class="group" id="grupo-${group.id}" data-group="${group.id}" aria-labelledby="titulo-${group.id}">
      <header class="group-head">
        <h2 id="titulo-${group.id}">${escapeHtml(group.name)}</h2>
        <p class="group-tally"></p>
      </header>
      <div class="cards">${group.sections.map(cardTemplate).join("")}</div>
    </section>`;
}

export function cardTemplate(section) {
  return `
    <a class="card" href="#/${section.id}" data-section-id="${section.id}" style="${teamStyle(section)}">
      <span class="card-top">${flag(section, 28)}<span class="code">${stickerCode(section)}</span><span class="count"></span></span>
      <span class="card-name">${escapeHtml(section.name)}</span>
      <span class="card-foot">
        <span class="mini-page">${"<i></i>".repeat(section.stickers.length)}</span>
        <span class="card-done">${icon("check")}Completa</span>
      </span>
    </a>`;
}

export function stickerTemplate(section, sticker, position) {
  return `
    <button class="sticker" type="button" data-sticker-id="${sticker.id}" style="--position:${position}">
      <span class="slot">${sticker.number}</span>
      <span class="art"><b>${sticker.number}</b><i>${stickerCode(section)}</i></span>
    </button>`;
}

export function stickerRowsTemplate(groups, variant = "new") {
  const rows = groups.map(({ section, numbers }) => `
    <li style="${teamStyle(section)}">
      <a class="row-team" href="#/${section.id}">${flag(section, 24)}<span class="code" aria-hidden="true">${stickerCode(section)}</span><span class="sr-only">${escapeHtml(section.name)}</span></a>
      <span class="chips">${numbers.map((number) => `<span class="chip">${number}</span>`).join(" ")}</span>
    </li>`);
  return `<ul class="rows rows-${variant}">${rows.join("")}</ul>`;
}

export function outputBlock({ title, action = "", body = "" }) {
  return `<div class="block"><div class="block-head"><h3>${escapeHtml(title)}</h3>${action}</div>${body}</div>`;
}

export function problemsTemplate(problems) {
  if (problems.length === 0) return "";
  return `<ul class="problems">${problems.map((problem) => `<li>${icon("alert")}<span>${escapeHtml(problem)}</span></li>`).join("")}</ul>`;
}
