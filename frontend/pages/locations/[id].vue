<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/locations?new=1" : `/locations?open=${encodeURIComponent(id)}`, { replace: true })
</script>
