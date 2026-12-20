import { gameState } from './gameState';
import { weaponState } from './weapon/state';
import { PART_BAG_SIZE, GEM_BAG_SIZE, LOADOUT_COUNT } from './weapon/inventoryModel';
import { makeInitialWeapon } from './weapon/catalog';
import { type PartInstance, type GemType, WeaponType, PartSlot, GemType as GemEnum } from './weapon/types';
import { relicState } from './relic/state';
import { RelicId, type PlacedRelic } from './relic/types';
import { fitsShape, relicDef } from './relic/catalog';
import { cellsOf, withinBoard } from './relic/board';

export const SAVE_KEY = 'kitbash.save.v1';
const SAVE_VERSION = 3;
const LOADOUT_VERSION = 2;
const LEGACY_VERSION = 1;

export interface WeaponSave {
  starterGiven: boolean;
  loadouts: (PartInstance | null)[][];
  activeLoadout: number;
  parts: (PartInstance | null)[];
  gems: (GemType | null)[];
}

export interface SaveData {
  version: number;
  layer: number;
  hp: number;
  maxHp: number;
  energy: number;
  maxEnergy: number;
  gold: number;
  kills: number;
  cleared: boolean;
  weapon: WeaponSave;
  relics: PlacedRelic[];
  /** 已获得但未放置的遗物 */
  relicStash: RelicId[];
}

let roomCleared = false;

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function clonePart(part: PartInstance): PartInstance {
  return {
    id: part.id,
    weapon: part.weapon,
    slot: part.slot,
    statValue: part.statValue,
    socketCount: part.socketCount,
    gems: part.gems.slice(0, 4) as (GemType | null)[],
    isInitial: part.isInitial,
  };
}

function validPart(value: unknown): value is PartInstance {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return isInt(p.id)
    && isInt(p.weapon) && p.weapon >= WeaponType.KnightSword && p.weapon <= WeaponType.Axe
    && isInt(p.slot) && p.slot >= PartSlot.Head && p.slot <= PartSlot.Tip
    && isFiniteNum(p.statValue)
    && isInt(p.socketCount) && p.socketCount >= 0 && p.socketCount <= 4
    && Array.isArray(p.gems) && p.gems.length === 4
    && p.gems.every(g => g === null || (isInt(g) && g >= GemEnum.Attack && g <= GemEnum.Purity))
    && typeof p.isInitial === 'boolean';
}

function parsePart(value: unknown): PartInstance {
  const p = value as PartInstance;
  return {
    id: p.id,
    weapon: p.weapon,
    slot: p.slot,
    statValue: p.statValue,
    socketCount: p.socketCount,
    gems: Array.from({ length: 4 }, (_, i) => p.gems[i] ?? null),
    isInitial: p.isInitial,
  };
}

function validPlacedRelic(value: unknown): value is PlacedRelic {
  if (!value || typeof value !== 'object') return false;
  const r = value as Record<string, unknown>;
  if (!isInt(r.id) || r.id < RelicId.FullBoardResonance || r.id > RelicId.BloodPayment) return false;
  if (!isInt(r.x) || !isInt(r.y) || !isInt(r.w) || !isInt(r.h)) return false;
  const x = r.x as number, y = r.y as number, w = r.w as number, h = r.h as number;
  if (!withinBoard(x, y, w, h)) return false;
  return fitsShape(relicDef(r.id as RelicId), w, h);
}

/** 校验并克隆板材；坐标越界、形状不符、互相重叠都视为坏档 */
function parseRelics(raw: unknown): PlacedRelic[] | null {
  if (!Array.isArray(raw) || !raw.every(validPlacedRelic)) return null;
  const used = new Set<string>();
  const relics: PlacedRelic[] = [];
  for (const r of raw as PlacedRelic[]) {
    for (const c of cellsOf(r)) {
      const key = `${c.x},${c.y}`;
      if (used.has(key)) return null;
      used.add(key);
    }
    relics.push({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h });
  }
  return relics;
}

