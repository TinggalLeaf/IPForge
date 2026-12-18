import { Fragment, useEffect, useRef, type CSSProperties } from 'react';
import { categoryOf } from '../data/categories';
import { LAYER_BY_ID } from '../data/layers';
import { PACKET_BY_ID } from '../data/packets';
import type { FieldDef, LengthSource, PacketDef } from '../data/types';
import { getLayout, isFolded } from '../three/layout';
import type { Unit } from '../view';

interface DetailPanelProps {
  packet: PacketDef;
  /** 悬停字段优先于选中字段 */
  activeField: number | null;
  selectedField: number | null;
  unit: Unit;
  onSelectField: (index: number | null) => void;
  onHoverField: (index: number | null) => void;
  onSelectPacket: (id: string) => void;
}

const SOURCE_TEXT: Record<LengthSource, string> = {
  table: '字段表',
  diagram: '格式图标注',
  standard: '按协议惯例填写（PDF 未标注）',
  unknown: 'PDF 未标注长度',
};

function shortLength(field: FieldDef, unit: Unit): string {
  if (field.lengthSource === 'unknown') return '?';
  if (field.variable) return 'VAR';
  if (unit === 'byte' && field.bits % 8 === 0) return `${field.bits / 8} BYTE`;
  return `${field.bits} BIT`;
}

function lengthText(field: FieldDef, unit: Unit): string {
  if (field.lengthSource === 'unknown') return field.unknown ? 'PDF 未标注（图中按行宽推算）' : 'PDF 未标注';
  if (field.variable) return field.value ? `变长（${field.value}）` : '变长';
  const bytes = field.bits / 8;
  if (!Number.isInteger(bytes)) return `${field.bits} 比特`;
  return unit === 'byte' ? `${bytes} 字节（${field.bits} 比特）` : `${field.bits} 比特（${bytes} 字节）`;
}

