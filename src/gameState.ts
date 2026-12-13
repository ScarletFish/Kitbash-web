import { CFG } from './config';
import { techMaxForLayer } from './weapon/skills';

type Listener = () => void;

class GameState {
  private listeners = new Set<Listener>();
  private _gold = 0;
  private _hp: number = CFG.player.hpMax;
  private _maxHp: number = CFG.player.hpMax;
  private _energy: number;
  private _maxEnergy: number;
  private _layer = 1;
  private _kills = 0;

  constructor() {
    this._maxEnergy = techMaxForLayer(1);
    this._energy = this._maxEnergy;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit() {
    this.listeners.forEach(fn => fn());
  }

  get gold() { return this._gold; }
  set gold(v: number) {
    if (v === this._gold) return;
    this._gold = v;
    this.emit();
  }

  get hp() { return this._hp; }
  set hp(v: number) {
    if (v === this._hp) return;
    this._hp = v;
    this.emit();
  }

  get maxHp() { return this._maxHp; }
  set maxHp(v: number) {
    if (v === this._maxHp) return;
    this._maxHp = v;
    this.emit();
  }

  get energy() { return this._energy; }
  set energy(v: number) {
    if (v === this._energy) return;
    this._energy = v;
    this.emit();
  }

  get maxEnergy() { return this._maxEnergy; }
  set maxEnergy(v: number) {
    if (v === this._maxEnergy) return;
    this._maxEnergy = v;
    this.emit();
  }

  get layer() { return this._layer; }
  get kills() { return this._kills; }

  setLayer(layer: number) {
    const next = Math.max(1, Math.min(999, Math.floor(layer)));
    if (next === this._layer && this._maxEnergy === techMaxForLayer(next)) return;
    this._layer = next;
    this._maxEnergy = techMaxForLayer(next);
    this._energy = this._maxEnergy;
    this.emit();
  }

  addKills(n = 1) {
    this._kills += n;
    this.emit();
  }

  heal(n: number) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  gainTech(n: number) {
    this.energy = Math.min(this.maxEnergy, this.energy + n);
  }

  spendTech(n: number): boolean {
    if (this.energy < n) return false;
    this.energy -= n;
    return true;
  }

  syncMaxHp(bonusHealth: number) {
    const next = CFG.player.hpMax + bonusHealth;
    if (next === this._maxHp) return;
    this._maxHp = next;
    this._hp = Math.min(this._hp, next);
    this.emit();
  }

  reset(layer = 1) {
    this._gold = 0;
    this._hp = CFG.player.hpMax;
    this._maxHp = CFG.player.hpMax;
    this._layer = Math.max(1, Math.min(999, Math.floor(layer)));
    this._maxEnergy = techMaxForLayer(this._layer);
    this._energy = this._maxEnergy;
    this._kills = 0;
    this.emit();
  }

  restore(snapshot: {
    layer: number; hp: number; maxHp: number; energy: number;
    maxEnergy: number; gold: number; kills: number;
  }) {
    this._layer = Math.max(1, Math.min(999, Math.floor(snapshot.layer)));
    this._maxHp = snapshot.maxHp;
    this._hp = Math.min(Math.max(0, snapshot.hp), snapshot.maxHp);
    this._maxEnergy = snapshot.maxEnergy;
    this._energy = Math.min(Math.max(0, snapshot.energy), snapshot.maxEnergy);
    this._gold = snapshot.gold;
    this._kills = snapshot.kills;
    this.emit();
  }
}

export const gameState = new GameState();
