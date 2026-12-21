<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/users?new=1" : `/users?open=${encodeURIComponent(id)}`, { replace: true })
</script>
