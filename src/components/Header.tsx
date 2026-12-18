import { CATALOG } from '../data/packets';
import { VIEWS, type ViewMode } from '../view';

interface HeaderProps {
  view: ViewMode;
  onView: (view: ViewMode) => void;
  query: string;
  onQuery: (query: string) => void;
  resultCount: number;
}

export function Header({ view, onView, query, onQuery, resultCount }: HeaderProps) {
  return (
    <header className="hud-header">
      <div className="hud-header__title">
        <h1 className="title glitch" data-text="IP 报文格式大全">
          IP 报文格式大全
        </h1>
        <p className="subtitle">
          <span className="dot" aria-hidden="true" />
          华为《IP 报文格式大全》V17 · {CATALOG.length} 种报文
        </p>
      </div>
      <div className="hud-header__controls">
        {(['3d', '2d'] as const).map((kind) => (
          <div
            key={kind}
            className="seg"
            role="group"
            aria-label={kind === '3d' ? '三维视图' : '二维视图'}
          >
            <span className="seg__label" aria-hidden="true">
              {kind.toUpperCase()}
            </span>
            {VIEWS.filter((item) => item.kind === kind).map((item) => (
              <button
                key={item.id}
                type="button"
                className="neon-btn neon-btn--sm"
                aria-pressed={view === item.id}
                onClick={() => onView(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ))}
        <label className="term-input">
          <span className="sr-only">搜索报文、分类或字段</span>
          <input
            type="search"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={`搜索报文 / 分类 / 字段 · ${resultCount}/${CATALOG.length}`}
          />
        </label>
      </div>
    </header>
  );
}