function FieldCard({ packet, index, unit }: { packet: PacketDef; index: number; unit: Unit }) {
  const field = packet.fields[index];
  const layout = getLayout(packet);
  const info = layout.fields[index];
  const segments = layout.byField[index];
  const first = layout.segments[segments[0]];
  const position = [
    `第 ${first.row + 1} 行`,
    `BIT ${first.x}`,
    segments.length > 1 ? `跨 ${segments.length} 段` : null,
    info.exact ? `偏移 ${info.offset} 比特` : null,
    info.exact && field.bits % 8 === 0 ? `BYTE ${info.offset / 8}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="panel-wrap panel-wrap--card">
      <section className="panel" aria-live="polite">
        <div className="panel__body">
          <p className="eyebrow">字段 FIELD {String(index + 1).padStart(2, '0')}</p>
          <h2 className="card-title">{field.name}</h2>
          {field.cn && <p className="card-sub">{field.cn}</p>}
          <dl className="kv">
            <div className="kv__row">
              <dt>长度 LENGTH</dt>
              <dd>
                {lengthText(field, unit)}
                {isFolded(field) ? ' · 图中折叠为一行' : ''}
              </dd>
            </div>
            <div className="kv__row">
              <dt>位置 POSITION</dt>
              <dd>{position}</dd>
            </div>
            {field.value && (
              <div className="kv__row">
                <dt>典型值 VALUE</dt>
                <dd className="kv__value">{field.value}</dd>
              </div>
            )}
            {field.lengthSource && field.lengthSource !== 'table' && (
              <div className="kv__row">
                <dt>长度来源</dt>
                <dd>{SOURCE_TEXT[field.lengthSource]}</dd>
              </div>
            )}
            {field.group === 'PHY' && (
              <div className="kv__row">
                <dt>分组 GROUP</dt>
                <dd>物理层字段</dd>
              </div>
            )}
          </dl>
          {field.desc ? (
            <p className="desc">{field.desc}</p>
          ) : (
            <p className="desc desc--empty">PDF 未提供该字段的说明。</p>
          )}
        </div>
      </section>
    </div>
  );
}

function PacketCard({ packet }: { packet: PacketDef }) {
  const layer = LAYER_BY_ID[packet.layer];
  const category = categoryOf(packet);
  const layout = getLayout(packet);
  const bytes = layout.fixedBits / 8;
  return (
    <div className="panel-wrap panel-wrap--card">
      <section className="panel">
        <div className="panel__body">
          <p className="eyebrow" style={{ color: layer.color }}>
            {layer.name} {layer.en} · {category.name}
            {packet.auto ? ' · 自动提取' : ''}
          </p>
          <h2 className="card-title">{packet.name}</h2>
          <p className="card-sub">{packet.cn}</p>
          <dl className="kv">
            <div className="kv__row">
              <dt>出处 SOURCE</dt>
              <dd>
                PDF §{packet.section} · P{packet.page}
              </dd>
            </div>
            <div className="kv__row">
              <dt>规模 SIZE</dt>
              <dd>
                {packet.fields.length} 字段 · {layout.rows} 行
                {bytes > 0 ? ` · 固定部分 ${bytes} 字节` : ''}
              </dd>
            </div>
          </dl>
          <p className="desc">{packet.summary}</p>
        </div>
      </section>
    </div>
  );
}

export function DetailPanel({
  packet,
  activeField,
  selectedField,
  unit,
  onSelectField,
  onHoverField,
  onSelectPacket,
}: DetailPanelProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // 换了字段就回到卡片开头，否则会停在上一个字段说明的滚动位置
  useEffect(() => {
    cardRef.current?.scrollTo({ top: 0 });
  }, [activeField, packet.id]);

  // 在视图里选中字段后，列表跟着滚到那一行
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!list || !row) return;
    const box = list.getBoundingClientRect();
    const rect = row.getBoundingClientRect();
    const margin = 2;
    if (rect.top < box.top + margin) list.scrollTop -= box.top + margin - rect.top;
    else if (rect.bottom > box.bottom - margin) list.scrollTop += rect.bottom - box.bottom + margin;
  }, [selectedField, packet.id]);

  return (
    <aside className="panel-wrap panel-wrap--detail" aria-label="报文与字段详情">
      <div className="panel panel--detail">
        <div className="panel__body panel__body--detail" data-arrow-scope>
          <div className="detail-region detail-region--card" ref={cardRef}>
            {activeField !== null ? (
              <FieldCard packet={packet} index={activeField} unit={unit} />
            ) : (
              <PacketCard packet={packet} />
            )}
          </div>

          <div className="detail-region detail-region--fields">
            <h3 className="section-title">
              <span>字段 FIELDS</span>
              <span>{packet.fields.length}</span>
            </h3>
            {/* 悬停只在整个列表上清除：指针滑过行间缝隙时卡片不会闪回报文概览 */}
            <ul className="field-list" ref={listRef} onPointerLeave={() => onHoverField(null)}>
            {packet.fields.map((field, index) => (
              <li key={index}>
                <button
                  type="button"
                  className="field-row"
                  aria-pressed={selectedField === index}
                  onClick={() => onSelectField(selectedField === index ? null : index)}
                  onPointerEnter={() => onHoverField(index)}
                  onPointerMove={() => onHoverField(index)}
                  onFocus={() => onHoverField(index)}
                  onBlur={() => onHoverField(null)}
                >
                  <span className="field-row__index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="field-row__name">{field.name}</span>
                  <span className="field-row__len">{shortLength(field, unit)}</span>
                </button>
              </li>
              ))}
            </ul>
          </div>

          <div className="detail-region detail-region--stack">
            <h3 className="section-title">
              <span>典型封装 STACK</span>
              <span>外 → 内</span>
            </h3>
            <ol className="stack" aria-label="典型封装，由外到内">
            {packet.stack.map((id, index) => {
              const item = PACKET_BY_ID[id];
              return (
                <Fragment key={index}>
                  {index > 0 && (
                    <li className="stack__arrow" aria-hidden="true">
                      ▸
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      className="stack__item"
                      style={{ '--layer': LAYER_BY_ID[item.layer].color } as CSSProperties}
                      aria-current={index === packet.stack.indexOf(packet.id)}
                      disabled={item.pseudo}
                      onClick={() => onSelectPacket(id)}
                    >
                      {item.name}
                    </button>
                  </li>
                </Fragment>
              );
            })}
            </ol>
          </div>
        </div>
      </div>
    </aside>
  );
}
