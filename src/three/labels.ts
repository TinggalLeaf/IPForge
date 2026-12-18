import * as THREE from 'three';
import { BIT_W, SLAB_W } from './layout';

export const FONT_STACK =
  "'JetBrains Mono', ui-monospace, 'Courier New', monospace, 'Sarasa Term SC', 'Noto Sans CJK SC', 'Source Han Sans CN', 'PingFang SC', 'Microsoft YaHei'";

/** 贴图密度：每世界单位的像素数 */
const PX = 96;
/** JetBrains Mono 的字宽约为字号的 0.6 倍 */
const CHAR_W = 0.6;
/** 低于该字号时改为沿行方向旋转排布 */
const MIN_HORIZONTAL_PX = 13;
const MIN_ROTATED_PX = 10;
/** 旋转排布的标签平面至少这么宽（世界单位），字号可以做到字段块的两倍 */
const ROTATED_MIN_W = 0.5;

export interface LabelOptions {
  text: string;
  /** 第二行小字 */
  sub?: string;
  /** 平面尺寸（世界单位） */
  w: number;
  d: number;
  color: string;
  /** 文字颜色，默认与光晕同色 */
  fill?: string;
  /** 文字不透明度 */
  alpha?: number;
}

export interface LabelResult {
  texture: THREE.CanvasTexture;
  /** 标签平面的宽度（世界单位），旋转排布时比字段块宽 */
  w: number;
}

export interface TagOptions {
  text: string;
  sub?: string;
  w: number;
  d: number;
  color: string;
  /** 当前焦点报文：边框与文字更亮 */
  active?: boolean;
}

function finishTexture(canvas: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

function makeCanvas(w: number, d: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(8, Math.round(w * PX));
  canvas.height = Math.max(8, Math.round(d * PX));
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

/**
 * 在给定尺寸的平面上绘制字段标签。
 * 横向放不下、或旋转后明显更大时，改为沿 Z 方向旋转排布（1 比特标志位等窄字段）；
 * 仍然放不下则返回 null，由详情面板显示字段名。
 */
export function createLabelTexture(options: LabelOptions): LabelResult | null {
  const { text, sub, color } = options;
  const made = makeCanvas(options.w, options.d);
  if (!made) return null;
  const { canvas, ctx } = made;
  const H = canvas.height;
  const name = text.toUpperCase();

  const blockW = canvas.width;
  const blockPad = Math.min(8, blockW * 0.1);
  const horizontal = Math.min(H * 0.36, (blockW - blockPad * 2) / (name.length * CHAR_W));
  const rotatedW = Math.max(blockW, Math.round(ROTATED_MIN_W * PX));
  const rotatedSize = Math.min(rotatedW * 0.5, (H - 16) / (name.length * CHAR_W));

  let rotated = false;
  let W = blockW;
  let size = horizontal;
  if (horizontal < MIN_HORIZONTAL_PX || rotatedSize > horizontal * 1.25) {
    rotated = true;
    W = rotatedW;
    size = rotatedSize;
    if (size < MIN_ROTATED_PX) return null;
    canvas.width = W;
  }
  const pad = Math.min(8, W * 0.1);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = options.fill ?? color;
  ctx.shadowColor = color;
  ctx.shadowBlur = Math.min(14, size * 0.5);
  ctx.globalAlpha = options.alpha ?? 1;

  if (rotated) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.font = `700 ${size}px ${FONT_STACK}`;
    ctx.fillText(name, 0, 0, H - pad * 2);
    ctx.restore();
  } else {
    const subSize = size * 0.66;
    const subFits = sub !== undefined && sub.length * CHAR_W * subSize <= W - pad * 2;
    const twoLines = subFits && H >= size + subSize * 2.2;
    const cy = twoLines ? H / 2 - subSize * 0.66 : H / 2;
    ctx.font = `700 ${size}px ${FONT_STACK}`;
    ctx.fillText(name, W / 2, cy, W - pad * 2);
    if (twoLines && sub) {
      ctx.font = `400 ${subSize}px ${FONT_STACK}`;
      ctx.globalAlpha = (options.alpha ?? 1) * 0.72;
      ctx.shadowBlur = 0;
      ctx.fillText(sub.toUpperCase(), W / 2, cy + size * 0.6 + subSize * 0.62, W - pad * 2);
    }
  }

  return { texture: finishTexture(canvas, true), w: W / PX };
}

/** 报文名称牌：近黑底板加霓虹描边，始终朝向相机 */
export function createTagTexture(options: TagOptions): THREE.CanvasTexture | null {
  const made = makeCanvas(options.w, options.d);
  if (!made) return null;
  const { canvas, ctx } = made;
  const W = canvas.width;
  const H = canvas.height;
  const { color, active } = options;

  ctx.fillStyle = active ? 'rgba(0,255,255,0.14)' : 'rgba(10,10,15,0.9)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = color;
  ctx.globalAlpha = active ? 1 : 0.7;
  ctx.lineWidth = active ? 4 : 2;
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
  ctx.globalAlpha = 1;

  const name = options.text.toUpperCase();
  const pad = 16;
  const size = Math.min(H * (options.sub ? 0.4 : 0.56), (W - pad * 2) / (name.length * CHAR_W));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.shadowBlur = active ? 12 : 6;
  ctx.font = `700 ${size}px ${FONT_STACK}`;
  const cy = options.sub ? H * 0.36 : H / 2;
  ctx.fillText(name, pad, cy, W - pad * 2);
  if (options.sub) {
    const subSize = Math.min(size * 0.74, H * 0.3);
    ctx.font = `400 ${subSize}px ${FONT_STACK}`;
    ctx.globalAlpha = 0.85;
    ctx.shadowBlur = 0;
    ctx.fillText(options.sub, pad, H * 0.72, W - pad * 2);
  }

  return finishTexture(canvas, true);
}

/** 比特标尺：每比特一个刻度，字节边界（0/8/16/24）用黄色标出 */
export function createRulerTexture(): THREE.CanvasTexture {
  const made = makeCanvas(SLAB_W, RULER_DEPTH);
  const canvas = made?.canvas ?? document.createElement('canvas');
  const ctx = made?.ctx ?? null;
  if (ctx) {
    const W = canvas.width;
    const H = canvas.height;
    const cell = W / 32;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let bit = 0; bit <= 32; bit += 1) {
      const x = Math.round(bit * cell);
      const major = bit % 8 === 0;
      ctx.fillStyle = major ? 'rgba(255,255,0,0.9)' : 'rgba(0,255,255,0.45)';
      ctx.fillRect(x - (major ? 1 : 0.5), H - (major ? 16 : 8), major ? 2 : 1, major ? 16 : 8);
      if (bit < 32) {
        ctx.font = `${major ? 700 : 400} ${major ? 15 : 13}px ${FONT_STACK}`;
        ctx.fillStyle = major ? 'rgba(255,255,0,0.95)' : 'rgba(0,255,255,0.62)';
        ctx.fillText(String(bit), (bit + 0.5) * cell, 6);
      }
    }
  }
  return finishTexture(canvas, true);
}

