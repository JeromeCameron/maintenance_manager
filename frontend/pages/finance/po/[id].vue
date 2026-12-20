<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/finance?new=po" : `/finance?po=${encodeURIComponent(id)}`, { replace: true })
</script>
