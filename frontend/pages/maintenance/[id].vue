<script setup lang="ts">
// Old full-page form: the PM schedule page now opens the schedule record itself.
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/maintenance?new=1" : `/maintenance?open=${id}`, { replace: true })
</script>
