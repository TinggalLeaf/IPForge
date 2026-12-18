import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { categoryOf, type CategoryMeta } from '../data/categories';
import { LAYERS, type LayerMeta } from '../data/layers';
import { CATALOG, PACKET_BY_ID } from '../data/packets';
import type { FieldDef, LayerId, PacketDef } from '../data/types';
import { getLayout } from '../three/layout';

function hitField(field: FieldDef, query: string): boolean {
  return field.name.toLowerCase().includes(query) || field.cn.toLowerCase().includes(query);
}

/** 第一个名称命中查询的字段索引，没有则返回 -1 */
export function matchField(packet: PacketDef, query: string): number {
  const q = query.trim().toLowerCase();
  return q ? packet.fields.findIndex((field) => hitField(field, q)) : -1;
}

function hitPacket(packet: PacketDef, q: string): boolean {
  if (!q) return true;
  const category = categoryOf(packet);
  return (
    packet.name.toLowerCase().includes(q) ||
    packet.cn.toLowerCase().includes(q) ||
    packet.section.includes(q) ||
    category.name.toLowerCase().includes(q) ||
    category.en.toLowerCase().includes(q) ||
    matchField(packet, q) >= 0
  );
}

export function countMatches(query: string): number {
  const q = query.trim().toLowerCase();
  return q ? CATALOG.filter((packet) => hitPacket(packet, q)).length : CATALOG.length;
}

interface PacketEntry {
  packet: PacketDef;
  fieldIndex: number;
}

interface CategoryGroup {
  category: CategoryMeta;
  packets: PacketEntry[];
}

interface LayerGroup {
  layer: LayerMeta;
  categories: CategoryGroup[];
  count: number;
}

/** 侧边栏的分组数据：层 → 功能分类 → 报文 */
function buildGroups(q: string): LayerGroup[] {
  return LAYERS.map((layer) => {
    const categories: CategoryGroup[] = [];
    let count = 0;
    for (const packet of CATALOG) {
      if (packet.layer !== layer.id || !hitPacket(packet, q)) continue;
      const category = categoryOf(packet);
      const entry = categories.find((group) => group.category.id === category.id);
      const item = { packet, fieldIndex: matchField(packet, q) };
      if (entry) entry.packets.push(item);
      else categories.push({ category, packets: [item] });
      count += 1;
    }
    return { layer, categories, count };
  });
}

interface PacketListProps {
  packetId: string;
  query: string;
  onSelect: (id: string, fieldIndex: number) => void;
}

/** 侧边栏：先按层、再按功能分类分组；层可以折叠，搜索时只显示命中的报文 */
export function PacketList({ packetId, query, onSelect }: PacketListProps) {
  const q = query.trim().toLowerCase();
  const groups = useMemo(() => buildGroups(q), [q]);
  const total = useMemo(() => groups.reduce((sum, group) => sum + group.count, 0), [groups]);
  const current = PACKET_BY_ID[packetId];
  const [open, setOpen] = useState<Partial<Record<LayerId, boolean>>>(() => ({
    [current.layer]: true,
  }));
  const [scrollToken, setScrollToken] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lastLayer = useRef(current.layer);

  // 搜索时只显示命中的报文，所有层都展开
  const isOpen = (layer: LayerId) => q !== '' || open[layer] === true;

  // 选中了别的层的报文时展开那一层
  useEffect(() => {
    if (lastLayer.current === current.layer) return;
    lastLayer.current = current.layer;
    if (open[current.layer]) return;
    setOpen((prev) => ({ ...prev, [current.layer]: true }));
    // 展开后列表才出现这个报文，下一个效果再把它滚进视野
    setScrollToken((value) => value + 1);
  }, [current.layer, open]);

  // 切换报文后把它滚进视野；只在切换时发生，不打断用户自己的滚动
  useEffect(() => {
    const body = bodyRef.current;
    const item = body?.querySelector<HTMLElement>('.packet-item[aria-current="true"]');
    if (!body || !item) return;
    const head = body.querySelector<HTMLElement>('.layer-title')?.offsetHeight ?? 0;
    const box = body.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    const margin = 4;
    if (rect.top < box.top + head + margin) body.scrollTop -= box.top + head + margin - rect.top;
    else if (rect.bottom > box.bottom - margin) body.scrollTop += rect.bottom - box.bottom + margin;
  }, [packetId, scrollToken]);

  return (
    <nav className="panel-wrap panel-wrap--list" aria-label="报文列表">
      <div className="panel panel--list">
        <div className="panel__body" ref={bodyRef} data-arrow-scope>
          {total === 0 && (
            <p className="empty" role="status">
              NO MATCH // 无匹配报文
            </p>
          )}
          {groups.map(
            ({ layer, categories, count }) =>
              count > 0 && (
                <section key={layer.id} className="layer-group">
                  <h2 className="layer-heading">
                    {q ? (
                      <div className="layer-title" style={{ '--layer': layer.color } as CSSProperties}>
                        <span className="layer-title__name">
                          {layer.name} {layer.en}
                        </span>
                        <span className="layer-title__count">{count}</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="layer-title"
                        style={{ '--layer': layer.color } as CSSProperties}
                        aria-expanded={isOpen(layer.id)}
                        onClick={() =>
                          setOpen((prev) => ({ ...prev, [layer.id]: !isOpen(layer.id) }))
                        }
                      >
                        {/* 三角形由样式按展开状态画出，这里不放字符 */}
                        <span className="layer-title__caret" aria-hidden="true" />
                        <span className="layer-title__name">
                          {layer.name} {layer.en}
                        </span>
                        <span className="layer-title__count">{count}</span>
                      </button>
                    )}
                  </h2>
                  {isOpen(layer.id) &&
                    categories.map(({ category, packets }) => (
                      <div key={category.id}>
                        {categories.length > 1 && (
                          <h3 className="category-title">
                            <span>{category.name}</span>
                            <span>
                              {category.en} · {packets.length}
                            </span>
                          </h3>
                        )}
                        <ul className="packet-list">
                          {packets.map(({ packet, fieldIndex }) => {
                            const bytes = getLayout(packet).fixedBits / 8;
                            return (
                              <li key={packet.id}>
                                <button
                                  type="button"
                                  className="packet-item"
                                  style={{ '--layer': layer.color } as CSSProperties}
                                  aria-current={packet.id === packetId}
                                  onClick={() => onSelect(packet.id, fieldIndex)}
                                >
                                  <span className="packet-item__bar" aria-hidden="true" />
                                  <span className="packet-item__name">{packet.name}</span>
                                  <span className="packet-item__foot">
                                    <span
                                      className="packet-item__cn"
                                      title={`${packet.cn} · §${packet.section}`}
                                    >
                                      {packet.cn}
                                    </span>
                                    <span className="packet-item__meta">
                                      {bytes > 0 ? `${bytes}B` : 'VAR'}
                                    </span>
                                  </span>
                                  {fieldIndex >= 0 && (
                                    <span className="packet-item__hit">字段</span>
                                  )}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                </section>
              ),
          )}
        </div>
      </div>
    </nav>
  );
}
