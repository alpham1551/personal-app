export type TabItem = { id: string; label: string }

export function Tabs({ items, current, onChange }: { items: TabItem[]; current: string; onChange: (id: string) => void }) {
  return (
    <div role="tablist" class="tabs" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((t) => {
        const on = t.id === current
        return (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={on ? 'true' : 'false'}
            aria-controls={`panel-${t.id}`} class={on ? 'tabs__tab is-current' : 'tabs__tab'} onClick={() => onChange(t.id)}>
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
