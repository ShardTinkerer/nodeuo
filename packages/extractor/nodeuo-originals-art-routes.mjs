import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  BODY_ELF_FEMALE, BODY_ELF_MALE, BODY_GARGOYLE_FEMALE, BODY_GARGOYLE_MALE,
  BODY_HUMAN_FEMALE, BODY_HUMAN_MALE,
} from '../../apps/client/src/shared/bodies.js';
import { originalHumanoidCreatureBody, originalTribalPaintReferenceBody } from '../../apps/client/src/assets/originals-creature-animations.js';

const defaultDefinitions = new URL('../../apps/scripts/src/data/config/mobile-types.json', import.meta.url);
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const playerNames = new Map([
  [BODY_HUMAN_MALE, 'human-male'], [BODY_HUMAN_FEMALE, 'human-female'],
  [0x192, 'human-male-ghost'], [0x193, 'human-female-ghost'],
  [BODY_ELF_MALE, 'elf-male'], [BODY_ELF_FEMALE, 'elf-female'],
  [0x25f, 'elf-male-ghost'], [0x260, 'elf-female-ghost'],
  [BODY_GARGOYLE_MALE, 'gargoyle-male'], [BODY_GARGOYLE_FEMALE, 'gargoyle-female'],
  [0x2b6, 'gargoyle-male-ghost'], [0x2b7, 'gargoyle-female-ghost'],
]);

function paddedNumber(value, length) {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Expected a non-negative animation id');
  return String(value).padStart(length, '0');
}

function slug(name) {
  return typeof name === 'string' ? name.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48).replace(/-+$/, '') : '';
}

export function originalsBodyDirectory(body, { kind, name } = {}) {
  const id = paddedNumber(body, 4);
  const type = String(kind ?? '').toUpperCase();
  const playerName = playerNames.get(body);
  const humanoidCreature = originalHumanoidCreatureBody(body) || originalTribalPaintReferenceBody(body) !== undefined;
  let base = 'mobs';
  if (type === 'EQUIPMENT') base = 'mobiles/equipment';
  else if (playerName || type === 'PLAYER' || (type === 'HUMAN' && !humanoidCreature)) base = 'mobiles/player';
  const label = (base === 'mobiles/player' && playerName) || slug(name);
  return `${base}/${label ? `${id}-${label}` : `body-${id}`}`;
}

export function originalsMobileDirectory(body, group, direction, options) {
  return `${originalsBodyDirectory(body, options)}/group-${paddedNumber(group, 2)}/dir-${paddedNumber(direction, 1)}`;
}

function preferLabel(label, previous) {
  return label && (!previous || label.length < previous.length || (label.length === previous.length && label < previous));
}

function baseCreatureNames(definitions) {
  const names = new Map();
  for (const { body, kind, servuoPath } of definitions) {
    if (!Number.isSafeInteger(body) || !kind) continue;
    const baseKind = /[/\\]Normal[/\\]/i.test(servuoPath ?? '');
    const label = slug(kind);
    if (!label) continue;
    const current = names.get(body);
    if (!current || (baseKind && !current.baseKind) || (baseKind === current.baseKind
      && preferLabel(label, current.label))) {
      names.set(body, { label, baseKind });
    }
  }
  return names;
}

async function equipmentNames(assets) {
  const names = new Map();
  const data = await readJson(resolve(assets, 'tiledata.json')).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return {};
  });
  for (const item of Object.values(data.statics ?? {})) {
    const animId = item?.animId;
    if (!Number.isSafeInteger(animId) || animId <= 0) continue;
    const label = slug(item.name);
    if (!names.has(animId) || preferLabel(label, names.get(animId))) names.set(animId, label);
  }
  return names;
}

/** Index native frame keys by the lowest numbered body/group/direction that owns them. */
export async function readOriginalsMobileRoutes(assets, creatureAnimations = {}, { definitionsPath = defaultDefinitions } = {}) {
  const [catalog, definitions, equipment] = await Promise.all([
    readJson(resolve(assets, 'nodeuo-originals-support/index.json')),
    readJson(definitionsPath),
    equipmentNames(assets),
  ]);
  const index = await readJson(resolve(assets, catalog.mobileIndex));
  const names = baseCreatureNames(definitions);
  const routes = new Map();
  function addBodies(bodies) {
    for (const [id, { actions }] of Object.entries(bodies)) {
      const body = Number(id);
      const kind = index.mobTypes?.[id]?.type ?? creatureAnimations[id]?.type
        ?? (equipment.has(body) && !playerNames.has(body) && !names.has(body) ? 'EQUIPMENT' : undefined);
      const name = kind === 'EQUIPMENT' ? equipment.get(body) : creatureAnimations[id]?.name || names.get(body)?.label;
      for (const [group, { dirs }] of Object.entries(actions)) {
        for (const [direction, frames] of Object.entries(dirs)) {
          const route = originalsMobileDirectory(body, Number(group), Number(direction), { kind, name });
          for (const frame of frames) {
            const key = frame?.customFile ?? frame?.file;
            if (key && !routes.has(key)) routes.set(key, route);
          }
        }
      }
    }
  }
  for (const { file } of Object.values(index.shards ?? {})) {
    addBodies((await readJson(resolve(assets, file))).bodies);
  }
  if (!index.shards) addBodies(index.bodies ?? {});
  return routes;
}
