import { albumGroups, countLabel, displayPercent, groupOfSection, matchesSearch, neighborSections, remainingLabel, stickerCode, summarizeResults } from "./album-view.js";
import { applyParsedCommands, isOwned, progressBySection, progressForAlbum, setOwned, toggleOwned } from "./collection.js";
import { missingStickersShare, ownedStickersShare } from "./export.js";
import { matchNeededStickers, parseChecklistInput } from "./match-list.js";
import { buildAlbumIndex, normalizeText, parseStickerCommands } from "./parser.js";
import { createSheet } from "./sheet.js";
import { loadCollection, saveCollection } from "./storage.js";
import { cardTemplate, flagUrl, groupTemplate, icon, outputBlock, problemsTemplate, rulerTemplate, stickerRowsTemplate, stickerTemplate, teamStyle } from "./templates.js";

const elements = Object.fromEntries(
  [
    "albumName", "remaining", "albumMeter", "albumTally", "albumPercent", "exportMissingButton", "exportOwnedButton",
    "composerSlot", "composer", "registerTab", "checkTab", "registerPanel", "checkPanel",
    "entryForm", "commandInput", "registerButton", "entryPreview", "registerResults", "checkListForm", "checkListInput", "checkResults",
    "failure", "failureMessage", "retryButton", "homeView", "groupRuler", "teamSearch", "incompleteToggle", "groups", "noMatch", "noMatchMessage", "clearFiltersButton",
    "detailView", "teamHeader", "detailBackButton", "previousTeam", "nextTeam", "teamFlag", "detailTitle", "detailCode", "detailGroup", "detailProgress", "stickerGrid", "mates", "matesTitle", "mateCards",
    "dockRegister", "dockCheck", "sheet", "sheetHandle", "sheetClose", "sheetBody", "toast", "announcer"
  ].map((id) => [id, document.getElementById(id)])
);

