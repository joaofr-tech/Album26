import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import {
  albumGroups,
  contrastRatio,
  countLabel,
  displayPercent,
  escapeHtml,
  groupOfSection,
  matchesSearch,
  neighborSections,
  readableInk,
  remainingLabel,
  stickerCode,
  summarizeResults
} from "../src/js/album-view.js";
import { applyParsedCommands, createEmptyCollection, setOwned } from "../src/js/collection.js";
import { sectionExportCode } from "../src/js/export.js";
import { buildAlbumIndex, parseStickerCommands } from "../src/js/parser.js";
import { cardTemplate, flagUrl, outputBlock, problemsTemplate, stickerRowsTemplate, stickerTemplate } from "../src/js/templates.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const exists = (path) => existsSync(new URL(path, root));

const album = JSON.parse(read("src/data/album.json"));
const albumIndex = buildAlbumIndex(album);
const { sections } = albumIndex.album;
const groups = albumGroups(albumIndex.album);
const section = (id) => albumIndex.sections.get(id);

test("interface: 12 grupos de 4 selecoes e as figurinhas especiais no fim", () => {
  assert.deepEqual(groups.map((group) => group.label), [..."ABCDEFGHIJKL", null]);
  assert.equal(groups.slice(0, 12).every((group) => group.sections.length === 4), true);
  assert.deepEqual(groups.at(-1).sections.map((item) => item.id), ["fwc", "coca-cola"]);
});

