import type { CSSProperties, ReactNode } from 'react';
import { LAYER_BY_ID } from '../data/layers';
import { PACKET_BY_ID } from '../data/packets';
import type { PacketDef } from '../data/types';
import { getLayout } from '../three/layout';

interface StripViewProps {
  packet: PacketDef;
  onSelectPacket: (id: string) => void;
}

/** 二维封装图：外层报文包着内层报文，一层套一层，最内层是负载 */
export function StripView({ packet, onSelectPacket }: StripViewProps) {
  const items = packet.stack.map((id) => PACKET_BY_ID[id]);
  const currentIndex = packet.stack.indexOf(packet.id);

  const render = (index: number): ReactNode => {
    if (index >= items.length) return null;
    const item = items[index];
    const layer = LAYER_BY_ID[item.layer];
    const bytes = getLayout(item).fixedBits / 8;
    return (
      <div className="nest" style={{ '--layer': layer.color } as CSSProperties}>
        <button
          type="button"
          className="nest__head"
          aria-current={index === currentIndex}
          disabled={item.pseudo}
          onClick={() => onSelectPacket(item.id)}
        >
          <span className="nest__name">{item.name}</span>
          <span className="nest__meta">
            {layer.name} · {bytes > 0 ? `固定 ${bytes} 字节` : '变长'}
          </span>
        </button>
        {render(index + 1)}
      </div>
    );
  };

  return (
    <div className="strip">
      <p className="strip__title">由外到内：外层报文包着内层报文，点击某一层可以切换到它的结构</p>
      {render(0)}
    </div>
  );
}
