<template>
	<Start v-if="activePage === 'start'" @started="activePage = 'simulate'" />
	<Simulate v-else @restart="restart" />
</template>

<script setup lang="ts">
	import Start from './components/start/Start.vue'
	import Simulate from './components/sim/Simulate.vue'
	import { ref } from 'vue'
	import { resetSim } from './components/sim/store'

	const activePage = ref('start');

	function restart(): void {
		resetSim()
		activePage.value = 'start'
	}
</script>

