import { CFG, type EnemyKind } from './config';
import { enemyCountForLayer, enemyDamageForLayer, enemyHpForLayer, enemySpeedForLayer } from './curves';

export interface EnemyStats {
  hp: number;
  damage: number;
  speed: number;
}

export function enemyCountForWave(layer: number): number {
  const base = enemyCountForLayer(layer);
  return layer % 3 === 0 ? Math.max(1, Math.round(base * 0.6)) : base;
}

export function enemyStatsForLayer(kind: EnemyKind | 'boss', layer: number): EnemyStats {
  const spec = kind === 'boss' ? CFG.boss : CFG.enemies[kind];
  return {
    hp: Math.round(spec.hp * enemyHpForLayer(layer)),
    damage: Math.round(spec.damage * enemyDamageForLayer(layer)),
    speed: Math.round(spec.speed * enemySpeedForLayer(layer) * 100) / 100,
  };
}
