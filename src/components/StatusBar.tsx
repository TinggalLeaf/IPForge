import type { PacketDef } from '../data/types';
import { getLayout } from '../three/layout';
import type { ViewMode } from '../view';

interface StatusBarProps {
  packet: PacketDef;
  hoverField: number | null;
  selectedField: number | null;
  view: ViewMode;
}

export function StatusBar({ packet, hoverField, selectedField, view }: StatusBarProps) {
  const layout = getLayout(packet);
  const activeField = hoverField ?? selectedField;
  const field = activeField !== null ? packet.fields[activeField] : null;
  const segment = activeField !== null ? layout.segments[layout.byField[activeField][0]] : null;

  let hint = view === 'index' ? 'CLICK A PACKET TO INSPECT' : 'HOVER A FIELD TO INSPECT';
  if (field && segment) {
    const prefix = hoverField !== null ? 'HOVER' : 'SELECTED';
    hint = `${prefix} // ${field.name} · ${layout.fields[activeField!].length} · ROW ${segment.row + 1} · BIT ${segment.x}`;
  }

  return (
    <footer className="status-bar">
      <span>
        PACKET // {packet.name} · {packet.cn}
      </span>
      <span>
        {packet.fields.length} FIELDS · {layout.rows} ROWS · {layout.fixedBits} BIT FIXED
      </span>
      <span className="status-bar__hint" aria-live="polite">
        {hint}
      </span>
    </footer>
  );
}
