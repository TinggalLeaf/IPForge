# IP Forge · IP 报文格式大全 3D

将华为《IP 报文格式大全》（文档版本 17，2025-08-08）中的报文格式图与字段表，做成可交互的三维 / 二维可视化视图。逐字段查看每种报文的比特结构、长度、典型值与含义，并沿着封装栈查看各层协议之间的嵌套关系。

![tech](https://img.shields.io/badge/React-19-61dafb) ![tech](https://img.shields.io/badge/Three.js-0.187-000000) ![tech](https://img.shields.io/badge/TypeScript-7-3178c6) ![tech](https://img.shields.io/badge/Vite-8-646cff)

## 内容规模

- **187 种报文**，按 PDF 章节号排序
- **5 个协议层**：链路层（29）、MPLS 层（7）、网络层（61）、传输层（16）、应用层（74，另含 1 个负载占位）
- **14 个功能分类**：帧封装、链路管理、基础报文、隧道封装、安全、路由协议、高可用、组播、传输、时间同步、管理与接入、测量与监控、虚拟化、其他
- 每个字段都记录长度来源：字段表、格式图标注、按协议惯例填写或 PDF 未标注

## 功能特性

### 7 种视图

| 视图 | 类型 | 说明 |
| --- | --- | --- |
| 结构 `struct` | 3D | 按 PDF 格式图相同的 32 比特一行为单元排布字段块，带比特 / 字节标尺 |
| 阶梯 `stairs` | 3D | 每一行（32 比特）抬高一级，字段上下关系更清楚 |
| 比特流 `stream` | 3D | 按线序把字段首尾相接排成一条长带 |
| 封装 `encap` | 3D | 按典型封装栈由外到内逐层排列，当前报文高亮，可点击切换其他层 |
| 大全 `index` | 3D | 当前层所有报文以三维块平铺展示，每页 24 个，支持翻页与切换层 |
| 结构图 `flat` | 2D | 与 PDF 格式图一致的 SVG 32 比特行结构图，自动缩放 |
| 封装图 `strip` | 2D | 由外到内的嵌套封装图，点击任意一层切换到该报文 |

### 交互与体验

- 三维视图、二维视图、侧边栏字段列表与右侧详情面板共享悬停 / 选中状态
- 搜索报文名、中文名、章节号、功能分类或字段名，命中的字段会自动高亮
- 长度单位在 `BIT` / `BYTE` 之间切换
- 字段块支持实心 / 线框 / 玻璃三种样式
- 键盘操作：`←` / `→` 切换字段，`↑` / `↓` 切换报文，`ESC` 取消选择；大全视图下翻页与切换层，封装图下切换报文
- 鼠标拖拽旋转、滚轮缩放，双击画布复位视角
- 地址栏 Hash 记录当前报文与视图，可直接分享链接，例如 `#/ipv4`、`#/ipv4/encap`、`#/index`
- 遵循系统“减少动态效果”设置；WebGL2 不可用时给出提示，二维视图与字段列表仍可使用
- 赛博朋克霓虹 HUD 主题，等宽字体 `JetBrains Mono`

## 技术栈

- **React 19** + **TypeScript 7** + **Vite 8**
- **Three.js** / **@react-three/fiber** / **@react-three/postprocessing**（三维渲染与泛光后处理）
- **@fontsource/jetbrains-mono**（本地字体）
- **Python 3** + `pdftotext`（PDF 数据提取脚本）

## 快速开始

需要 Node.js 与 pnpm（项目锁定 `pnpm@12.29.0`）。

```bash
# 安装依赖
pnpm install

# 启动开发服务器
pnpm dev

# 类型检查
pnpm typecheck

# 生产构建（先类型检查再打包）
pnpm build

# 预览生产构建
pnpm preview
```

构建产物输出到 `dist/`，可部署到任意静态站点托管服务。

## 数据来源与提取流程

报文定义来自华为《IP 报文格式大全》V17（2025-08-08）。PDF 文件体积较大且未纳入版本库，如需重新提取，请将 `IP报文格式大全.pdf` 放在项目根目录。

```bash
# 需要系统安装 poppler（提供 pdftotext）
pnpm extract                 # 等同 python3 scripts/extract_pdf.py
python3 scripts/extract_pdf.py --report   # 同时打印每个小节的提取概况
```

数据分层如下：

1. **自动提取**：`scripts/extract_pdf.py` 解析 PDF 目录、格式图与字段表，生成 `src/data/packets.generated.ts`（155 种报文）。
2. **人工校订**：`src/data/packets.ts` 中的 `REVIEWED_PACKETS` 手写了 32 种常用报文（Ethernet II、VLAN、QinQ、PPP、PPPoE、HDLC、MPLS、ARP、IPv4、IPv6、TCP、UDP、BGP、VXLAN 等）以及 1 个负载占位；定义依据 PDF 原文，`section` / `page` 指向对应章节与页码。
3. **修订合并**：`scripts/overrides.json` 保存人工修订（已复核章节映射、词表、字段增删改与替换规则），重新运行提取脚本时会自动合并进生成结果。
4. **分类与展示**：`src/data/categories.ts` 将 PDF 章节映射到功能分类，`src/data/layers.ts` 定义协议层与配色，界面按章节号排序并合并手写与自动提取的报文。

字段长度的 `lengthSource` 取值：

- `table`：字段表写明的长度
- `diagram`：格式图标注的长度（如 “6 Bytes”、“4 bits”）
- `standard`：字段表和格式图都没写，按协议惯例填写
- `unknown`：PDF 中没有可机读的长度，按未标注处理（图中显示斜纹，宽度按行宽推算）

## 项目结构

```text
.
├── index.html                  # 页面入口与元信息
├── package.json
├── vite.config.ts
├── scripts/
│   ├── extract_pdf.py          # PDF 提取脚本，生成 packets.generated.ts
│   └── overrides.json          # 人工修订规则
└── src/
    ├── main.tsx                # 应用入口
    ├── App.tsx                 # 状态管理、Hash 路由、面板编排
    ├── view.ts                 # 视图枚举、单位与块样式定义
    ├── hooks.ts                # 减少动态、字体就绪、元素尺寸、WebGL2 检测
    ├── styles/theme.css        # 霓虹主题样式
    ├── data/
    │   ├── types.ts            # PacketDef / FieldDef 类型
    │   ├── layers.ts           # 协议层定义与配色
    │   ├── categories.ts       # 章节到功能分类的映射
    │   ├── packets.ts          # 手写报文与合并后的报文清单
    │   └── packets.generated.ts# 自动提取的报文（勿手改）
    ├── components/
    │   ├── Header.tsx          # 标题、视图切换、搜索
    │   ├── PacketList.tsx      # 侧边栏：层 → 分类 → 报文，支持搜索与折叠
    │   ├── Viewport.tsx        # 视口、键盘操作、HUD 控件与 2D 视图切换
    │   ├── DetailPanel.tsx     # 字段卡片、字段列表、典型封装栈
    │   ├── FlatView.tsx        # 2D SVG 结构图
    │   ├── StripView.tsx       # 2D 嵌套封装图
    │   └── StatusBar.tsx       # 底部状态栏
    └── three/
        ├── Scene.tsx           # 画布、相机自动取景与轨道控制、后处理
        ├── views.tsx           # 结构 / 阶梯 / 比特流 / 封装 / 大全视图
        ├── Slab.tsx            # 字段块与光晕边线
        ├── PacketSlab.tsx      # 整块报文渲染
        ├── layout.ts           # 32 比特行布局计算
        ├── stream.ts           # 比特流布局
        ├── geometry.ts         # 字段块几何体构建
        ├── labels.ts           # 文字、标尺、纹理生成
        └── palette.ts          # 各层颜色与发光增益
```

## 说明

- 三维视图依赖 WebGL2；不支持时仍可使用二维结构图、封装图与字段信息。
- 报文数据对应 PDF 文档版本 17（2025-08-08），更换文档版本后提取结果可能变化，请结合 `--report` 核对。
- PDF 原文版权归华为技术有限公司所有，本仓库仅包含由其整理出的结构化字段数据。
