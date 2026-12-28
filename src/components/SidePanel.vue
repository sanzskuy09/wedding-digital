<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({ title: { type: String, required: true }, locked: Boolean, keepOnEscape: Boolean })
const emit = defineEmits(['close'])
const dialog = ref(null), heading = ref(null)
onMounted(() => { dialog.value.showModal(); heading.value.focus() })
onBeforeUnmount(() => dialog.value?.close())
watch(() => props.title, async () => { await nextTick(); heading.value?.focus() })
function escape() { if (!props.locked && !props.keepOnEscape) emit('close') }
</script>
<template>
  <!-- Browser bisa menutup dialog sendiri pada Esc kedua, padahal kode akses hanya tampil sekali. -->
  <dialog ref="dialog" class="side-panel" aria-labelledby="side-panel-title" @keydown.esc.prevent="escape" @cancel.prevent @close="dialog?.showModal()">
    <header><h2 id="side-panel-title" ref="heading" tabindex="-1">{{ title }}</h2><button type="button" class="btn" :disabled="locked" @click="emit('close')">Tutup</button></header>
    <div class="side-panel-body"><slot/></div>
  </dialog>
</template>
