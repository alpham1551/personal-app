import { vi } from 'vitest'

/**
 * A fake Supabase query builder: every method records its call and returns the same builder;
 * awaiting it resolves to `result` (or rejects with `reject`). One builder per from() call.
 */
export type Call = { table: string; ops: [string, unknown[]][] }

export function fakeSupabase() {
  const calls: Call[] = []
  const queue: { result?: unknown; reject?: unknown }[] = []
  const next = () => queue.shift() ?? { result: { data: null, error: null } }
  const from = vi.fn((table: string) => {
    const call: Call = { table, ops: [] }
    calls.push(call)
    let outcome: { result?: unknown; reject?: unknown } | null = null
    const take = () => (outcome ??= next())
    const b: any = new Proxy({}, {
      get(_t, prop: string) {
        if (prop === 'then') {
          return (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => {
            const o = take()
            return ('reject' in o ? Promise.reject(o.reject) : Promise.resolve(o.result)).then(ok, bad)
          }
        }
        return (...args: unknown[]) => { call.ops.push([prop, args]); return b }
      },
    })
    return b
  })
  return {
    supabase: { from, auth: { onAuthStateChange: vi.fn() } },
    calls,
    /** Queue the outcome of the next from() call. */
    answer(result: unknown) { queue.push({ result }) },
    fail(reject: unknown) { queue.push({ reject }) },
    reset() { calls.length = 0; queue.length = 0; from.mockClear() },
    op(call: Call, name: string) { return call.ops.find(([n]) => n === name)?.[1] },
  }
}
