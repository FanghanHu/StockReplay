<template>
    <div class="trade-col">
        <div class="account">
            <div class="account-row">
                <span>Cash</span>
                <b>{{ money(cash) }}</b>
            </div>
            <div class="account-row">
                <span>Invested</span>
                <b>{{ money(invested) }}</b>
            </div>
        </div>
        <div class="trade-panel">
            <div class="buttons">
            <button type="button" class="buy" @click="openModal('buy')">Buy</button>
            <button type="button" class="sell" @click="openModal('sell')">Sell</button>
            <button type="button" @click="openModal('limit-buy')">Limited Buy</button>
            <button type="button" @click="openModal('limit-sell')">Limited Sell</button>
            <button type="button" @click="openModal('stop-loss')">Stop Loss</button>
        </div>

        <div class="orders">
            <div class="orders-header">Pending orders</div>
            <div class="orders-body">
                <div v-for="order in orders" :key="order.id" class="order">
                    <span class="order-kind" :class="order.kind">{{ orderLabel(order.kind) }}</span>
                    <span>{{ order.ticker }} × {{ order.shares }}</span>
                    <span class="order-price">{{ order.kind === 'stop-loss' ? 'stop' : 'limit' }} ${{ order.triggerPrice.toFixed(2) }}</span>
                    <button type="button" class="cancel" title="Cancel order" @click="cancel(order.id)">✕</button>
                </div>
                <p v-if="orders.length === 0" class="empty">No pending orders.</p>
            </div>
        </div>

        <div v-if="modal" class="modal-backdrop" @click.self="closeModal">
            <div class="modal">
                <h3>{{ modalTitle }}</h3>
                <p class="modal-stock">{{ sim.selectedTicker }} @ {{ currentPriceLabel() }}</p>

                <label v-if="needsPrice">
                    {{ modal === 'stop-loss' ? 'Stop price' : 'Limit price' }}
                    <input type="number" step="0.01" min="0.01" v-model.number="form.price" />
                </label>
                <label>
                    Shares
                    <span class="shares-row">
                        <input type="number" step="1" min="1" v-model.number="form.shares" />
                        <button type="button" class="max-btn" :disabled="maxShares <= 0" @click="form.shares = maxShares">
                            Max
                        </button>
                    </span>
                </label>
                <label>
                    Note (optional)
                    <input type="text" v-model="form.note" maxlength="200" placeholder="Why this trade?" />
                </label>
                <p v-if="modalError" class="error">{{ modalError }}</p>

                <div class="modal-actions">
                    <button type="button" @click="closeModal">Cancel</button>
                    <button type="button" class="confirm" @click="confirm">Confirm</button>
                </div>
            </div>
        </div>
        </div>
    </div>
</template>

