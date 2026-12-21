import { SectionLabel } from '../ui/SectionLabel'

export function Placeholder({ title }: { title: string }) {
  return (
    <main class="screen">
      <SectionLabel text={title} />
    </main>
  )
}
