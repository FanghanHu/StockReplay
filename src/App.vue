<template>
	<Start v-if="activePage === 'start'" />
</template>

<script setup lang="ts">
	import Start from './components/Start.vue'
	import { ref } from 'vue'

	const activePage = ref('start');
</script>

