import Phaser from 'phaser';
import { MenuScene } from './scenes/MenuScene';
import { HelpScene } from './scenes/HelpScene';
import { GameScene } from './scenes/GameScene';
import { OverlayUI } from './scenes/OverlayUI';
import { PauseScene } from './scenes/PauseScene';
import { RelicRewardScene } from './scenes/RelicRewardScene';
import { CFG } from './config';
import { initAutoSave } from './save';

const preventBrowserDefault = (e: Event) => e.preventDefault();
document.addEventListener('contextmenu', preventBrowserDefault);
document.addEventListener('dragstart', preventBrowserDefault);
document.addEventListener('selectstart', preventBrowserDefault);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'app',
  width: CFG.view.w,
  height: CFG.view.h,
  pixelArt: true,
  roundPixels: true,
  backgroundColor: '#0d0d16',
  physics: {
    default: 'arcade',
    arcade: { debug: false },
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: CFG.view.w,
    height: CFG.view.h,
  },
  scene: [MenuScene, HelpScene, GameScene, OverlayUI, PauseScene, RelicRewardScene],
});

initAutoSave();
