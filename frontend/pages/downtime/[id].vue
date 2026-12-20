<script setup lang="ts">
// Old full-page form: the downtime page now opens the stoppage record itself.
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/downtime?new=1" : `/downtime?open=${id}`, { replace: true })
</script>
