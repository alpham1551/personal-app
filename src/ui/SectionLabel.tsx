export function SectionLabel({ text }: { text: string }) {
  return (
    <h2 class="section-label">
      <span aria-hidden="true" class="section-label__pixels"><span /><span /></span>
      {text}
    </h2>
  )
}
