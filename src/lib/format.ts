export function formatMoney(value: number): string {
    const sign = value < 0 ? '-' : ''
    const abs = Math.abs(value)
    return `${sign}$${abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatCompactMoney(value: number): string {
    const abs = Math.abs(value)
    const sign = value < 0 ? '-' : ''
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`
    return `${sign}$${abs.toFixed(2)}`
}

export function formatPercent(value: number): string {
    const sign = value > 0 ? '+' : ''
    return `${sign}${value.toFixed(2)}%`
}

export function formatPrice(value: number): string {
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const DATE_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' })
const TIME_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hour12: false })

export function formatDateTime(ms: number): string {
    const d = new Date(ms)
    return `${DATE_FMT.format(d)} ${TIME_FMT.format(d)} UTC`
}

export function formatDate(ms: number): string {
    return DATE_FMT.format(new Date(ms))
}

/** yyyy-mm-dd for <input type="date"> values (UTC). */
export function toInputDate(ms: number): string {
    return new Date(ms).toISOString().slice(0, 10)
}