/** 校验待放置栏：未知 id、重复、与已放置遗物冲突都视为坏档 */
function parseRelicStash(raw: unknown, placed: readonly PlacedRelic[]): RelicId[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const placedIds = new Set(placed.map(r => r.id));
  const seen = new Set<number>();
  const stash: RelicId[] = [];
  for (const value of raw) {
    if (!isInt(value) || value < RelicId.FullBoardResonance || value > RelicId.BloodPayment) return null;
    if (seen.has(value) || placedIds.has(value)) return null;
    seen.add(value);
    stash.push(value as RelicId);
  }
  return stash;
}

export function captureSave(): SaveData {
  return {
    version: SAVE_VERSION,
    layer: gameState.layer,
    hp: gameState.hp,
    maxHp: gameState.maxHp,
    energy: gameState.energy,
    maxEnergy: gameState.maxEnergy,
    gold: gameState.gold,
    kills: gameState.kills,
    cleared: roomCleared,
    weapon: {
      starterGiven: weaponState.starterGiven,
      loadouts: weaponState.inv.loadouts.map(set => set.map(p => p ? clonePart(p) : null)),
      activeLoadout: weaponState.inv.activeLoadout,
      parts: weaponState.inv.parts.map(p => p ? clonePart(p) : null),
      gems: weaponState.inv.gems.slice(),
    },
    relics: relicState.placed.map(r => ({ ...r })),
    relicStash: relicState.stash.slice(),
  };
}

export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object') return null;
    if (data.version !== LEGACY_VERSION && data.version !== LOADOUT_VERSION && data.version !== SAVE_VERSION) return null;
    const version = data.version as number;
    if (!isInt(data.layer) || data.layer < 1 || data.layer > 999) return null;
    if (!isFiniteNum(data.hp) || data.hp < 0) return null;
    if (!isFiniteNum(data.maxHp) || data.maxHp <= 0) return null;
    if (!isFiniteNum(data.energy) || data.energy < 0) return null;
    if (!isFiniteNum(data.maxEnergy) || data.maxEnergy <= 0) return null;
    if (!isFiniteNum(data.gold) || data.gold < 0) return null;
    if (!isInt(data.kills) || data.kills < 0) return null;

    const w = data.weapon as Record<string, unknown> | null;
    if (!w || typeof w !== 'object') return null;
    if (typeof w.starterGiven !== 'boolean') return null;
    const { parts, gems } = w;
    if (!Array.isArray(parts) || parts.length > PART_BAG_SIZE || !parts.every(p => p === null || validPart(p))) return null;
    if (!Array.isArray(gems) || gems.length > GEM_BAG_SIZE
      || !gems.every(g => g === null || (isInt(g) && g >= GemEnum.Attack && g <= GemEnum.Purity))) return null;

    // v1 只有单套装备，迁移为「套装 A = 原装备，套装 B = 初始长枪」
    let loadouts: (PartInstance | null)[][];
    let activeLoadout = 0;
    if (version === LEGACY_VERSION) {
      const equipped = w.equipped;
      if (!Array.isArray(equipped) || equipped.length !== 4 || !equipped.every(validPart)) return null;
      loadouts = [equipped.map(parsePart), makeInitialWeapon(WeaponType.Spear)];
    } else {
      const rawSets = w.loadouts;
      if (!Array.isArray(rawSets) || rawSets.length !== LOADOUT_COUNT) return null;
      const validSet = (set: unknown) =>
        Array.isArray(set) && set.length === 4 && set.every(p => p === null || validPart(p));
      if (!rawSets.every(validSet)) return null;
      loadouts = (rawSets as (PartInstance | null)[][]).map(set => set.map(p => p == null ? null : parsePart(p)));
      if (!isInt(w.activeLoadout) || w.activeLoadout < 0 || w.activeLoadout >= LOADOUT_COUNT) return null;
      activeLoadout = w.activeLoadout;
    }

    // 生效套装必须四部位齐全
    if (!loadouts[activeLoadout].every(p => p != null)) return null;

    // v1 / v2 没有遗物板材，迁移为空板；v3 起完整校验
    let relics: PlacedRelic[] = [];
    let relicStash: RelicId[] = [];
    if (version >= SAVE_VERSION) {
      const parsedRelics = parseRelics(data.relics);
      if (!parsedRelics) return null;
      relics = parsedRelics;
      const parsedStash = parseRelicStash(data.relicStash, relics);
      if (!parsedStash) return null;
      relicStash = parsedStash;
    }

    return {
      version: SAVE_VERSION,
      layer: data.layer,
      hp: Math.min(data.hp, data.maxHp),
      maxHp: data.maxHp,
      energy: Math.min(data.energy, data.maxEnergy),
      maxEnergy: data.maxEnergy,
      gold: data.gold,
      kills: data.kills,
      cleared: typeof data.cleared === 'boolean' ? data.cleared : false,
      weapon: {
        starterGiven: w.starterGiven,
        loadouts,
        activeLoadout,
        parts: Array.from({ length: PART_BAG_SIZE }, (_, i) => parts[i] == null ? null : parsePart(parts[i])),
        gems: Array.from({ length: GEM_BAG_SIZE }, (_, i) => gems[i] == null ? null : gems[i] as GemType),
      },
      relics,
      relicStash,
    };
  } catch {
    return null;
  }
}

