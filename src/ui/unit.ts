export const unit = (n: number, s: string, m = s + 's') => n + ' ' + (n === 1 ? s : m)
