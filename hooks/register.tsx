import type { Register } from 'claude-code'

// 「同じ外部サービスの失敗を2〜3回より多く再試行しない」という運用ルールを機械で担保する：同じ呼び出しが3回続けて失敗したら、
// 4回目以降は遮断する。本人が新しい指示を出すと数え直す。
const LIMIT = 3
const WATCHED = /^(Bash|WebFetch|WebSearch|mcp__.*)$/

export const register: Register = on => {
  const fails = new Map<string, number>()

  const keyOf = (e: Record<string, unknown>) => {
    const { tool_use_id: _a, agentId: _b, ...rest } = e
    return JSON.stringify(rest).slice(0, 400)
  }

  on('prompt.submit', ($, e, next) => {
    fails.clear()
    return next(e)
  })

  on('tool.call', { tool: WATCHED }, async ($, e, next) => {
    const key = keyOf(e as Record<string, unknown>)
    const count = fails.get(key) ?? 0

    if (count >= LIMIT) {
      return {
        deny:
          `${$.plugin.name}: 同一の呼び出しが ${count} 回続けて失敗した。これ以上は再試行しない。` +
          `原因が一時的か恒久的かを一度だけ診断し、結論を記録したうえで、待つか回避するかを本人へ確認すること。`,
      }
    }

    const ran = await next(e)

    if (ran.deny === undefined && ran.isError === true) {
      const now = count + 1
      fails.set(key, now)
      if (now >= LIMIT) {
        $.ui.toast(`同じ失敗が ${now} 回: 次の同一呼び出しは遮断します`)
      }
    } else if (ran.deny === undefined) {
      fails.delete(key)
    }

    return ran
  })
}