const SAVE_LOG = typeof import.meta.env !== 'undefined' && import.meta.env.DEV;
const saveLog = (...args: unknown[]) => { if (SAVE_LOG) console.log('[save]', ...args); };
const currentOrigin = () => typeof location === 'undefined' ? 'n/a' : location.origin;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readSave(): SaveData | null {
  const store = storage();
  if (!store) {
    saveLog('read skipped: localStorage unavailable', currentOrigin());
    return null;
  }
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) {
      saveLog('read: no save', currentOrigin());
      return null;
    }
    const save = parseSave(raw);
    saveLog('read:', currentOrigin(), save ? `layer=${save.layer} cleared=${save.cleared} bytes=${raw.length}` : 'invalid save');
    return save;
  } catch (err) {
    saveLog('read failed:', currentOrigin(), err);
    return null;
  }
}

export function writeSave(): void {
  const store = storage();
  if (!store) {
    saveLog('write skipped: localStorage unavailable', currentOrigin());
    return;
  }
  try {
    const raw = JSON.stringify(captureSave());
    store.setItem(SAVE_KEY, raw);
    saveLog('write:', currentOrigin(), `layer=${gameState.layer} bytes=${raw.length}`);
  } catch (err) {
    saveLog('write failed:', currentOrigin(), err);
  }
}

export function clearSave(): void {
  const store = storage();
  if (!store) {
    saveLog('clear skipped: localStorage unavailable', currentOrigin());
    return;
  }
  try {
    store.removeItem(SAVE_KEY);
    saveLog('clear:', currentOrigin());
  } catch (err) {
    saveLog('clear failed:', currentOrigin(), err);
  }
}

export function setRoomCleared(value: boolean): void {
  roomCleared = value;
}

export function restoreSave(data: SaveData): void {
  saveLog('restore:', `layer=${data.layer} cleared=${data.cleared}`);
  roomCleared = data.cleared;
  relicState.restore(data.relics, data.relicStash);
  weaponState.restore(data.weapon);
  gameState.restore(data);
}

export function resetProgress(): void {
  saveLog('reset progress');
  roomCleared = false;
  clearSave();
  weaponState.reset();
  gameState.reset(1);
}

export function initAutoSave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = undefined; writeSave(); }, 300);
  };
  const unsubGame = gameState.subscribe(schedule);
  const unsubWeapon = weaponState.subscribe(schedule);
  return () => {
    if (timer) clearTimeout(timer);
    unsubGame();
    unsubWeapon();
  };
}