<script setup lang="ts">
    import { computed, reactive, ref, watch } from 'vue'
    import { sim } from './store'
    import { formatMoney as money } from '../../lib/format'

    type ModalKind = 'buy' | 'sell' | 'limit-buy' | 'limit-sell' | 'stop-loss'

    const cash = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.cash : 0
    })

    const invested = computed(() => {
        void sim.version
        const engine = sim.engine
        if (!engine) return 0
        let value = 0
        for (const [ticker, pos] of engine.positions) {
            const price = engine.currentPrices.get(ticker) ?? pos.avgCost
            value += pos.shares * price
        }
        return value
    })

    const modal = ref<ModalKind | null>(null)
    const modalError = ref<string | null>(null)
    const form = reactive({ price: 0, shares: 1, note: '' })

    const wasRunning = ref(false)

    const orders = computed(() => {
        void sim.version
        return sim.engine ? sim.engine.pendingOrders : []
    })

    const modalTitle = computed(() => {
        switch (modal.value) {
            case 'buy': return 'Market Buy'
            case 'sell': return 'Market Sell'
            case 'limit-buy': return 'Limit Buy'
            case 'limit-sell': return 'Limit Sell'
            case 'stop-loss': return 'Stop Loss'
            default: return ''
        }
    })

    const needsPrice = computed(() => modal.value === 'limit-buy' || modal.value === 'limit-sell' || modal.value === 'stop-loss')

    /**
     * The most shares the player could trade right now: for buys, what the
     * cash affords at the entered price; for sells, what they hold. Limit
     * orders use the limit price since that is what will execute at.
     */
    const maxShares = computed(() => {
        void sim.version
        const engine = sim.engine
        if (!engine || !modal.value) return 0
        const kind = modal.value
        if (kind === 'sell' || kind === 'limit-sell' || kind === 'stop-loss') {
            return engine.positions.get(sim.selectedTicker)?.shares ?? 0
        }
        const price = kind === 'buy' ? currentPrice.value : form.price
        if (!(price > 0)) return 0
        return Math.floor(engine.cash / price)
    })

    const currentPrice = computed(() => {
        void sim.version
        const engine = sim.engine
        if (!engine) return 0
        const idx = engine.timeline.stocks.get(sim.selectedTicker)?.indices[engine.tickIndex] ?? -1
        const stock = sim.stocks.find((s) => s.ticker === sim.selectedTicker)
        return stock && idx >= 0 ? stock.close[idx] : 0
    })

    function currentPriceLabel(): string {
        void sim.version
        return currentPrice.value > 0 ? `$${currentPrice.value.toFixed(2)}` : 'no bar'
    }

    function openModal(kind: ModalKind): void {
        if (!sim.engine || sim.finished) return
        modalError.value = null
        form.shares = 1
        form.note = ''
        const idx = sim.engine.timeline.stocks.get(sim.selectedTicker)?.indices[sim.engine.tickIndex] ?? -1
        const stock = sim.stocks.find((s) => s.ticker === sim.selectedTicker)
        const price = stock && idx >= 0 ? stock.close[idx] : 0
        form.price = Number(price.toFixed(2))
        modal.value = kind
        // The game pauses while the modal is open and resumes when it closes.
        if (sim.engine.status === 'running') {
            wasRunning.value = true
            sim.engine.pause()
        }
    }

    function closeModal(): void {
        modal.value = null
        if (wasRunning.value && sim.engine?.status === 'paused') {
            sim.engine.resume()
        }
        wasRunning.value = false
        sim.version++
    }

    function confirm(): void {
        const engine = sim.engine
        if (!engine || !modal.value) return
        const shares = form.shares
        if (!Number.isInteger(shares) || shares <= 0) {
            modalError.value = 'Shares must be a positive whole number.'
            return
        }
        let result: unknown = null
        switch (modal.value) {
            case 'buy':
                result = engine.marketBuy(sim.selectedTicker, shares, form.note || undefined)
                break
            case 'sell':
                result = engine.marketSell(sim.selectedTicker, shares, form.note || undefined)
                break
            case 'limit-buy':
                if (!(form.price > 0)) {
                    modalError.value = 'Enter a limit price.'
                    return
                }
                result = engine.placeLimitBuy(sim.selectedTicker, form.price, shares)
                break
            case 'limit-sell':
                if (!(form.price > 0)) {
                    modalError.value = 'Enter a limit price.'
                    return
                }
                result = engine.placeLimitSell(sim.selectedTicker, form.price, shares)
                break
            case 'stop-loss':
                if (!(form.price > 0)) {
                    modalError.value = 'Enter a stop price.'
                    return
                }
                result = engine.placeStopLoss(sim.selectedTicker, form.price, shares)
                break
        }
        if (result === null) {
            modalError.value = 'Order rejected: not enough cash or shares.'
            return
        }
        closeModal()
    }

    function cancel(id: number): void {
        sim.engine?.cancelOrder(id)
        sim.version++
    }

    function orderLabel(kind: string): string {
        return kind === 'limit-buy' ? 'LIMIT BUY' : kind === 'limit-sell' ? 'LIMIT SELL' : 'STOP LOSS'
    }

    // Close the modal if the simulation ends underneath it.
    watch(() => sim.finished, (finished) => {
        if (finished && modal.value) closeModal()
    })
</script>

