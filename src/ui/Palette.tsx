import { useMemo, useState } from 'react';
import { CATEGORIES, PALETTE, PARTS } from '../data/catalog';
import type { PartKind } from '../engine/types';
import { useApp } from '../state/store';

export function Palette() {
  const addPart = useApp((s) => s.addPart);
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATEGORIES.map((category) => ({
      category,
      parts: PALETTE.filter((kind) => {
        const spec = PARTS[kind];
        if (spec.category !== category) return false;
        if (!q) return true;
        return `${spec.name} ${spec.short} ${spec.partNumber} ${spec.manufacturer}`.toLowerCase().includes(q);
      }),
    })).filter((g) => g.parts.length);
  }, [query]);

  const add = (kind: PartKind) => addPart(kind);

  return (
    <aside className="palette">
      <div className="palette-head">
        <div>
          <h2>Parts bin</h2>
          <p>Every part is a real datasheet model.</p>
        </div>
      </div>
      <input
        className="palette-search"
        placeholder="Search parts…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="palette-scroll">
        {groups.map((group) => (
          <section className="palette-group" key={group.category}>
            <h3>{group.category}</h3>
            {group.parts.map((kind) => {
              const spec = PARTS[kind];
              return (
                <button
                  key={kind}
                  className="part-card"
                  onClick={() => add(kind)}
                  title={`${spec.description}\n\n${spec.manufacturer} ${spec.partNumber}`}
                >
                  <span className="part-swatch" style={{ background: spec.bodyColor, color: spec.accentColor }} />
                  <span className="part-card-text">
                    <strong>{spec.short}</strong>
                    <em>{spec.name}</em>
                  </span>
                  <span className="part-add">+</span>
                </button>
              );
            })}
          </section>
        ))}
        {!groups.length ? <div className="empty-note">No parts match “{query}”.</div> : null}
      </div>
      <div className="palette-foot">
        <strong>Build it by hand</strong>
        <p>
          Drag parts onto the breadboard. Click two holes with the Wire tool to connect them. Turn the supply
          dial and watch the current dots move.
        </p>
      </div>
    </aside>
  );
}
