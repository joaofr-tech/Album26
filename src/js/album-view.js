import { sectionExportCode } from "./export.js";
import { normalizeText } from "./parser.js";

const DARK_INK = "#14231f";
const LIGHT_INK = "#ffffff";

// Grupos da Copa na ordem do catalogo; o que nao tem grupo fica em "Outras figurinhas".
export function albumGroups(album) {
  const sections = new Map(album.sections.map((section) => [section.id, section]));
  const grouped = new Set();

  const groups = (album.groups || []).map((group) => ({
    id: group.id,
    label: group.id,
    name: `Grupo ${group.id}`,
    sections: group.sections.map((id) => {
      grouped.add(id);
      return sections.get(id);
    })
  }));

  const others = album.sections.filter((section) => !grouped.has(section.id));
  if (others.length > 0) groups.push({ id: "outras", label: null, name: "Outras figurinhas", sections: others });
  return groups;
}

export function groupOfSection(groups, sectionId) {
  return groups.find((group) => group.sections.some((section) => section.id === sectionId)) || null;
}

export function neighborSections(groups, sectionId) {
  const ordered = groups.flatMap((group) => group.sections);
  const index = ordered.findIndex((section) => section.id === sectionId);
  return { previous: ordered[index - 1] || null, next: ordered[index + 1] || null };
}

// Codigo impresso na figurinha (MAR), que pode diferir do codigo de exportacao (MOR).
export function stickerCode(section) {
  if (section.checklistAliases?.length > 0) return section.checklistAliases[0];
  if (section.id === "coca-cola") return "CC";
  return sectionExportCode(section);
}

export function matchesSearch(section, query) {
  const needle = normalizeText(query);
  if (!needle) return true;
  return [section.name, ...(section.aliases || []), ...(section.checklistAliases || [])].some((term) => ` ${normalizeText(term)}`.includes(` ${needle}`));
}

function luminance(hex) {
  const [red, green, blue] = [1, 3, 5]
    .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first, second) {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((left, right) => right - left);
  return (lighter + 0.05) / (darker + 0.05);
}

export function readableInk(background) {
  return contrastRatio(background, LIGHT_INK) >= contrastRatio(background, DARK_INK) ? LIGHT_INK : DARK_INK;
}

function collectBySection(results) {
  const groups = new Map();
  for (const { section, number } of results) {
    if (!groups.has(section.id)) groups.set(section.id, { section, numbers: new Set() });
    groups.get(section.id).numbers.add(number);
  }
  return [...groups.values()].map(({ section, numbers }) => ({ section, numbers: [...numbers].sort((left, right) => left - right) }));
}

// Junta os resultados linha a linha do registro em blocos por selecao.
export function summarizeResults(results) {
  const added = results.filter((result) => result.status === "added");
  const repeated = results.filter((result) => result.status === "already-owned");
  const problems = results.filter((result) => !["added", "already-owned"].includes(result.status)).map((result) => result.message);

  return {
    added: collectBySection(added),
    addedIds: added.map((result) => result.sticker.id),
    repeated: collectBySection(repeated),
    repeatedTotal: repeated.length,
    problems: [...new Set(problems)]
  };
}

// 100% so aparece com o album completo; antes disso arredonda para baixo.
export function displayPercent({ owned, total }) {
  return total === 0 ? 0 : Math.floor((owned / total) * 100);
}

export function countLabel(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function remainingLabel(missing) {
  return `${missing === 1 ? "Falta" : "Faltam"} ${missing}`;
}

export function escapeHtml(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}