<style scoped>
    .trade-panel {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        padding: 0.6rem;
        background: #10233c;
        color: #e0e6f0;
    }

    .trade-col {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
        min-height: 0;
    }

    .account {
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
        border: 1px solid #2c4a6e;
        border-radius: 6px;
        padding: 0.6rem;
        background: #10233c;
        color: #e0e6f0;
        font-size: 0.85rem;
        flex-shrink: 0;
    }

    .account-row {
        display: flex;
        justify-content: space-between;
        gap: 0.6rem;
    }

    .account-row b {
        font-size: 0.95rem;
    }

    .account .up {
        color: #7ce38b;
    }

    .account .down {
        color: #ff8a80;
    }

    .buttons {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 0.4rem;
    }

    .buttons button {
        padding: 0.45rem 0.3rem;
        border-radius: 4px;
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #e0e6f0;
        cursor: pointer;
        font-size: 0.85rem;
    }

    .buttons button:hover {
        border-color: #f0af44;
    }

    .buttons .buy {
        background: #2e7d32;
        border-color: #2e7d32;
        color: #eafff3;
        font-weight: 700;
    }

    .buttons .sell {
        background: #c62828;
        border-color: #c62828;
        color: #ffebee;
        font-weight: 700;
    }

    .orders {
        border-top: 1px solid #1d3a5c;
        padding-top: 0.4rem;
    }

    .orders-header {
        font-weight: 600;
        font-size: 0.9rem;
        margin-bottom: 0.3rem;
    }

    .orders-body {
        max-height: 180px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 0.3rem;
    }

    .order {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        font-size: 0.8rem;
        border: 1px solid #1d3a5c;
        border-radius: 4px;
        padding: 0.25rem 0.4rem;
        background: #0d1f35;
    }

    .order-kind {
        font-size: 0.65rem;
        font-weight: 700;
        padding: 0 0.3rem;
        border-radius: 6px;
        background: #1e3a5f;
        color: #90caf9;
    }

    .order-kind.stop-loss {
        background: #4a1f1f;
        color: #ef9a9a;
    }

    .order-price {
        margin-left: auto;
        color: #9fb3c8;
    }

    .cancel {
        border: none;
        background: none;
        color: #ff8a80;
        cursor: pointer;
        font-size: 0.9rem;
    }

    .empty {
        color: #7a8ca3;
        font-size: 0.85rem;
        text-align: center;
    }

    .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.6);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 100;
    }

    .modal {
        background: #16304f;
        border: 1px solid #2c4a6e;
        border-radius: 8px;
        padding: 1.2rem;
        width: 320px;
        display: flex;
        flex-direction: column;
        gap: 0.7rem;
        text-align: left;
        color: #e0e6f0;
    }

    .modal h3 {
        margin: 0;
    }

    .modal-stock {
        color: #9fb3c8;
        font-size: 0.9rem;
        margin: 0;
    }

    .modal label {
        display: flex;
        flex-direction: column;
        gap: 0.2rem;
        font-size: 0.9rem;
        font-weight: 600;
    }

    .shares-row {
        display: flex;
        gap: 0.4rem;
    }

    .shares-row input {
        flex: 1;
        min-width: 0;
    }

    .max-btn {
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #f0af44;
        border-radius: 4px;
        padding: 0 0.7rem;
        font-size: 0.8rem;
        font-weight: 700;
        cursor: pointer;
    }

    .max-btn:hover:not(:disabled) {
        border-color: #f0af44;
    }

    .max-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
    }

    .modal input {
        padding: 0.35rem 0.5rem;
        border-radius: 4px;
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #e0e6f0;
    }

    .error {
        color: #ff8a80;
        font-size: 0.85rem;
        margin: 0;
    }

    .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
    }

    .modal-actions button {
        padding: 0.4rem 1rem;
        border-radius: 4px;
        border: 1px solid #3d5a80;
        background: #1b263b;
        color: #e0e6f0;
        cursor: pointer;
    }

    .modal-actions .confirm {
        background: #1565c0;
        border-color: #1565c0;
        color: #e3f2fd;
    }
</style>