import { useMemo } from 'react';
import type { PacketDef } from '../data/types';
import { segmentBox } from './geometry';
import { getLayout } from './layout';
import { layerColor } from './palette';
import { Slab, type SlabBox, type SlabProps } from './Slab';
import { streamLayout } from './stream';

export type PacketSlabProps = Omit<SlabProps, 'boxes'> & {
  packet: PacketDef;
  /** 只渲染这一行（32 比特）的字段块，用于阶梯视图 */
  row?: number;
};

/** 按 32 比特一行的网格排布字段块；块高与比特数成正比，变长与折叠字段的顶面带斜纹 */
export function PacketSlab({ packet, row, ...rest }: PacketSlabProps) {
  const layout = getLayout(packet);
  const color = layerColor(packet.layer);

  const boxes = useMemo<SlabBox[]>(() => {
    const list: SlabBox[] = [];
    layout.segments.forEach((seg, index) => {
      if (row !== undefined && seg.row !== row) return;
      const field = packet.fields[seg.field];
      list.push({
        field: seg.field,
        label: seg.label,
        variable: seg.variable,
        folded: seg.folded,
        unknown: seg.unknown,
        factor: seg.folded ? Math.round(field.bits / seg.w) : undefined,
        ...segmentBox(packet, layout, index, color),
      });
    });
    return list;
  }, [packet, layout, color, row]);

  return <Slab packet={packet} boxes={boxes} {...rest} />;
}

/** 按线序把字段首尾相接排成一条长带 */
export function StreamSlab({ packet, ...rest }: Omit<PacketSlabProps, 'row'>) {
  const boxes = useMemo<SlabBox[]>(
    () => streamLayout(packet).boxes.map((box) => ({ ...box, label: true })),
    [packet],
  );
  return <Slab packet={packet} boxes={boxes} {...rest} />;
}
