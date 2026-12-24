import { Component, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { LAYERS, LAYER_BY_ID } from '../data/layers';
import { CATALOG } from '../data/packets';
import type { LayerId, PacketDef } from '../data/types';
import { useWebGLSupport } from '../hooks';
import { getLayout } from '../three/layout';
import { Scene } from '../three/Scene';
import {
  BLOCK_STYLES,
  is3DView,
  VIEW_LABEL,
  type BlockStyle,
  type SceneView,
  type Unit,
  type ViewMode,
} from '../view';
import { FlatView } from './FlatView';
import { StripView } from './StripView';

const UNITS: { id: Unit; label: string }[] = [
  { id: 'bit', label: 'BIT' },
  { id: 'byte', label: 'BYTE' },
];

/** 图例里用的层名，比侧边栏的层标题短 */
const LEGEND_NAME: Record<LayerId, string> = {
  link: '链路',
  mpls: 'MPLS',
  network: '网络',
  transport: '传输',
  app: '应用',
};

function ViewportError() {
  return (
    <div className="viewport__error" role="alert">
      <p className="viewport__error-title">ERROR // 3D 渲染不可用</p>
      <p>
        当前浏览器无法创建 WebGL2 上下文，三维视图无法显示。请启用硬件加速或换用支持 WebGL2
        的浏览器；二维视图和右侧字段列表仍可查看每个字段的含义。
      </p>
    </div>
  );
}

class CanvasBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <ViewportError /> : this.props.children;
  }
}

interface ViewportProps {
  view: ViewMode;
  packet: PacketDef;
  unit: Unit;
  onUnit: (unit: Unit) => void;
  fontsReady: boolean;
  reducedMotion: boolean;
  hoverField: number | null;
  selectedField: number | null;
  onHoverField: (index: number | null) => void;
  /** 立即清除悬停，不等 linger */
  onClearHover: () => void;
  onSelectField: (index: number | null) => void;
  onSelectPacket: (id: string) => void;
  indexLayer: LayerId;
  indexPage: number;
  indexPages: number;
  onIndexLayer: (layer: LayerId) => void;
  onIndexPage: (page: number) => void;
  blockStyle: BlockStyle;
  onBlockStyle: (style: BlockStyle) => void;
}