/** 地面网格：1 单位一格，每 4 格加粗，中心向外径向淡出 */
export function createGridTexture(): THREE.CanvasTexture {
  const SIZE = 1024;
  const CELLS = 64;
  const cell = SIZE / CELLS;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    for (let i = 0; i <= CELLS; i += 1) {
      const major = i % 4 === 0;
      ctx.fillStyle = major ? 'rgba(0,255,255,0.26)' : 'rgba(0,255,255,0.11)';
      const p = Math.round(i * cell);
      ctx.fillRect(p, 0, major ? 2 : 1, SIZE);
      ctx.fillRect(0, p, SIZE, major ? 2 : 1);
    }
    const fade = ctx.createRadialGradient(SIZE / 2, SIZE / 2, SIZE * 0.08, SIZE / 2, SIZE / 2, SIZE / 2);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(0.6, 'rgba(0,0,0,0.55)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, SIZE, SIZE);
  }
  return finishTexture(canvas, true);
}

/** 变长与折叠字段顶面的斜纹 */
export function createHatchTexture(): THREE.CanvasTexture {
  const SIZE = 64;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgb(70,70,70)';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = 'rgb(255,255,255)';
    ctx.lineWidth = 7;
    for (let i = -SIZE; i <= SIZE * 2; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, SIZE);
      ctx.lineTo(i + SIZE, 0);
      ctx.stroke();
    }
  }
  const texture = finishTexture(canvas, false);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** 共享的斜纹贴图 */
let hatch: THREE.CanvasTexture | null = null;
export function getHatchTexture(): THREE.CanvasTexture {
  if (!hatch) hatch = createHatchTexture();
  return hatch;
}

/** 标尺平面的深度（世界单位） */
export const RULER_DEPTH = 0.62;
/** 每比特的 X 宽度，供标尺对齐使用 */
export const RULER_BIT_W = BIT_W;
