export const name = 'dsh-orca-bridge'
export const inject = ['dsBotPlugins']

export async function apply(ctx, config = {}) {
  const mod = await import('./src/bridge.js')
  return mod.apply(ctx, config)
}
