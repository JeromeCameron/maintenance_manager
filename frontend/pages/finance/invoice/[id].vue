<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
await navigateTo(id === "new" ? "/finance?view=invoices&new=invoice" : `/finance?view=invoices&invoice=${encodeURIComponent(id)}`, { replace: true })
</script>
