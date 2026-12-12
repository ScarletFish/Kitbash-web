// 背包物品数据（模块级共享，跨场景/跨层保留）
import { CFG } from './config';

export interface Item {
  name: string;
  kind: 'weapon' | 'gem' | 'consumable' | 'key' | 'empty';
  color: number;
  tex: string;      // 图标纹理 key
  desc: string;
  stack?: number;
}

const it = (name: string, kind: Item['kind'], color: number, tex: string, desc: string): Item =>
  ({ name, kind, color, tex, desc });

// 固定 24 格，空格用 kind='empty'
export const inventory: Item[] = [
  it('骑士剑', 'weapon', 0xd8d8e8, 'sword', '基础长剑 · 攻击 5'),
  it('长枪', 'weapon', 0xc8b8a0, 'sword', '刺击武器 · 攻击 7 / 攻速 -10%'),
  it('巨斧', 'weapon', 0xe0a060, 'sword', '重击武器 · 攻击 12 / 攻速 -30%'),
  it('生命宝石', 'gem', 0xe05252, 'potion', '镶嵌：受击回血 +2'),
  it('力量宝石', 'gem', 0xff8844, 'coin', '镶嵌：攻击 +3'),
  it('迅捷宝石', 'gem', CFG.palette.energy, 'coin', '镶嵌：移速 +12%'),
  it('钥匙', 'key', 0xffd54f, 'coin', '开启宝箱'),
  it('生命药水', 'consumable', 0x66ddaa, 'potion', '使用：恢复 8 点生命'),
  ...Array.from({ length: 16 }, () => it('', 'empty', 0, '', '')),
];

import { swapItemsIn } from './slotLogic.js';

export function swapItems(a: number, b: number) {
  swapItemsIn(inventory, a, b);
}
