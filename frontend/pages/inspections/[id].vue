<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/inspections?new=1" : `/inspections?open=${encodeURIComponent(id)}`, { replace: true })
</script>
