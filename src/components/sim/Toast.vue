<template>
    <Transition name="toast">
        <div v-if="sim.toast" class="toast" :class="sim.toast.side" role="status">
            {{ sim.toast.message }}
            <button type="button" class="dismiss" title="Dismiss" @click="dismiss">✕</button>
        </div>
    </Transition>
</template>

<script setup lang="ts">
    import { onBeforeUnmount, watch } from 'vue'
    import { sim } from './store'

    const TOAST_MS = 5000
    let timer: number | null = null

    function dismiss(): void {
        if (timer !== null) {
            window.clearTimeout(timer)
            timer = null
        }
        sim.toast = null
    }

    // Each new toast (unique id) restarts the 5-second auto-dismiss timer.
    watch(
        () => sim.toast?.id,
        (id) => {
            if (timer !== null) {
                window.clearTimeout(timer)
                timer = null
            }
            if (id !== undefined) {
                timer = window.setTimeout(dismiss, TOAST_MS)
            }
        }
    )

    onBeforeUnmount(() => {
        if (timer !== null) window.clearTimeout(timer)
    })
</script>

<style scoped>
    .toast {
        position: fixed;
        bottom: 1.2rem;
        right: 1.2rem;
        z-index: 200;
        display: flex;
        align-items: center;
        gap: 0.6rem;
        max-width: 360px;
        padding: 0.6rem 0.9rem;
        border-radius: 6px;
        font-size: 0.9rem;
        font-weight: 600;
        color: #eafff3;
        background: #1b5e20;
        border: 1px solid #2e7d32;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
    }

    .toast.sell {
        color: #ffebee;
        background: #7f1d1d;
        border-color: #c62828;
    }

    .dismiss {
        border: none;
        background: none;
        color: inherit;
        opacity: 0.7;
        cursor: pointer;
        font-size: 0.8rem;
        padding: 0 0.1rem;
    }

    .dismiss:hover {
        opacity: 1;
    }

    .toast-enter-active,
    .toast-leave-active {
        transition: opacity 0.25s ease, transform 0.25s ease;
    }

    .toast-enter-from,
    .toast-leave-to {
        opacity: 0;
        transform: translateY(0.6rem);
    }
</style>