test("interface: cada secao aparece em um unico grupo", () => {
  const ids = groups.flatMap((group) => group.sections.map((item) => item.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual([...ids].sort(), sections.map((item) => item.id).sort());
});

test("interface: grupo de uma selecao", () => {
  assert.equal(groupOfSection(groups, "brasil").name, "Grupo C");
  assert.equal(groupOfSection(groups, "coca-cola").name, "Outras figurinhas");
  assert.equal(groupOfSection(groups, "atlantida"), null);
});

test("interface: anterior e proxima seguem a ordem do album", () => {
  const ordered = groups.flatMap((group) => group.sections);
  assert.equal(neighborSections(groups, ordered[0].id).previous, null);
  assert.equal(neighborSections(groups, ordered.at(-1).id).next, null);
  assert.equal(neighborSections(groups, ordered[1].id).previous, ordered[0]);
  assert.equal(neighborSections(groups, ordered[1].id).next, ordered[2]);
});

test("interface: toda secao tem bandeira e duas cores", () => {
  for (const item of sections) {
    assert.equal(exists(flagUrl(item)), true, `bandeira de ${item.name}`);
    assert.equal(item.colors.length, 2, item.name);
    assert.equal(item.colors.every((color) => /^#[0-9a-f]{6}$/.test(color)), true, item.name);
  }
});

test("interface: texto legivel sobre as cores de toda selecao", () => {
  for (const item of sections) {
    for (const color of item.colors) assert.ok(contrastRatio(color, readableInk(color)) >= 4.5, `${item.name} ${color}`);
  }
});

test("interface: codigo da figurinha", () => {
  assert.equal(stickerCode(section("brasil")), "BRA");
  assert.equal(stickerCode(section("marrocos")), "MAR");
  assert.equal(stickerCode(section("coca-cola")), "CC");
  assert.equal(sectionExportCode(section("marrocos")), "MOR");
  assert.equal(new Set(sections.map(stickerCode)).size, sections.length);
});

test("interface: busca por nome, codigo e texto sem acento", () => {
  const search = (query) => sections.filter((item) => matchesSearch(item, query)).map((item) => item.id);
  assert.deepEqual(search("bra"), ["brasil"]);
  assert.deepEqual(search("japao"), search("Japão"));
  assert.equal(search("mar").includes("marrocos"), true);
  assert.equal(search("sul").includes("coreia-do-sul"), true);
  assert.deepEqual(search("atlantida"), []);
  assert.equal(search("  ").length, sections.length);
});

test("interface: resumo do registro junta por selecao", () => {
  const start = setOwned(createEmptyCollection(album.id), "brasil-10", true);
  const commands = parseStickerCommands("Brasil 12 4 10, Haiti 1, Brasil 99, Brasul 4", albumIndex);
  const summary = summarizeResults(applyParsedCommands(start, commands).results);

  assert.deepEqual(summary.added.map(({ section: item, numbers }) => [item.id, numbers]), [["brasil", [4, 12]], ["haiti", [1]]]);
  assert.deepEqual(summary.addedIds, ["brasil-12", "brasil-4", "haiti-1"]);
  assert.deepEqual(summary.repeated.map(({ section: item, numbers }) => [item.id, numbers]), [["brasil", [10]]]);
  assert.equal(summary.repeatedTotal, 1);
  assert.deepEqual(summary.problems, ["Brasil 99 não existe neste álbum.", 'Não foi possível identificar a seção "brasul".']);
});

test("interface: desfazer o registro devolve a colecao anterior", () => {
  const start = setOwned(createEmptyCollection(album.id), "brasil-10", true);
  const applied = applyParsedCommands(start, parseStickerCommands("Brasil 10 11 12", albumIndex));
  const { addedIds } = summarizeResults(applied.results);
  const undone = addedIds.reduce((next, id) => setOwned(next, id, false), applied.collection);
  assert.deepEqual(undone.ownedStickerIds, start.ownedStickerIds);
});

test("interface: 100% so aparece com o album completo", () => {
  assert.equal(displayPercent({ owned: 979, total: 980 }), 99);
  assert.equal(displayPercent({ owned: 980, total: 980 }), 100);
  assert.equal(displayPercent({ owned: 0, total: 0 }), 0);
});

test("interface: singular e plural", () => {
  assert.equal(countLabel(1, "figurinha", "figurinhas"), "1 figurinha");
  assert.equal(countLabel(2, "figurinha", "figurinhas"), "2 figurinhas");
  assert.equal(remainingLabel(1), "Falta 1");
  assert.equal(remainingLabel(12), "Faltam 12");
});

test("interface: texto colado nunca vira HTML", () => {
  const attack = '<img src=x onerror="alert(1)">';
  assert.equal(escapeHtml(attack), "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");

  const { problems } = summarizeResults(parseStickerCommands(`ZZZ9 ${attack}`, albumIndex));
  assert.ok(problems.length > 0);
  assert.equal(problemsTemplate([...problems, attack]).includes("<img"), false);
  assert.equal(outputBlock({ title: attack }).includes("<img"), false);
});

test("interface: card, grade e linhas usam os dados da secao", () => {
  const brasil = section("brasil");
  assert.match(cardTemplate(brasil), /href="#\/brasil"/);
  assert.equal(cardTemplate(brasil).split("<i></i>").length - 1, 20);
  assert.match(stickerTemplate(section("fwc"), section("fwc").stickers[0], 0), /data-sticker-id="fwc-0"/);
  assert.equal(stickerRowsTemplate([{ section: brasil, numbers: [1, 2] }]).split('class="chip"').length - 1, 2);
});

test("interface: o codigo encontra na pagina todos os elementos que usa", () => {
  const page = read("index.html");
  const ids = read("src/js/app.js").match(/Object\.fromEntries\(\s*\[([\s\S]*?)\]\.map/)[1].match(/"(\w+)"/g).map((id) => id.slice(1, -1));
  assert.ok(ids.length > 40);
  for (const id of ids) assert.equal(page.split(`id="${id}"`).length - 1, 1, id);
});

test("offline: o service worker guarda tudo o que o app usa", async () => {
  const saved = new Map();
  const listeners = new Map();
  const respond = (url, redirected = false) => ({ ok: true, status: 200, redirected, body: url, json: async () => JSON.parse(read(url)) });
  const cache = {
    addAll: async (requests) => requests.forEach(({ url }) => saved.set(url, respond(url))),
    put: async (url, response) => saved.set(url, response),
    match: async (url) => saved.get(url)
  };
  class Request {
    constructor(url) {
      this.url = url;
    }
  }
  class Response {
    constructor(body, { status }) {
      Object.assign(this, { body, status, ok: true, redirected: false });
    }
  }

  runInNewContext(read("sw.js"), {
    Request,
    Response,
    caches: { open: async () => cache },
    fetch: async ({ url }) => respond(url, true),
    self: { addEventListener: (type, listener) => listeners.set(type, listener), skipWaiting() {} }
  });
  let installed;
  listeners.get("install")({ waitUntil: (promise) => (installed = promise) });
  await installed;

  const modules = readdirSync(new URL("src/js/", root)).map((name) => `./src/js/${name}`);
  const linked = [...read("index.html").matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((match) => match[1]);
  for (const file of [...modules, ...linked, ...sections.map(flagUrl)]) assert.equal(saved.has(file), true, file);
  for (const file of modules) assert.equal(linked.includes(file), true, `${file} sem modulepreload`);
  for (const file of saved.keys()) if (file !== "./") assert.equal(exists(file), true, file);
  assert.equal(saved.get("./").redirected, false);
});
