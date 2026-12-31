const arkRoot = 'https://ark.cn-beijing.volces.com/api/'
export const planModels = ['doubao-seedream-5.5', 'doubao-seedream-5.0-pro', 'doubao-seedream-5.0-flash']

export function arkBase(value) {
  const base = value.trim().replace(/\/+$/, '')
  const root = base.replace(/(?:\/images\/generations)+$/, '')
  return root === arkRoot + 'plan/v3' || root === arkRoot + 'v3' ? root : base
}

export function isArkPlan(provider, base) {
  return provider === 'ark' && arkBase(base) === arkRoot + 'plan/v3'
}

export function planModel(id) {
  return planModels.find(name => name.replace('.', '-') === id.replace(/-\d{6}$/, '')) || id
}