const desktop = window.matchMedia("(min-width: 1024px)");
const mouse = window.matchMedia("(hover: hover) and (pointer: fine)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const statusBarColors = [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => ({ meta, color: meta.content }));
const sheet = createSheet({ dialog: elements.sheet, handle: elements.sheetHandle, closeButton: elements.sheetClose });

let albumIndex;
let groups;
let collection;
let openSectionId = null;
let albumScroll = 0;
let lastRegister = { ids: [], input: "" };
let toastTimer = null;
let jumpedTo = null;

async function init() {
  const response = await fetch("./src/data/album.json");
  if (!response.ok) throw new Error(`album.json: ${response.status}`);
  albumIndex = buildAlbumIndex(await response.json());
  groups = albumGroups(albumIndex.album);
  collection = loadCollection(albumIndex);

  elements.albumName.textContent = albumIndex.album.name;
  elements.groupRuler.innerHTML = rulerTemplate(groups);
  elements.groups.innerHTML = groups.map(groupTemplate).join("");

  bindEvents();
  placeComposer();
  history.scrollRestoration = "manual";
  openSectionId = sectionFromHash();
  renderRoute();
  if (desktop.matches && mouse.matches && !openSectionId) elements.commandInput.focus({ preventScroll: true });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
}

function bindEvents() {
  elements.exportMissingButton.addEventListener("click", handleExportMissing);
  elements.exportOwnedButton.addEventListener("click", handleExportOwned);

  elements.registerTab.addEventListener("click", () => openComposer("register"));
  elements.checkTab.addEventListener("click", () => openComposer("check"));
  elements.registerTab.parentElement.addEventListener("keydown", handleTabKeys);
  elements.dockRegister.addEventListener("click", () => openComposer("register"));
  elements.dockCheck.addEventListener("click", () => openComposer("check"));
  elements.composer.addEventListener("keydown", submitOnEnter);
  desktop.addEventListener("change", () => {
    placeComposer();
    paintStatusBar();
  });

  elements.entryForm.addEventListener("submit", handleRegister);
  elements.commandInput.addEventListener("input", () => {
    elements.registerResults.replaceChildren();
    renderPreview();
  });
  elements.registerResults.addEventListener("click", (event) => {
    if (event.target.closest("[data-undo]")) undoRegister();
  });
  elements.checkListForm.addEventListener("submit", handleCheckList);
  elements.checkListInput.addEventListener("paste", () => setTimeout(handleCheckList));

  elements.teamSearch.addEventListener("input", applyFilters);
  elements.teamSearch.addEventListener("keydown", openFirstMatch);
  elements.incompleteToggle.addEventListener("click", () => {
    const pressed = elements.incompleteToggle.getAttribute("aria-pressed") === "true";
    elements.incompleteToggle.setAttribute("aria-pressed", String(!pressed));
    applyFilters();
  });
  elements.clearFiltersButton.addEventListener("click", clearFilters);
  elements.groupRuler.addEventListener("click", jumpToGroup);
  window.addEventListener("scroll", scheduleCurrentGroup, { passive: true });
  window.addEventListener("resize", scheduleCurrentGroup);
  for (const type of ["wheel", "touchmove"]) window.addEventListener(type, () => (jumpedTo = null), { passive: true });
  for (const type of ["wheel", "pointerdown", "keydown"]) window.addEventListener(type, stopGlide, { passive: true });

  elements.stickerGrid.addEventListener("click", (event) => {
    const button = event.target.closest(".sticker");
    if (button) toggleSticker(button.dataset.stickerId);
  });
  elements.stickerGrid.addEventListener("keydown", moveBetweenStickers);

  document.addEventListener("click", followLink);
  window.addEventListener("popstate", (event) => showRoute({ animate: !event.hasUAVisualTransition }));
}

/* Registro */

function handleRegister(event) {
  event.preventDefault();
  const input = elements.commandInput.value.trim();
  if (!input) {
    renderMessage(elements.registerResults, "Dite ou digite pelo menos uma figurinha.");
    elements.commandInput.focus();
    return;
  }

  const before = completeSectionIds();
  const applied = applyParsedCommands(collection, parseStickerCommands(input, albumIndex));
  const summary = summarizeResults(applied.results);
  if (applied.changed) {
    lastRegister = { ids: summary.addedIds, input };
    commit(applied.collection);
  }
  if (applied.changed || summary.problems.length === 0) elements.commandInput.value = "";
  renderPreview();
  renderRegisterResults(summary, newlyComplete(before));
}

function undoRegister() {
  commit(lastRegister.ids.reduce((next, id) => setOwned(next, id, false), collection));
  elements.commandInput.value = lastRegister.input;
  renderPreview();
  renderMessage(elements.registerResults, "Registro desfeito. O texto voltou para o campo.");
  elements.commandInput.focus();
}

function renderPreview() {
  const input = elements.commandInput.value.trim();
  const summary = summarizeResults(input ? applyParsedCommands(collection, parseStickerCommands(input, albumIndex)).results : []);
  const total = summary.addedIds.length;

  elements.registerButton.textContent = total > 0 ? `Registrar ${countLabel(total, "figurinha", "figurinhas")}` : "Registrar";
  elements.entryPreview.innerHTML = [
    summary.added.length > 0 ? stickerRowsTemplate(summary.added) : "",
    summary.repeated.length > 0 ? outputBlock({ title: "Já registradas", body: stickerRowsTemplate(summary.repeated, "owned") }) : ""
  ].join("");
}

function renderRegisterResults(summary, completed) {
  const total = summary.addedIds.length;
  const undo = `<button class="btn btn-small" type="button" data-undo>${icon("undo")}Desfazer</button>`;
  const blocks = [];

  if (total > 0) {
    blocks.push(outputBlock({ title: countLabel(total, "figurinha registrada", "figurinhas registradas"), action: undo, body: stickerRowsTemplate(summary.added) }));
  }
  if (completed.length > 0) blocks.push(outputBlock({ title: completedMessage(completed) }));
  if (summary.repeatedTotal > 0) {
    blocks.push(outputBlock({ title: countLabel(summary.repeatedTotal, "já estava registrada", "já estavam registradas"), body: stickerRowsTemplate(summary.repeated, "owned") }));
  }
  blocks.push(problemsTemplate(summary.problems));
  elements.registerResults.innerHTML = blocks.join("");
}

/* Conferencia de lista */

function handleCheckList(event) {
  event?.preventDefault();
  const input = elements.checkListInput.value.trim();
  if (!input) {
    renderMessage(elements.checkResults, "Cole uma lista de figurinhas para conferir.");
    elements.checkListInput.focus();
    return;
  }

  const result = matchNeededStickers(albumIndex, collection, input);
  const recognized = parseChecklistInput(input, albumIndex).items.length;
  const problems = [...new Set(result.warnings.map((warning) => warning.message))];
  let title = "Nenhuma figurinha reconhecida.";
  if (result.total > 0) title = `${countLabel(result.total, "figurinha desta lista falta", "figurinhas desta lista faltam")} para você`;
  else if (recognized > 0) title = "Você não precisa de nenhuma figurinha desta lista.";

  elements.checkResults.innerHTML = outputBlock({ title, body: result.total > 0 ? stickerRowsTemplate(result.groups) : "" }) + problemsTemplate(problems);
}

function renderMessage(container, message) {
  container.innerHTML = outputBlock({ title: message });
}

/* Exportacao */

function handleExportMissing() {
  const share = missingStickersShare(albumIndex, collection);
  if (share.total === 0) notify("Álbum completo. Nenhuma figurinha faltante para exportar.");
  else openShare(share, "faltante", "faltantes");
}

function handleExportOwned() {
  const share = ownedStickersShare(albumIndex, collection);
  if (share.total === 0) notify("Nenhuma figurinha possuída para exportar.");
  else openShare(share, "possuída", "possuídas");
}

function openShare(share, singular, plural) {
  notify(`${countLabel(share.total, singular, plural)} na mensagem. Escolha o contato no WhatsApp.`);
  // No computador o album continua aberto; no celular a navegacao direta abre o app do WhatsApp.
  if (mouse.matches) window.open(share.url, "_blank", "noopener");
  else window.location.href = share.url;
}

/* Colecao */

function commit(next) {
  collection = next;
  try {
    saveCollection(collection);
  } catch {
    notify("Este navegador não deixou salvar. As mudanças somem ao fechar.");
  }
  sync();
}

function toggleSticker(stickerId) {
  const before = completeSectionIds();
  const wasOwned = isOwned(collection, stickerId);
  commit(toggleOwned(collection, stickerId));

  const sticker = albumIndex.stickersById.get(stickerId);
  const section = albumIndex.sections.get(sticker.sectionId);
  elements.announcer.textContent = `${section.name} ${sticker.number} marcada como ${wasOwned ? "faltante" : "possuída"}`;

  const completed = newlyComplete(before);
  if (completed.length > 0) {
    notify(completedMessage(completed));
    celebrate();
  }
}

function completeSectionIds() {
  return new Set(progressBySection(albumIndex, collection).filter((item) => item.owned === item.total).map((item) => item.section.id));
}

function newlyComplete(before) {
  return [...completeSectionIds()].filter((id) => !before.has(id)).map((id) => albumIndex.sections.get(id));
}

function completedMessage(sections) {
  return `${sections.length === 1 ? "Página completa" : "Páginas completas"}: ${sections.map((section) => section.name).join(", ")}`;
}

function celebrate() {
  elements.stickerGrid.classList.remove("celebrating");
  void elements.stickerGrid.offsetWidth;
  elements.stickerGrid.classList.add("celebrating");
}

/* Tela: cada mudanca atualiza os elementos existentes, sem recriar a pagina */

function sync() {
  const owned = new Set(collection.ownedStickerIds);
  const progress = new Map(progressBySection(albumIndex, collection).map((item) => [item.section.id, item]));

  syncSummary(progressForAlbum(albumIndex, collection));
  groups.forEach((group) => syncGroup(group, progress));
  document.querySelectorAll(".card").forEach((card) => syncCard(card, progress.get(card.dataset.sectionId), owned));
  if (openSectionId) syncDetail(progress.get(openSectionId), owned);
  applyFilters();
}

function syncSummary(progress) {
  const missing = progress.total - progress.owned;
  const percent = displayPercent(progress);
  elements.remaining.textContent = missing === 0 ? "Álbum completo!" : remainingLabel(missing);
  elements.albumTally.textContent = `${progress.owned} de ${progress.total} figurinhas`;
  elements.albumPercent.textContent = `${percent}%`;
  elements.albumMeter.setAttribute("aria-valuenow", String(percent));
  elements.albumMeter.style.setProperty("--value", `${progress.percent}%`);
}

function syncGroup(group, progress) {
  const items = group.sections.map((section) => progress.get(section.id));
  const owned = items.reduce((sum, item) => sum + item.owned, 0);
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const notch = elements.groupRuler.querySelector(`[data-group="${group.id}"]`);

  groupElement(group).querySelector(".group-tally").textContent = `${owned} de ${total}`;
  notch.style.setProperty("--level-value", `${(owned / total) * 100}%`);
  notch.classList.toggle("complete", owned === total);
  notch.setAttribute("aria-label", `${group.name}, ${owned} de ${total}`);
}

function syncCard(card, { section, owned: count, total }, owned) {
  const complete = count === total;
  card.classList.toggle("complete", complete);
  card.setAttribute("aria-label", `${section.name}, ${count} de ${total}${complete ? ", completa" : ""}`);
  card.querySelector(".count").innerHTML = `<span><b>${count}</b>/${total}</span><span class="percent">${displayPercent({ owned: count, total })}%</span>`;
  card.querySelectorAll(".mini-page i").forEach((cell, index) => cell.classList.toggle("on", owned.has(section.stickers[index].id)));
}

function syncDetail({ section, owned: count, total }, owned) {
  elements.detailProgress.textContent = count === total ? "Completa" : `${remainingLabel(total - count)} de ${total}`;
  elements.stickerGrid.querySelectorAll(".sticker").forEach((button) => {
    const sticker = albumIndex.stickersById.get(button.dataset.stickerId);
    const isOwnedSticker = owned.has(sticker.id);
    button.setAttribute("aria-pressed", String(isOwnedSticker));
    button.setAttribute("aria-label", `${section.name} ${sticker.number}, ${isOwnedSticker ? "possuída" : "faltante"}`);
  });
}

function renderDetail(section) {
  const group = groupOfSection(groups, section.id);
  const { previous, next } = neighborSections(groups, section.id);
  const mates = group.sections.filter((candidate) => candidate.id !== section.id);

  elements.detailView.style.cssText = teamStyle(section);
  elements.teamFlag.src = flagUrl(section);
  elements.detailTitle.textContent = section.name;
  elements.detailCode.textContent = stickerCode(section);
  elements.detailGroup.textContent = group.name;
  elements.stickerGrid.classList.remove("celebrating");
  elements.stickerGrid.setAttribute("aria-label", `Figurinhas: ${section.name}`);
  elements.stickerGrid.innerHTML = section.stickers.map((sticker, position) => stickerTemplate(section, sticker, position)).join("");
  renderPagerLink(elements.previousTeam, previous, "Anterior");
  renderPagerLink(elements.nextTeam, next, "Próxima");
  elements.mates.hidden = mates.length === 0;
  elements.matesTitle.textContent = group.label ? `Mais do ${group.name}` : group.name;
  elements.mateCards.innerHTML = mates.map(cardTemplate).join("");
}

function renderPagerLink(link, section, label) {
  link.classList.toggle("unavailable", !section);
  if (!section) return;
  link.href = `#/${section.id}`;
  link.title = section.name;
  link.setAttribute("aria-label", `${label}: ${section.name}`);
}

/* Navegacao entre o album e as selecoes */

function sectionFromHash() {
  const id = window.location.hash.replace(/^#\/?/, "");
  return albumIndex.sections.has(id) ? id : null;
}

function followLink(event) {
  const link = event.target.closest('a[href^="#/"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const animate = !sheet.isOpen();
  sheet.close();
  if (link === elements.detailBackButton) backToAlbum();
  else openSection(link.getAttribute("href").slice(2), { animate });
}

function openSection(sectionId, { animate = true } = {}) {
  if (sectionId === openSectionId) return;
  const comesFromAlbum = !openSectionId;
  if (comesFromAlbum) albumScroll = window.scrollY;
  // Trocar de selecao nao empilha historico: "voltar" sempre leva ao album.
  if (comesFromAlbum) history.pushState({ fromAlbum: true }, "", `#/${sectionId}`);
  else history.replaceState(history.state, "", `#/${sectionId}`);
  showRoute({ animate });
}

function backToAlbum() {
  if (history.state?.fromAlbum) {
    history.back();
    return;
  }
  history.replaceState(null, "", window.location.pathname + window.location.search);
  showRoute();
}

function showRoute({ animate = true } = {}) {
  const previousId = openSectionId;
  const nextId = sectionFromHash();
  if (nextId === previousId) return;

  const update = () => {
    openSectionId = nextId;
    renderRoute(previousId);
    holdScroll();
  };
  // De uma selecao para outra a troca e imediata, para passar rapido por varias.
  const betweenTeams = previousId && nextId;
  if (!animate || betweenTeams || reducedMotion.matches || !document.startViewTransition) {
    update();
    return;
  }

  // Entre o album e a selecao, a bandeira do card vira a bandeira do cabecalho (e volta).
  const outgoing = previousId ? elements.teamFlag : albumCard(nextId).querySelector(".flag");
  const incoming = nextId ? elements.teamFlag : albumCard(previousId).querySelector(".flag");
  outgoing.style.viewTransitionName = "team-flag";
  const transition = document.startViewTransition(async () => {
    outgoing.style.viewTransitionName = "";
    update();
    incoming.style.viewTransitionName = "team-flag";
    await incoming.decode().catch(() => {});
  });
  // Se o navegador demorar a preparar a animacao, a tela troca sem ela.
  const patience = setTimeout(() => transition.skipTransition(), 150);
  transition.ready.catch(() => {});
  transition.updateCallbackDone.finally(() => clearTimeout(patience));
  transition.finished.finally(() => {
    incoming.style.viewTransitionName = "";
  });
}

function renderRoute(previousId = null) {
  const section = openSectionId ? albumIndex.sections.get(openSectionId) : null;
  elements.homeView.hidden = Boolean(section);
  elements.detailView.hidden = !section;
  document.body.classList.toggle("showing-detail", Boolean(section));
  document.title = section ? `${section.name} | ${albumIndex.album.name}` : albumIndex.album.name;
  if (section) renderDetail(section);
  sync();
  paintStatusBar();
  stopGlide();
  window.scrollTo({ top: section ? 0 : albumScroll, behavior: "instant" });
  markCurrentGroup();

  if (section) elements.detailTitle.focus({ preventScroll: true });
  else if (previousId) returnToCard(albumCard(previousId));
}

let holdFrame = 0;

// O resto do impulso da roda do mouse ainda empurrava a tela nova: dois quadros depois, a posicao e refeita.
function holdScroll() {
  const top = window.scrollY;
  cancelAnimationFrame(holdFrame);
  holdFrame = requestAnimationFrame(() => {
    holdFrame = requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));
  });
}

// A rolagem volta para onde estava; so muda se a ultima selecao vista ficou fora da tela.
function returnToCard(card) {
  card.focus({ preventScroll: true });
  const { top, bottom } = card.getBoundingClientRect();
  if (top < 0 || bottom > window.innerHeight) card.scrollIntoView({ block: "center", behavior: "instant" });
}

function paintStatusBar() {
  const section = !desktop.matches && openSectionId ? albumIndex.sections.get(openSectionId) : null;
  for (const { meta, color } of statusBarColors) meta.content = section ? section.colors[0] : color;
}

/* Grupos, busca e filtro */

function groupElement(group) {
  return elements.groups.querySelector(`[data-group="${group.id}"]`);
}

function albumCard(sectionId) {
  return elements.groups.querySelector(`[data-section-id="${sectionId}"]`);
}

function applyFilters() {
  const query = elements.teamSearch.value.trim();
  const complete = completeSectionIds();
  const onlyIncomplete = complete.size > 0 && elements.incompleteToggle.getAttribute("aria-pressed") === "true";
  let visible = 0;

  for (const group of groups) {
    const wholeGroup = normalizeText(group.name) === normalizeText(query);
    let visibleInGroup = 0;
    for (const section of group.sections) {
      const matches = (wholeGroup || matchesSearch(section, query)) && !(onlyIncomplete && complete.has(section.id));
      albumCard(section.id).hidden = !matches;
      if (matches) visibleInGroup += 1;
    }
    groupElement(group).hidden = visibleInGroup === 0;
    elements.groupRuler.querySelector(`[data-group="${group.id}"]`).disabled = visibleInGroup === 0;
    visible += visibleInGroup;
  }

  elements.incompleteToggle.hidden = complete.size === 0;
  elements.noMatch.hidden = visible > 0;
  if (visible === 0) elements.noMatchMessage.textContent = query ? `Nenhuma seleção com “${query}”.` : "Todas as seleções estão completas.";
}

function clearFilters() {
  elements.teamSearch.value = "";
  elements.incompleteToggle.setAttribute("aria-pressed", "false");
  applyFilters();
  elements.teamSearch.focus();
}

function openFirstMatch(event) {
  if (event.key !== "Enter" || !elements.teamSearch.value.trim()) return;
  const first = elements.groups.querySelector(".group:not([hidden]) .card:not([hidden])");
  if (!first) return;
  elements.teamSearch.blur();
  openSection(first.dataset.sectionId);
}

function jumpToGroup(event) {
  const notch = event.target.closest("[data-group]");
  if (!notch) return;
  jumpedTo = groups.find((candidate) => candidate.id === notch.dataset.group);
  glideTo(groupElement(jumpedTo));
  markCurrentGroup();
}

let glideFrame = 0;

// A rolagem suave do navegador seguia em frente na selecao aberta logo depois; esta para ao toque e na troca de tela.
function glideTo(element) {
  stopGlide();
  const from = window.scrollY;
  element.scrollIntoView({ block: "start", behavior: "instant" });
  if (reducedMotion.matches) return;

  const distance = window.scrollY - from;
  const startedAt = performance.now();
  const step = (now) => {
    const progress = Math.min(Math.max(now - startedAt, 0) / 400, 1);
    window.scrollTo({ top: from + distance * (1 - (1 - progress) ** 4), behavior: "instant" });
    if (progress < 1) glideFrame = requestAnimationFrame(step);
  };
  step(startedAt);
}

function stopGlide() {
  cancelAnimationFrame(glideFrame);
}

let currentGroupFrame = null;

function scheduleCurrentGroup() {
  currentGroupFrame ??= requestAnimationFrame(() => {
    currentGroupFrame = null;
    markCurrentGroup();
  });
}

function markCurrentGroup() {
  if (openSectionId) return;
  const visible = groups
    .filter((group) => !groupElement(group).hidden)
    .map((group) => ({ group, top: Math.round(groupElement(group).getBoundingClientRect().top) }));
  if (visible.length === 0) return;

  const readingLine = 140;
  const reached = Math.max(...visible.map(({ top }) => top).filter((top) => top <= readingLine), visible[0].top);
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  // Na mesma linha ou no fim da pagina ha mais de um grupo a vista: vale o que foi tocado na regua.
  const inView = visible.filter(({ top }) => (atEnd ? top >= 0 : top === reached));
  const natural = atEnd && window.scrollY > 0 ? visible.at(-1) : inView[0];
  const current = inView.find(({ group }) => group === jumpedTo) || natural;

  elements.groupRuler.querySelectorAll(".notch").forEach((notch) => {
    if (notch.dataset.group === current.group.id) notch.setAttribute("aria-current", "true");
    else notch.removeAttribute("aria-current");
  });
}

/* Painel de registro: barra lateral no computador, folha inferior no celular */

function placeComposer() {
  if (desktop.matches) {
    if (sheet.isOpen()) elements.sheet.close();
    elements.composerSlot.append(elements.composer);
  } else {
    elements.sheetBody.append(elements.composer);
  }
}

function openComposer(mode) {
  if (!desktop.matches) sheet.open();
  setComposerMode(mode);
  (mode === "check" ? elements.checkListInput : elements.commandInput).focus({ preventScroll: true });
}

function setComposerMode(mode) {
  const checking = mode === "check";
  for (const [tab, panel, active] of [
    [elements.registerTab, elements.registerPanel, !checking],
    [elements.checkTab, elements.checkPanel, checking]
  ]) {
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
  }
}

function handleTabKeys(event) {
  if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
  event.preventDefault();
  const checking = elements.checkTab.getAttribute("aria-selected") === "true";
  setComposerMode(checking ? "register" : "check");
  (checking ? elements.registerTab : elements.checkTab).focus();
}

function submitOnEnter(event) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || !mouse.matches || event.target.tagName !== "TEXTAREA") return;
  event.preventDefault();
  event.target.form.requestSubmit();
}

function moveBetweenStickers(event) {
  const columns = getComputedStyle(elements.stickerGrid).gridTemplateColumns.split(" ").length;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
  if (!step) return;
  const stickers = [...elements.stickerGrid.children];
  const target = stickers[stickers.indexOf(document.activeElement) + step];
  if (!target) return;
  event.preventDefault();
  target.focus();
}

function notify(message) {
  clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 5000);
}

elements.retryButton.addEventListener("click", () => window.location.reload());

init().catch((error) => {
  console.error(error);
  document.body.classList.add("failed");
  elements.homeView.hidden = true;
  elements.failureMessage.textContent = "Confira a conexão e tente de novo. Suas figurinhas continuam salvas neste aparelho.";
  elements.failure.hidden = false;
});
