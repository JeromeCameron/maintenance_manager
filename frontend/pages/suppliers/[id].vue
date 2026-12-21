<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/suppliers?new=1" : `/suppliers?open=${encodeURIComponent(id)}`, { replace: true })
</script>
