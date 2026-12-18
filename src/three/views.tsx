import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';
import { LAYER_BY_ID } from '../data/layers';
import { CATALOG, PACKET_BY_ID } from '../data/packets';
import type { LayerId, PacketDef } from '../data/types';
import type { BlockStyle, Unit } from '../view';
import { createLabelTexture, createRulerTexture, RULER_DEPTH } from './labels';
import { ROW_D, SLAB_W, getLayout } from './layout';
import { PacketSlab, StreamSlab } from './PacketSlab';
import { NameTag } from './Slab';
import { STREAM_LANE_W, streamLayout } from './stream';

const NO_RAYCAST = () => null;

export interface Bounds {
  center: [number, number, number];
  size: [number, number, number];
}

export interface ViewProps {
  packet: PacketDef;
  unit: Unit;
  style: BlockStyle;
  fontsReady: boolean;
  reducedMotion: boolean;
  hoverField: number | null;
  selectedField: number | null;
  onHoverField: (index: number | null) => void;
  onSelectField: (index: number) => void;
  onSelectPacket: (id: string) => void;
  /** 指针进入或离开任意报文块 */
  onHoverChange: (hovering: boolean) => void;
}

/** 比特标尺与每行起始偏移 */
function Ruler({ rows, unit }: { rows: number; unit: Unit }) {
  const ruler = useMemo(() => createRulerTexture(), []);
  useEffect(() => () => ruler.dispose(), [ruler]);

  const offsets = useMemo(() => {
    const list: { texture: THREE.CanvasTexture; z: number }[] = [];
    const header = createLabelTexture({
      text: unit === 'bit' ? 'BIT' : 'BYTE',
      w: 0.9,
      d: 0.4,
      color: '#00ffff',
      alpha: 0.85,
    });
    if (header) list.push({ texture: header.texture, z: -RULER_DEPTH / 2 - 0.14 });
    for (let row = 0; row < rows; row += 1) {
      const texture = createLabelTexture({
        text: String(unit === 'bit' ? row * 32 : row * 4),
        w: 0.9,
        d: 0.4,
        color: '#00ffff',
        alpha: 0.72,
      });
      if (texture) list.push({ texture: texture.texture, z: row * ROW_D + ROW_D / 2 });
    }
    return list;
  }, [rows, unit]);

  useEffect(
    () => () => {
      for (const offset of offsets) offset.texture.dispose();
    },
    [offsets],
  );

  const x = -SLAB_W / 2 - 0.62;
  return (
    <>
      <mesh
        position={[0, 0.004, -RULER_DEPTH / 2 - 0.14]}
        rotation-x={-Math.PI / 2}
        raycast={NO_RAYCAST}
        renderOrder={1}
      >
        <planeGeometry args={[SLAB_W, RULER_DEPTH]} />
        <meshBasicMaterial map={ruler} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {offsets.map((offset, i) => (
        <mesh
          key={i}
          position={[x, 0.004, offset.z]}
          rotation-x={-Math.PI / 2}
          raycast={NO_RAYCAST}
          renderOrder={1}
        >
          <planeGeometry args={[0.9, 0.4]} />
          <meshBasicMaterial
            map={offset.texture}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </>
  );
}

interface FieldSlabProps {
  props: ViewProps;
  row?: number;
  position?: [number, number, number];
}

/** 焦点报文：带字段标签，可悬停和点选字段 */
function FieldSlab({ props, row, position }: FieldSlabProps) {
  return (
    <PacketSlab
      packet={props.packet}
      row={row}
      position={position}
      showLabels
      style={props.style}
      unit={props.unit}
      fontsReady={props.fontsReady}
      reducedMotion={props.reducedMotion}
      hoverField={props.hoverField}
      selectedField={props.selectedField}
      onHoverField={props.onHoverField}
      onSelectField={props.onSelectField}
      onHoverChange={props.onHoverChange}
    />
  );
}

/** 结构视图：单个报文的字段排布 */
export function StructureView(props: ViewProps) {
  const { packet } = props;
  const layout = getLayout(packet);
  const depth = layout.rows * ROW_D;
  return (
    <group position={[0, 0, -depth / 2]}>
      <Ruler rows={layout.rows} unit={props.unit} />
      <FieldSlab props={props} />
    </group>
  );
}

export function structureBounds(packet: PacketDef): Bounds {
  const depth = getLayout(packet).rows * ROW_D;
  return { center: [0, 0.3, 0], size: [SLAB_W + 2.4, 1.2, depth + 1.9] };
}

// ───────────────────────────── 阶梯视图 ─────────────────────────────

/** 每行（32 比特）抬高一级 */
const STAIR_STEP = 1.15;

/** 阶梯视图：把每一行拆成一层台阶，字段之间的上下关系更清楚 */
export function StairsView(props: ViewProps) {
  const rows = getLayout(props.packet).rows;
  const top = (rows - 1) * STAIR_STEP;
  return (
    <group position={[0, -top / 2, 0]}>
      {Array.from({ length: rows }, (_, row) => (
        <FieldSlab key={row} props={props} row={row} position={[0, top - row * STAIR_STEP, 0]} />
      ))}
    </group>
  );
}

export function stairsBounds(packet: PacketDef): Bounds {
  const rows = getLayout(packet).rows;
  return { center: [0, 0.4, 0], size: [SLAB_W + 2.4, rows * STAIR_STEP + 1.2, ROW_D + 1.8] };
}

// ───────────────────────────── 比特流视图 ─────────────────────────────

/** 比特流视图：按线序把字段首尾相接排成一条长带 */
export function StreamView(props: ViewProps) {
  const { packet } = props;
  const { depth } = useMemo(() => streamLayout(packet), [packet]);
  return (
    <group position={[0, 0, -depth / 2]}>
      <StreamSlab
        packet={packet}
        showLabels
        style={props.style}
        unit={props.unit}
        fontsReady={props.fontsReady}
        reducedMotion={props.reducedMotion}
        hoverField={props.hoverField}
        selectedField={props.selectedField}
        onHoverField={props.onHoverField}
        onSelectField={props.onSelectField}
        onHoverChange={props.onHoverChange}
      />
    </group>
  );
}

export function streamBounds(packet: PacketDef): Bounds {
  const { depth } = streamLayout(packet);
  return { center: [0, 0.4, 0], size: [STREAM_LANE_W + 2.4, 1.4, depth + 1.6] };
}

// ───────────────────────────── 封装视图 ─────────────────────────────

/** 相邻两层之间的间隙 */
const GAP_Z = 0.8;
const STACK_TAG_W = 4.4;

interface StackItem {
  packet: PacketDef;
  z: number;
  rows: number;
  active: boolean;
}

/** 纯函数：封装栈中各层的位置，EncapView 与 encapBounds 共用 */
function buildStack(packet: PacketDef) {
  let z = 0;
  let found = false;
  const items: StackItem[] = packet.stack.map((id) => {
    const item = { packet: PACKET_BY_ID[id], z, rows: getLayout(PACKET_BY_ID[id]).rows, active: false };
    if (!found && item.packet.id === packet.id) {
      item.active = true;
      found = true;
    }
    z += item.rows * ROW_D + GAP_Z;
    return item;
  });
  return { items, depth: z - GAP_Z };
}

function useStack(packet: PacketDef) {
  return useMemo(() => buildStack(packet), [packet]);
}

/** 封装视图：由外到内把各层首尾相接排成阶梯，当前报文高亮 */
export function EncapView(props: ViewProps) {
  const { packet } = props;
  const { items, depth } = useStack(packet);
  const top = (items.length - 1) * STAIR_STEP;
  return (
    <group position={[0, top, -depth / 2]}>
      {items.map((item, i) => (
        <group key={i} position={[0, -i * STAIR_STEP, item.z]}>
          <NameTag
            text={item.packet.name}
            sub={item.packet.cn}
            color={LAYER_BY_ID[item.packet.layer].color}
            position={[-SLAB_W / 2 - 0.35 - STACK_TAG_W / 2, 0.45, ROW_D / 2]}
            w={STACK_TAG_W}
            active={item.active}
          />
          {item.active ? (
            <FieldSlab props={props} />
          ) : (
            <PacketSlab
              packet={item.packet}
              dimmed
              hoverAll
              style={props.style}
              unit={props.unit}
              fontsReady={props.fontsReady}
              reducedMotion={props.reducedMotion}
              onSelectPacket={() => props.onSelectPacket(item.packet.id)}
              onHoverChange={props.onHoverChange}
            />
          )}
        </group>
      ))}
    </group>
  );
}

export function encapBounds(packet: PacketDef): Bounds {
  const { items, depth } = buildStack(packet);
  const top = (items.length - 1) * STAIR_STEP;
  return {
    center: [-(STACK_TAG_W + 0.35) / 2, top / 2 + 0.4, 0],
    size: [SLAB_W + STACK_TAG_W + 0.9, top + 1.8, depth + 1.6],
  };
}

// ───────────────────────────── 大全视图 ─────────────────────────────

const INDEX_SCALE = 0.5;
const INDEX_COLS = 6;
const INDEX_ROWS = 4;
const INDEX_COL_W = SLAB_W * INDEX_SCALE + 1.8;
/** 最深的报文（NTP，15 行）决定了每个格子的深度 */
const INDEX_MAX_ROWS = 15;
const INDEX_CELL_D = INDEX_MAX_ROWS * ROW_D * INDEX_SCALE + 1.4;
const INDEX_TAG_W = 6.2;
const INDEX_TAG_D = 2;

/** 每页最多 24 个报文 */
export const INDEX_PAGE_SIZE = INDEX_COLS * INDEX_ROWS;

export function packetsOfLayer(layer: LayerId): PacketDef[] {
  return CATALOG.filter((packet) => packet.layer === layer);
}

export function indexPageCount(layer: LayerId): number {
  return Math.max(1, Math.ceil(packetsOfLayer(layer).length / INDEX_PAGE_SIZE));
}

export interface IndexViewProps extends ViewProps {
  layer: LayerId;
  page: number;
}

/** 大全视图：按层分页排布报文，点击进入结构视图 */
export function IndexView(props: IndexViewProps) {
  const { layer, page } = props;
  const meta = LAYER_BY_ID[layer];
  const all = packetsOfLayer(layer);
  const items = all.slice(page * INDEX_PAGE_SIZE, (page + 1) * INDEX_PAGE_SIZE);
  const slabW = SLAB_W * INDEX_SCALE;
  const totalD = INDEX_ROWS * INDEX_CELL_D;
  return (
    <group>
      <NameTag
        text={meta.en}
        sub={`${meta.name} · ${all.length} PACKETS`}
        color={meta.color}
        position={[-(INDEX_COLS * INDEX_COL_W) / 2 + INDEX_TAG_W / 2, 0.6, -totalD / 2 - 1.4]}
        w={INDEX_TAG_W}
        d={2.2}
      />
      {items.map((packet, i) => {
        const col = i % INDEX_COLS;
        const row = Math.floor(i / INDEX_COLS);
        const x = (col - (INDEX_COLS - 1) / 2) * INDEX_COL_W;
        const z = (row - (INDEX_ROWS - 1) / 2) * INDEX_CELL_D;
        const depth = getLayout(packet).rows * ROW_D * INDEX_SCALE;
        return (
          <group key={packet.id} position={[x, 0, z - depth / 2]}>
            <NameTag
              text={packet.name}
              color={LAYER_BY_ID[packet.layer].color}
              position={[-slabW / 2 + INDEX_TAG_W / 2 - 0.15, 1.15, 0.4]}
              w={INDEX_TAG_W}
              d={INDEX_TAG_D}
              active={packet.id === props.packet.id}
            />
            <PacketSlab
              packet={packet}
              scale={INDEX_SCALE}
              dimmed={packet.id !== props.packet.id}
              hoverAll
              style={props.style}
              unit={props.unit}
              fontsReady={props.fontsReady}
              reducedMotion={props.reducedMotion}
              onSelectPacket={() => props.onSelectPacket(packet.id)}
              onHoverChange={props.onHoverChange}
            />
          </group>
        );
      })}
    </group>
  );
}

export function indexBounds(): Bounds {
  return {
    center: [0, 0.4, 0],
    size: [INDEX_COLS * INDEX_COL_W, 2.6, INDEX_ROWS * INDEX_CELL_D + 3.4],
  };
}
