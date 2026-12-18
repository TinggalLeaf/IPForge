import type { FieldDef, PacketDef } from '../data/types';

/** 每行 32 比特，与 PDF 中的格式图一致 */
export const ROW_BITS = 32;
/** 每比特对应的 X 方向宽度 */
export const BIT_W = 0.3;
/** 每行对应的 Z 方向深度 */
export const ROW_D = 1.1;
/** 报文总宽度（32 比特） */
export const SLAB_W = ROW_BITS * BIT_W;
/** 相邻字段块之间的间隙 */
export const BOX_GAP = 0.04;
/** 超过该长度的固定字段折叠为一行显示 */
export const FOLD_THRESHOLD = 128;

export interface Segment {
  /** 字段索引 */
  field: number;
  row: number;
  /** 行内起始比特 */
  x: number;
  /** 宽度（比特） */
  w: number;
  variable: boolean;
  folded: boolean;
  /** PDF 未标注长度 */
  unknown: boolean;
  /** 是否承载该字段的主标签 */
  label: boolean;
}

export interface FieldInfo {
  /** 真实比特偏移，变长字段按 0 计 */
  offset: number;
  /** 偏移是否精确（之前没有变长或折叠字段） */
  exact: boolean;
  /** 长度文本 */
  length: string;
}

export interface PacketLayout {
  segments: Segment[];
  /** 每个字段对应的段索引 */
  byField: number[][];
  rows: number;
  /** 固定部分总比特数，不含物理层字段与变长字段 */
  fixedBits: number;
  fields: FieldInfo[];
}

export function isFolded(field: FieldDef): boolean {
  if (field.variable) return false;
  if (field.show !== undefined) return field.show < field.bits;
  return field.bits > FOLD_THRESHOLD;
}

/** PDF 未标注长度的字段：按所在行的行宽推算显示宽度，顶面同样画斜纹 */
export function isUnknown(field: FieldDef): boolean {
  return field.unknown === true;
}

export function formatLength(field: FieldDef): string {
  if (field.lengthSource === 'unknown') return 'PDF 未标注';
  if (field.variable) return field.value ?? '变长';
  const bytes = field.bits / 8;
  return Number.isInteger(bytes) ? `${field.bits} 比特（${bytes} 字节）` : `${field.bits} 比特`;
}

/**
 * 按线序把字段排进 32 比特一行的网格。
 * - 固定字段按真实长度排布，跨行时拆成多个段；
 * - 变长字段和折叠字段只占一个显示段；
 * - 变长字段未指定 show 时，占满当前行剩余部分（剩余不足 8 比特则另起一行）。
 */
export function layoutPacket(packet: PacketDef): PacketLayout {
  const segments: Segment[] = [];
  const byField: number[][] = packet.fields.map(() => []);
  const fields: FieldInfo[] = [];
  let cursor = 0;
  let exact = true;
  let fixedBits = 0;

  packet.fields.forEach((field, fi) => {
    const x0 = cursor % ROW_BITS;
    const remaining = ROW_BITS - x0;
    const variable = field.variable === true || field.bits <= 0;
    const folded = isFolded(field);

    fields.push({
      offset: cursor,
      exact: exact && !variable && !folded,
      length: formatLength(field),
    });

    if (variable || folded) {
      const width = field.show ?? (remaining >= 8 ? remaining : ROW_BITS);
      let start = cursor;
      if (width > remaining) start = cursor - x0 + ROW_BITS;
      byField[fi].push(segments.length);
      segments.push({
        field: fi,
        row: Math.floor(start / ROW_BITS),
        x: start % ROW_BITS,
        w: width,
        variable,
        folded,
        unknown: isUnknown(field),
        label: true,
      });
      cursor = start + width;
      exact = false;
      if (folded && field.group !== 'PHY') fixedBits += field.bits;
      return;
    }

    let left = field.bits;
    let pos = cursor;
    while (left > 0) {
      const x = pos % ROW_BITS;
      const take = Math.min(ROW_BITS - x, left);
      byField[fi].push(segments.length);
      segments.push({
        field: fi,
        row: Math.floor(pos / ROW_BITS),
        x,
        w: take,
        variable: false,
        folded: false,
        unknown: isUnknown(field),
        label: false,
      });
      pos += take;
      left -= take;
    }
    cursor = pos;
    if (field.group !== 'PHY') fixedBits += field.bits;
  });

  // 主标签放在最宽的段上
  for (const list of byField) {
    if (list.length === 0) continue;
    let best = list[0];
    for (const si of list) {
      if (segments[si].w > segments[best].w) best = si;
    }
    segments[best].label = true;
  }

  const rows = segments.reduce((max, seg) => Math.max(max, seg.row + 1), 0);
  return { segments, byField, rows, fixedBits, fields };
}

/** 字段块的高度：与比特数成正比，变长与折叠字段取固定高度 */
export function fieldHeight(field: FieldDef): number {
  if (field.variable || isUnknown(field)) return 0.56;
  if (isFolded(field)) return 0.78;
  return 0.28 + (0.5 * Math.min(field.bits, ROW_BITS)) / ROW_BITS;
}

const layoutCache = new Map<string, PacketLayout>();

export function getLayout(packet: PacketDef): PacketLayout {
  let layout = layoutCache.get(packet.id);
  if (!layout) {
    layout = layoutPacket(packet);
    layoutCache.set(packet.id, layout);
  }
  return layout;
}