export function Viewport(props: ViewportProps) {
  const { view, packet, hoverField, selectedField, onSelectField, onSelectPacket, unit, onUnit } = props;
  const { onHoverField, onClearHover } = props;
  const {
    indexLayer,
    indexPage,
    indexPages,
    onIndexLayer,
    onIndexPage,
    blockStyle,
    onBlockStyle,
  } = props;
  const webgl = useWebGLSupport();
  const [resetNonce, setResetNonce] = useState(0);
  const [packetHover, setPacketHover] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const layout = getLayout(packet);
  const layer = LAYER_BY_ID[packet.layer];
  const threeD = is3DView(view);
  const hasFieldHover = view !== 'index' && view !== 'strip';
  const hovered = hasFieldHover && hoverField !== null ? packet.fields[hoverField] : null;
  const hoveredSegment =
    hasFieldHover && hoverField !== null ? layout.segments[layout.byField[hoverField][0]] : null;

  // 二维视图时画布只是停放，不卸载：反复切换不会重建 WebGL 上下文
  const [sceneView, setSceneView] = useState<SceneView>(is3DView(view) ? view : 'struct');
  if (is3DView(view) && view !== sceneView) setSceneView(view);

  const stepPacket = (step: number) => {
    const index = CATALOG.findIndex((item) => item.id === packet.id);
    onSelectPacket(CATALOG[(index + step + CATALOG.length) % CATALOG.length].id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const horizontal = event.key === 'ArrowRight' || event.key === 'ArrowLeft';
    const vertical = event.key === 'ArrowDown' || event.key === 'ArrowUp';
    if (event.key === 'Escape') {
      if (helpOpen) setHelpOpen(false);
      else if (hasFieldHover) onSelectField(null);
      return;
    }
    if (view === 'index') {
      if (horizontal) {
        const next = indexPage + (event.key === 'ArrowRight' ? 1 : -1);
        if (next >= 0 && next < indexPages) onIndexPage(next);
      } else if (vertical) {
        const index = LAYERS.findIndex((item) => item.id === indexLayer);
        const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + LAYERS.length) % LAYERS.length;
        onIndexLayer(LAYERS[next].id);
      }
      if (horizontal || vertical) event.preventDefault();
      return;
    }
    if (view === 'strip') {
      if (horizontal || vertical) {
        stepPacket(event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1);
        event.preventDefault();
      }
      return;
    }
    if (horizontal) {
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const count = packet.fields.length;
      const from = selectedField ?? (step > 0 ? -1 : count);
      onSelectField((from + step + count) % count);
      onClearHover();
      event.preventDefault();
    } else if (vertical) {
      stepPacket(event.key === 'ArrowDown' ? 1 : -1);
      event.preventDefault();
    }
  };

  const summary =
    view === 'index'
      ? `${CATALOG.length} PACKETS · ${LAYERS.length} LAYERS · 点击报文进入结构视图`
      : view === 'flat'
        ? `32 BIT / ROW · ${layout.rows} ROWS · ${packet.fields.length} FIELDS`
        : view === 'strip'
          ? `由外到内 · ${packet.stack.length} 层`
          : `${layout.rows} ROWS · ${packet.fields.length} FIELDS · ${layout.fixedBits} BIT FIXED`;

  const keyHint =
    view === 'index'
      ? '← → 翻页 · ↑ ↓ 切换层'
      : view === 'strip'
        ? '方向键 切换报文'
        : '← → 切换字段 · ↑ ↓ 切换报文 · ESC 取消选择';

  return (
    <section
      className="viewport"
      tabIndex={0}
      role="group"
      aria-label={`报文视图（${VIEW_LABEL[view]}）：${packet.name}，${packet.cn}。使用方向键切换字段或报文。`}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setResetNonce((value) => value + 1)}
    >
      {webgl && (
        <CanvasBoundary>
          <div className="viewport__canvas" data-parked={threeD ? undefined : ''} aria-hidden="true">
            <Scene
              view={sceneView}
              packet={packet}
              unit={unit}
              style={blockStyle}
              fontsReady={props.fontsReady}
              reducedMotion={props.reducedMotion}
              hoverField={threeD ? hoverField : null}
              selectedField={threeD ? selectedField : null}
              onHoverField={onHoverField}
              onSelectField={onSelectField}
              onSelectPacket={onSelectPacket}
              onHoverChange={setPacketHover}
              resetNonce={resetNonce}
              hovering={threeD && packetHover}
              indexLayer={indexLayer}
              indexPage={indexPage}
            />
          </div>
        </CanvasBoundary>
      )}
      {!webgl && threeD && <ViewportError />}
      {!threeD && (
        <div className="viewport__canvas viewport__canvas--2d">
          {view === 'flat' ? (
            <FlatView
              packet={packet}
              unit={unit}
              hoverField={hoverField}
              selectedField={selectedField}
              onHoverField={onHoverField}
              onSelectField={onSelectField}
            />
          ) : (
            <StripView packet={packet} onSelectPacket={onSelectPacket} />
          )}
        </div>
      )}

      {/* 顶部一行：左侧是视图信息，右侧是悬停读数或大全视图的层与翻页控件；放不下时右侧换到下一行 */}
      <div className="viewport__hud-row viewport__hud-row--top">
        <div className="viewport__hud viewport__hud--tl">
          <p className="viewport__view">VIEW // {VIEW_LABEL[view]}</p>
          {view !== 'index' && view !== 'strip' && (
            <p className="viewport__packet" style={{ color: layer.color }}>
              {packet.name} · {packet.cn}
            </p>
          )}
          <p>{summary}</p>
        </div>

        {view === 'index' && (
          <div className="viewport__controls">
            <div className="viewport__layers" role="group" aria-label="选择层">
              {LAYERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  style={{ '--layer': item.color } as CSSProperties}
                  aria-pressed={item.id === indexLayer}
                  onClick={() => onIndexLayer(item.id)}
                >
                  {item.en}
                </button>
              ))}
            </div>
            <div className="viewport__pager" role="group" aria-label="翻页">
              <button
                type="button"
                className="neon-btn neon-btn--sm"
                disabled={indexPage <= 0}
                onClick={() => onIndexPage(indexPage - 1)}
                aria-label="上一页"
              >
                ‹
              </button>
              <span className="viewport__page">
                {indexPage + 1} / {indexPages}
              </span>
              <button
                type="button"
                className="neon-btn neon-btn--sm"
                disabled={indexPage >= indexPages - 1}
                onClick={() => onIndexPage(indexPage + 1)}
                aria-label="下一页"
              >
                ›
              </button>
            </div>
          </div>
        )}

        {hovered && hoveredSegment && (
          <div className="viewport__hud viewport__hud--tr">
            <p className="viewport__view">HOVER // {hovered.name}</p>
            <p>
              {layout.fields[hoverField!].length} · ROW {hoveredSegment.row + 1} · BIT{' '}
              {hoveredSegment.x}
            </p>
          </div>
        )}
      </div>

      {/* 底部一行：左侧是层图例，右侧是显示设置 */}
      <div className="viewport__hud-row viewport__hud-row--bottom">
        <div className="viewport__hud viewport__hud--bl">
          <ul className="legend" aria-label="各层的颜色">
            {LAYERS.map((item) => (
              <li key={item.id} style={{ '--layer': item.color } as CSSProperties}>
                <span className="legend__chip" aria-hidden="true" />
                {LEGEND_NAME[item.id]}
              </li>
            ))}
          </ul>
        </div>

        <div className="viewport__hud viewport__hud--br">
          {helpOpen && (
            <div className="viewport__help" id="viewport-help">
              <p className="viewport__view">操作 CONTROLS</p>
              {threeD && (
                <>
                  <p className="viewport__hint-mouse">拖拽 旋转 · 滚轮 缩放 · 右键 平移 · 双击 复位</p>
                  <p className="viewport__hint-touch">横向拖动 旋转 · 纵向滑动 滚动页面 · 双指缩放</p>
                </>
              )}
              <p>聚焦后 {keyHint}</p>
              {threeD && (
                <>
                  <p className="viewport__view">读图 LEGEND</p>
                  <p>块高 ∝ 比特数 · 斜纹 = 变长 / 折叠字段 · 黄色刻度 = 字节边界</p>
                </>
              )}
            </div>
          )}
          <div className="viewport__tools">
            {hasFieldHover && (
              <div className="viewport__styles" role="group" aria-label="长度单位">
                {UNITS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="chip"
                    aria-pressed={unit === item.id}
                    onClick={() => onUnit(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {threeD && (
              <div className="viewport__styles" role="group" aria-label="块样式">
                {BLOCK_STYLES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="chip"
                    aria-pressed={blockStyle === item.id}
                    onClick={() => onBlockStyle(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="chip chip--help"
              aria-expanded={helpOpen}
              aria-controls="viewport-help"
              aria-label="操作与读图说明"
              onClick={() => setHelpOpen((value) => !value)}
            >
              ?
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
