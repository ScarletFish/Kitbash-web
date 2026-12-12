// 色板集中管理：换主题只改 ACTIVE_PALETTE 一行，全局生效。
// 宝石/词条等语义色不随主题变化，保留在各业务文件中。

export interface Palette {
  name: string;
  // 场景
  bg: number; floor: number; floorAlt: number; wall: number; wallTop: number; grout: number;
  // 功能色
  gold: number; hp: number; energy: number;
  accent: number; accentHover: number; onAccent: number;
  text: number; dim: number;
  // 文字强度（数值，UI 里用 hex() 转字符串给 Text）
  textBody: number; textMuted: number; textDim: number;
  // 面板 / 格子 / 边框
  panel: number; panelAlt: number;
  slotEmpty: number; slotFilled: number; slotSelected: number;
  border: number; borderLit: number; borderDim: number;
  // 美术
  armor: number; armorDark: number; portal: number; portalBright: number; dust: number;
  // 光照（fog 为整场冷雾色，叠在场景上压暗并偏冷；glow 为角色/技能的加色光斑；enemyGlow 为敌人微光）
  fog: number; glow: number; enemyGlow: number;
}

// ① 熔火余烬：炭棕黑 + 琥珀橙（默认，最贴合地牢/血战/金币主题）
// fog 取冷灰蓝而非纯蓝：B-R 差过大会把暖棕地板整体刷成蓝灰，只剩中心一小块暖色
const ember: Palette = {
  name: 'ember',
  bg: 0x14100e, floor: 0x2b231c, floorAlt: 0x342a21, wall: 0x56432f, wallTop: 0x6b5439, grout: 0x1b1410,
  gold: 0xffc94a, hp: 0xe05252, energy: 0xff9838,
  accent: 0xffb300, accentHover: 0xffcc4d, onAccent: 0x2b1c08,
  text: 0xf5e9d6, dim: 0x9c8972, textBody: 0xdcc7aa, textMuted: 0xc4a882, textDim: 0x8f7a62,
  panel: 0x1b1410, panelAlt: 0x261d16, slotEmpty: 0x1f1712, slotFilled: 0x33261a, slotSelected: 0x5c401c,
  border: 0x4a3a29, borderLit: 0x6e5738, borderDim: 0x33271c,
  armor: 0x9c3b2e, armorDark: 0x6b281f, portal: 0xffb300, portalBright: 0xffd970, dust: 0x6b4f2e,
  fog: 0x101c30, glow: 0xc9dcff, enemyGlow: 0x7fa8e8,
};

// ② 苔痕青铜：墨绿 + 青铜金
const moss: Palette = {
  name: 'moss',
  bg: 0x0e1410, floor: 0x1c2820, floorAlt: 0x233024, wall: 0x3d4f38, wallTop: 0x4f6447, grout: 0x111a13,
  gold: 0xe8c25a, hp: 0xd8524a, energy: 0x8bc34a,
  accent: 0xc9a227, accentHover: 0xe3bd4a, onAccent: 0x1a2010,
  text: 0xeaeedd, dim: 0x93a184, textBody: 0xd2dcc0, textMuted: 0xadc08a, textDim: 0x7a8b68,
  panel: 0x121a14, panelAlt: 0x1b261c, slotEmpty: 0x141e16, slotFilled: 0x243122, slotSelected: 0x3b4a24,
  border: 0x3d4f38, borderLit: 0x5f744a, borderDim: 0x253020,
  armor: 0x5b6b3a, armorDark: 0x3c4a26, portal: 0xc9a227, portalBright: 0xe8d27a, dust: 0x3d4f38,
  fog: 0x081a18, glow: 0xc8e8d8, enemyGlow: 0x86c8a0,
};

// ③ 灰烬赤潮：中性深灰 + 血红
const ash: Palette = {
  name: 'ash',
  bg: 0x121212, floor: 0x252525, floorAlt: 0x2d2d2d, wall: 0x4a4a4a, wallTop: 0x5c5c5c, grout: 0x171717,
  gold: 0xe8c25a, hp: 0xe03a3a, energy: 0xd85a4a,
  accent: 0xe03a3a, accentHover: 0xff5a5a, onAccent: 0x1a0808,
  text: 0xeeeeee, dim: 0x9a9a9a, textBody: 0xdadada, textMuted: 0xb0b0b0, textDim: 0x7a7a7a,
  panel: 0x181818, panelAlt: 0x222222, slotEmpty: 0x1c1c1c, slotFilled: 0x2e2e2e, slotSelected: 0x5c2828,
  border: 0x4a4a4a, borderLit: 0x6a6a6a, borderDim: 0x333333,
  armor: 0x6a3030, armorDark: 0x4a2020, portal: 0xe03a3a, portalBright: 0xff7a7a, dust: 0x4a4a4a,
  fog: 0x0e0e16, glow: 0xd8d8e8, enemyGlow: 0xc88a8a,
};

export const PALETTES = { ember, moss, ash } as const;

// 当前主题：改这一行即可全局换色（ember / moss / ash）
export const ACTIVE_PALETTE: Palette = ember;

// number → '#rrggbb'，供 Phaser Text 使用
export const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
