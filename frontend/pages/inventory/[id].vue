<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/inventory?new=1" : `/inventory?open=${encodeURIComponent(id)}`, { replace: true })
</script>
