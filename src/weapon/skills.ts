// 三武器 × 招式定义（纯数据）。对齐原项目 PlayerCombat 的招式差异。
import { WeaponType as W } from './types';

export type Shape = 'sector' | 'line' | 'circle' | 'multi';

export interface MoveDef {
  name: string;
  desc: string;
  mult: number;        // 伤害倍率（相对面板攻击）
  shape: Shape;
  range: number;       // 半径/长度/圆形半径
  arc?: number;        // 扇形弧度
  width?: number;      // 线宽
  hits?: number;       // multi：命中次数
  techCost: number;    // 技力消耗
  cd: number;          // 冷却 ms
  color: number;
}

// 普攻：三武器都是扇形，范围/倍率略有差异
const basic: Record<number, MoveDef> = {
  [W.KnightSword]: { name: '挥砍', desc: '扇形斩击', mult: 1.0, shape: 'sector', range: 46, arc: 1.15, techCost: 0, cd: 320, color: 0xc8e8ff },
  [W.Spear]:       { name: '突刺', desc: '窄幅直刺', mult: 1.1, shape: 'line', range: 56, width: 14, techCost: 0, cd: 280, color: 0xc8ffe0 },
  [W.Axe]:         { name: '横扫', desc: '宽幅重斩', mult: 1.3, shape: 'sector', range: 44, arc: 1.9, techCost: 0, cd: 420, color: 0xffc8a0 },
};

// 重击（蓄力）：剑气穿透 / 四连刺 / 砸地裂痕
const heavy: Record<number, MoveDef> = {
  [W.KnightSword]: { name: '剑气', desc: '蓄力直线穿透', mult: 2.2, shape: 'line', range: 110, width: 26, techCost: 0, cd: 700, color: 0x9fd8ff },
  [W.Spear]:       { name: '连环突刺', desc: '四段高速突刺', mult: 0.9, shape: 'multi', range: 50, arc: 1.57, hits: 4, techCost: 0, cd: 750, color: 0xc8ffe0 },
  [W.Axe]:         { name: '裂地砸', desc: '范围砸地两道裂痕', mult: 2.4, shape: 'line', range: 80, width: 34, techCost: 0, cd: 900, color: 0xffa060 },
};

// Q 技能：增伤 / 攻速 / 额外裂痕（增益类）
export interface BuffDef {
  name: string;
  desc: string;
  techCost: number;
  cd: number;
  duration: number;   // ms
  color: number;
  buff: 'damage' | 'aspd' | 'crack';
  value: number;
}
const skillQ: Record<number, BuffDef> = {
  [W.KnightSword]: { name: '战意', desc: '20秒增伤50%', techCost: 10, cd: 4000, duration: 20000, color: 0x7fb8ff, buff: 'damage', value: 50 },
  [W.Spear]:       { name: '疾风', desc: '20秒攻速+40%', techCost: 10, cd: 4000, duration: 20000, color: 0x9fffaa, buff: 'aspd', value: 40 },
  [W.Axe]:         { name: '裂痕', desc: '20秒重击追加裂痕', techCost: 10, cd: 4000, duration: 20000, color: 0xffa060, buff: 'crack', value: 1 },
};

// E 技能：落剑范围 / 金身无敌 / 三向地裂
const skillE: Record<number, MoveDef> = {
  [W.KnightSword]: { name: '圣剑', desc: '鼠标处范围伤害', mult: 3.0, shape: 'circle', range: 52, techCost: 10, cd: 5000, color: 0xb8d8ff },
  [W.Spear]:       { name: '金身', desc: '5秒无敌', mult: 0, shape: 'circle', range: 0, techCost: 10, cd: 8000, color: 0xffe080 },
  [W.Axe]:         { name: '三向地裂', desc: '三道扇形地裂', mult: 2.0, shape: 'multi', range: 90, arc: 0.9, hits: 3, techCost: 10, cd: 5500, color: 0xff8040 },
};

export function getBasic(w: W): MoveDef { return basic[w]; }
export function getHeavy(w: W): MoveDef { return heavy[w]; }
export function getQ(w: W): BuffDef { return skillQ[w]; }
export function getE(w: W): MoveDef { return skillE[w]; }

/** 蓄力倍率：剑气随蓄力 1.0x→2.0x；这里返回 [0,1] 蓄力比例对应的实际倍率系数 */
export function chargeMultiplier(w: W, ratio: number): number {
  const r = Math.max(0, Math.min(1, ratio));
  if (w === W.KnightSword) return 1.0 + r; // 蓄满翻倍
  return 1.0 + r * 0.5; // 其他武器蓄力收益略低
}
