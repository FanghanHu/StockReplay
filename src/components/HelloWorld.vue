<script setup lang="ts">
import { ref } from 'vue'
import { getStockData } from '../lib/cacheService'

const stockName = ref('')
const startDate = ref('')
const endDate = ref('')
const loading = ref(false)
const error = ref('')

async function fetchHistoricalData(): Promise<void> {
  if (!stockName.value || !startDate.value || !endDate.value) {
    error.value = 'Please fill in all fields.'
    return
  }

  loading.value = true
  error.value = ''

  const ticker = stockName.value.toUpperCase()

  try {
    const data = await getStockData(ticker, startDate.value, endDate.value)

    if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
      console.log(
        `${data.resultsCount} hourly bars for ${ticker} ` +
        `(${data.fromCache} from cache, ${data.fetched} fetched from API)`
      )
      console.table(data.results)
    }
  } catch (err) {
    error.value = `Fetch failed: ${(err as Error).message}`
    console.error(err)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main>
    <h1>Stock Historical Data</h1>
    <div class="form">
      <div class="field">
        <label for="stock-name">Stock Name</label>
        <input
          id="stock-name"
          v-model="stockName"
          type="text"
          placeholder="e.g. AAPL"
        />
      </div>
      <div class="field">
        <label for="start-date">Start Date</label>
        <input
          id="start-date"
          v-model="startDate"
          type="date"
        />
      </div>
      <div class="field">
        <label for="end-date">End Date</label>
        <input
          id="end-date"
          v-model="endDate"
          type="date"
        />
      </div>
      <button @click="fetchHistoricalData" :disabled="loading">
        {{ loading ? 'Fetching...' : 'Fetch' }}
      </button>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
  </main>
</template>

<style scoped>
main {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2rem;
}

h1 {
  margin-bottom: 1.5rem;
}

.form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: 400px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

label {
  font-weight: 500;
  font-size: 0.9rem;
}

input {
  padding: 0.5rem;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 1rem;
}

button {
  padding: 0.6rem 1.2rem;
  background-color: #4f46e5;
  color: white;
  border: none;
  border-radius: 4px;
  font-size: 1rem;
  cursor: pointer;
  margin-top: 0.5rem;
}

button:hover:not(:disabled) {
  background-color: #4338ca;
}

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.error {
  color: #dc2626;
  font-size: 0.9rem;
}
</style>
