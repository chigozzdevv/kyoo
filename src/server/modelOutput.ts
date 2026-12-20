import { z } from 'zod'

const limit = 30000
const part = z.object({ type: z.literal('text'), text: z.string().max(limit) })
const choice = z.object({
  finish_reason: z.enum(['end_turn', 'stop', 'stop_sequence', 'complete', 'completed']),
  message: z.object({
    role: z.literal('assistant'),
    tool_calls: z.array(z.never()).max(0).optional(),
    content: z.union([z.string().max(limit), z.array(part).min(1).max(256)]),
  }),
})

// Forge can return several text blocks for one assistant message. Never extract a
// JSON substring from prose or silently drop a tool call, refusal or partial answer.
export function readModelObject(input: unknown): Record<string, unknown> | undefined {
  const parsed = choice.safeParse(input)
  if (!parsed.success) return
  const { content } = parsed.data.message
  let text = typeof content === 'string' ? content : ''
  if (Array.isArray(content)) {
    for (const block of content) {
      if (text.length + block.text.length > limit) return
      text += block.text
    }
  }
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]+?)\s*```$/i)
  try {
    const value = JSON.parse(fenced?.[1] ?? trimmed)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {
    return
  }
}
