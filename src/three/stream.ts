import type { FieldDef, PacketDef } from '../data/types';
import { fieldHeight, isFolded, isUnknown } from './layout';

/** 比特流视图里字段块的宽度（X 方向） */
export const STREAM_LANE_W = 4.8;
const GAP = 0.08;

export interface StreamBox {
  field: number;
  variable: boolean;
  folded: boolean;
  unknown: boolean;
  cx: number;
  cy: number;
  cz: number;
  w: number;
  h: number;
  d: number;
}

/**
 * 字段在比特流里的显示长度（Z 方向）。
 * 按比特数压缩显示，否则几十字节的字段会把长带拉得过长。
 */
export function streamLength(field: FieldDef): number {
  if (field.variable) return 3;
  if (isFolded(field)) return 4.5;
  return Math.min(12, 0.6 + 0.16 * Math.pow(field.bits, 0.72));
}

/** 按线序把字段首尾相接排成一条长带 */
export function streamLayout(packet: PacketDef): { boxes: StreamBox[]; depth: number } {
  let z = 0;
  const boxes = packet.fields.map((field, index) => {
    const length = streamLength(field);
    const h = fieldHeight(field);
    const box: StreamBox = {
      field: index,
      variable: field.variable === true,
      folded: isFolded(field),
      unknown: isUnknown(field),
      cx: 0,
      cy: h / 2,
      cz: z + length / 2,
      w: STREAM_LANE_W,
      h,
      d: length - GAP,
    };
    z += length;
    return box;
  });
  return { boxes, depth: z };
}
