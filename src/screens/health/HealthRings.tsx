import type { IconName } from '../../ui/icons'
import { Ring } from '../../ui/Ring'

export type HealthTab = 'energy' | 'workouts' | 'hobbies' | 'measurements'
export type HealthRing = { id: HealthTab; label: string; icon: IconName; share: number; /** "1 of 2"; … until known */ sub: string }

/** 26.12: the sections of Health as progress circles, like the ones on Today. */
export function HealthRings({ rings, current, onChange }: { rings: HealthRing[]; current: HealthTab; onChange: (id: HealthTab) => void }) {
  return (
    <div role="tablist" aria-label="Health sections" class="health__rings">
      {rings.map((r) => (
        <button key={r.id} type="button" role="tab" id={`tab-${r.id}`} class="health__ring" aria-selected={r.id === current ? 'true' : 'false'}
          aria-controls={`panel-${r.id}`} aria-label={`${r.label}, ${r.sub}`} onClick={() => onChange(r.id)}>
          <Ring share={r.share} size={64} icon={r.icon} iconColor={r.id === current ? '#0B0C0C' : undefined} label={r.label} sub={r.sub} />
        </button>
      ))}
    </div>
  )
}
