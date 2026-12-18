import { useRef, type CSSProperties } from 'react';
import { LAYER_BY_ID } from '../data/layers';
import type { FieldDef, PacketDef } from '../data/types';
import { useElementSize } from '../hooks';
import { getLayout, type Segment } from '../three/layout';
import type { Unit } from '../view';

/** 每比特的宽度（SVG 单位） */
const U = 12;
const ROW_H = 46;
const LEFT = 44;
const TOP = 36;
const PAD = 10;
/** 字号（SVG 单位）与等宽字体对应的字宽 */
const NAME_SIZE = 8;
const SUB_SIZE = 6.2;
const NAME_CHAR = NAME_SIZE * 0.6;
const SUB_CHAR = SUB_SIZE * 0.6;
/** 低于这个比例文字看不清，改为在容器内滚动 */
const MIN_SCALE = 1.3;
const MAX_SCALE = 2.8;

interface FlatViewProps {
  packet: PacketDef;
  unit: Unit;
  hoverField: number | null;
  selectedField: number | null;
  onHoverField: (index: number | null) => void;
  onSelectField: (index: number) => void;
}

function subLabel(field: FieldDef, seg: Segment, unit: Unit): string {
  if (seg.unknown) return '?';
  if (seg.variable) return 'VARIABLE';
  const bytes = unit === 'byte' && field.bits % 8 === 0;
  const amount = bytes ? `${field.bits / 8} BYTE` : `${field.bits} BIT`;
  return seg.folded ? `${amount} ×${Math.round(field.bits / seg.w)}` : amount;
}

/**
 * 二维结构图：和 PDF 格式图一样的 32 比特行布局，画成 SVG。
 * 整张图按容器大小等比缩放，放不下时才滚动。
 * 悬停和点选与三维视图共用同一份状态。
 */
export function FlatView({
  packet,
  unit,
  hoverField,
  selectedField,
  onHoverField,
  onSelectField,
}: FlatViewProps) {
  const layout = getLayout(packet);
  const color = LAYER_BY_ID[packet.layer].color;
  const width = LEFT + 32 * U + PAD;
  const height = TOP + layout.rows * ROW_H + PAD;
  const hatchId = `flat-hatch-${packet.id.replace(/\W/g, '-')}`;
  const hostRef = useRef<HTMLDivElement>(null);
  const box = useElementSize(hostRef);
  const fit = box.width > 0 && box.height > 0 ? Math.min(box.width / width, box.height / height) : MIN_SCALE;
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, fit));

  return (
    <div className="flat-host" ref={hostRef}>
      <svg
        className="flat"
        width={width * scale}
        height={height * scale}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${packet.name} 的 32 比特行结构图`}
      >
        <defs>
          <pattern
            id={hatchId}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" stroke={color} strokeWidth="1.6" strokeOpacity="0.35" />
          </pattern>
        </defs>

        {Array.from({ length: 32 }, (_, bit) => (
          <text
            key={bit}
            x={LEFT + (bit + 0.5) * U}
            y={14}
            textAnchor="middle"
            className={bit % 8 === 0 ? 'flat__bit flat__bit--major' : 'flat__bit'}
          >
            {bit}
          </text>
        ))}
        <line x1={LEFT} y1={22} x2={LEFT + 32 * U} y2={22} className="flat__axis" />

        {Array.from({ length: layout.rows }, (_, row) => (
          <g key={row}>
            <text
              x={LEFT - 8}
              y={TOP + row * ROW_H + ROW_H / 2}
              textAnchor="end"
              dominantBaseline="central"
              className="flat__offset"
            >
              {unit === 'bit' ? row * 32 : row * 4}
            </text>
            <line
              x1={LEFT}
              y1={TOP + (row + 1) * ROW_H}
              x2={LEFT + 32 * U}
              y2={TOP + (row + 1) * ROW_H}
              className="flat__rowline"
            />
          </g>
        ))}

        {layout.segments.map((seg, index) => {
          const field = packet.fields[seg.field];
          const x = LEFT + seg.x * U;
          const y = TOP + seg.row * ROW_H;
          const w = seg.w * U;
          const inner = w - 4;
          const name = (field.short ?? field.name).toUpperCase();
          const horizontal = name.length * NAME_CHAR <= inner;
          const rotated = !horizontal && name.length * NAME_CHAR <= ROW_H - 8;
          const sub = subLabel(field, seg, unit);
          const showSub = !rotated && sub.length * SUB_CHAR <= inner;
          const state =
            seg.field === selectedField ? 'selected' : seg.field === hoverField ? 'hover' : 'idle';
          return (
            <g
              key={index}
              className={`flat__seg flat__seg--${state}`}
              style={{ '--layer': color } as CSSProperties}
              role="button"
              aria-label={`${field.name}，${sub}`}
              onPointerEnter={() => onHoverField(seg.field)}
              onPointerLeave={() => onHoverField(null)}
              onClick={() => onSelectField(seg.field)}
            >
              <title>
                {field.name} · {sub}
              </title>
              <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={ROW_H - 1} className="flat__box" />
              {(seg.variable || seg.folded || seg.unknown) && (
                <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={ROW_H - 1} fill={`url(#${hatchId})`} />
              )}
              {seg.label ? (
                <>
                  {horizontal && (
                    <text
                      x={x + w / 2}
                      y={y + ROW_H / 2 - (showSub ? 5 : 0)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="flat__name"
                    >
                      {name}
                    </text>
                  )}
                  {rotated && (
                    <text
                      transform={`translate(${x + w / 2} ${y + ROW_H / 2}) rotate(-90)`}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="flat__name"
                    >
                      {name}
                    </text>
                  )}
                  {showSub && (
                    <text
                      x={x + w / 2}
                      y={y + ROW_H / 2 + 8}
                      textAnchor="middle"
                      dominantBaseline="central"
                      className="flat__sub"
                    >
                      {sub}
                    </text>
                  )}
                </>
              ) : (
                inner >= 12 && (
                  <text
                    x={x + w / 2}
                    y={y + ROW_H / 2}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="flat__sub"
                  >
                    ...
                  </text>
                )
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
