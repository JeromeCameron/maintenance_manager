<script setup lang="ts">
const route = useRoute()
await navigateTo(`/work-orders?open=${route.params.id}`, { replace: true })
</script>
