import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DetailPanel } from './components/DetailPanel';
import { Header } from './components/Header';
import { countMatches, PacketList } from './components/PacketList';
import { StatusBar } from './components/StatusBar';
import { Viewport } from './components/Viewport';
import { DEFAULT_PACKET_ID, PACKET_BY_ID, PACKETS } from './data/packets';
import type { LayerId } from './data/types';
import { useFontsReady, useReducedMotion } from './hooks';
import { INDEX_PAGE_SIZE, indexPageCount, packetsOfLayer } from './three/views';
import { isViewMode, type BlockStyle, type Unit, type ViewMode } from './view';

/** 指针滑出字段后，悬停状态保留的毫秒数：跨过字段之间的缝隙时卡片不会闪回报文概览 */
const HOVER_LINGER = 140;

function readRoute(): { packetId: string; view: ViewMode } {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'index') return { packetId: DEFAULT_PACKET_ID, view: 'index' };
  // 地址栏既接受报文 id，也接受 PDF 章节号
  const packet = parts[0] ? (PACKET_BY_ID[parts[0]] ?? PACKETS.find((item) => item.section === parts[0])) : undefined;
  const packetId = packet && !packet.pseudo ? packet.id : DEFAULT_PACKET_ID;
  return { packetId, view: parts[1] && isViewMode(parts[1]) ? parts[1] : 'struct' };
}

export default function App() {
  const initial = useMemo(readRoute, []);
  const [packetId, setPacketId] = useState(initial.packetId);
  const [view, setView] = useState<ViewMode>(initial.view);
  const [unit, setUnit] = useState<Unit>('bit');
  const [query, setQuery] = useState('');
  const [hoverField, setHoverField] = useState<number | null>(null);
  const [selectedField, setSelectedField] = useState<number | null>(null);
  const [indexLayer, setIndexLayer] = useState<LayerId>('link');
  const [indexPage, setIndexPage] = useState(0);
  const [blockStyle, setBlockStyle] = useState<BlockStyle>('solid');

  const reducedMotion = useReducedMotion();
  const fontsReady = useFontsReady();
  const packet = PACKET_BY_ID[packetId];
  const resultCount = useMemo(() => countMatches(query), [query]);
  const indexPages = useMemo(() => indexPageCount(indexLayer), [indexLayer]);

  const hoverTimer = useRef<number | null>(null);
  const stopHoverTimer = useCallback(() => {
    if (hoverTimer.current === null) return;
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  }, []);
  const hoverFieldAt = useCallback(
    (index: number | null) => {
      stopHoverTimer();
      if (index !== null) {
        setHoverField(index);
        return;
      }
      hoverTimer.current = window.setTimeout(() => {
        hoverTimer.current = null;
        setHoverField(null);
      }, HOVER_LINGER);
    },
    [stopHoverTimer],
  );
  const clearHover = useCallback(() => {
    stopHoverTimer();
    setHoverField(null);
  }, [stopHoverTimer]);
  useEffect(() => stopHoverTimer, [stopHoverTimer]);

  // 进入大全视图时定位到当前报文所在的层和页
  const openIndex = useCallback(() => {
    const position = packetsOfLayer(packet.layer).findIndex((item) => item.id === packet.id);
    setIndexLayer(packet.layer);
    setIndexPage(Math.max(0, Math.floor(position / INDEX_PAGE_SIZE)));
    setView('index');
  }, [packet]);

  const changeIndexLayer = useCallback((layer: LayerId) => {
    setIndexLayer(layer);
    setIndexPage(0);
  }, []);

  const selectPacket = useCallback(
    (id: string, fieldIndex: number | null = null) => {
      const next = PACKET_BY_ID[id];
      if (!next || next.pseudo) return;
      setPacketId(id);
      setSelectedField(fieldIndex);
      clearHover();
      setView((current) => (current === 'index' ? 'struct' : current));
    },
    [clearHover],
  );

  // 地址栏记录当前报文与视图，便于直接分享
  useEffect(() => {
    const next =
      view === 'index' ? '#/index' : view === 'struct' ? `#/${packetId}` : `#/${packetId}/${view}`;
    if (window.location.hash !== next) window.history.replaceState(null, '', next);
  }, [packetId, view]);

  useEffect(() => {
    const onHashChange = () => {
      const route = readRoute();
      setPacketId(route.packetId);
      setView(route.view);
      setSelectedField(null);
      clearHover();
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [clearHover]);

  useEffect(() => {
    document.title = `${packet.name} // IP 报文格式大全 3D`;
  }, [packet]);

  return (
    <>
      <div className="scanlines" aria-hidden="true" />
      <div className="app">
        <Header
          view={view}
          onView={(next) => (next === 'index' ? openIndex() : setView(next))}
          query={query}
          onQuery={setQuery}
          resultCount={resultCount}
        />
        <main className="hud">
          <PacketList
            packetId={packetId}
            query={query}
            onSelect={(id, fieldIndex) => selectPacket(id, fieldIndex >= 0 ? fieldIndex : null)}
          />
          <Viewport
            view={view}
            packet={packet}
            unit={unit}
            onUnit={setUnit}
            fontsReady={fontsReady}
            reducedMotion={reducedMotion}
            hoverField={hoverField}
            selectedField={selectedField}
            onHoverField={hoverFieldAt}
            onClearHover={clearHover}
            onSelectField={setSelectedField}
            onSelectPacket={(id) => selectPacket(id)}
            indexLayer={indexLayer}
            indexPage={indexPage}
            indexPages={indexPages}
            onIndexLayer={changeIndexLayer}
            onIndexPage={setIndexPage}
            blockStyle={blockStyle}
            onBlockStyle={setBlockStyle}
          />
          <DetailPanel
            packet={packet}
            activeField={hoverField ?? selectedField}
            selectedField={selectedField}
            unit={unit}
            onSelectField={setSelectedField}
            onHoverField={hoverFieldAt}
            onSelectPacket={(id) => selectPacket(id)}
          />
        </main>
        <StatusBar
          packet={packet}
          hoverField={hoverField}
          selectedField={selectedField}
          view={view}
        />
      </div>
    </>
  );
}
