<script setup>
import { Archive, MailCheck, Send } from 'lucide-vue-next'

defineProps({ summary: { type: Object, required: true } })
</script>
<template>
  <section class="attendance" aria-labelledby="attendance-title">
    <div class="attendance-main">
      <h2 id="attendance-title">Ringkasan kehadiran</h2>
      <p class="people"><strong>{{ summary.attendingPeople }}</strong> <span>orang<br/>akan hadir</span></p>
      <div class="answer-bar" aria-hidden="true"><i class="yes" :style="{ flexGrow: summary.attending }"/><i class="no" :style="{ flexGrow: summary.declined }"/><i class="none" :style="{ flexGrow: summary.unanswered }"/></div>
      <div class="answer-legend">
        <p class="yes"><strong>{{ summary.attending }}</strong> Hadir</p>
        <p class="no"><strong>{{ summary.declined }}</strong> Tidak hadir</p>
        <p class="none"><strong>{{ summary.unanswered }}</strong> Belum menjawab</p>
      </div>
    </div>
    <div class="counts">
      <p><MailCheck :size="20" aria-hidden="true"/><span>Undangan aktif</span><strong>{{ summary.active }}</strong></p>
      <p><Send :size="20" aria-hidden="true"/><span>Belum terkirim</span><strong>{{ summary.unsent }}</strong></p>
      <p><Archive :size="20" aria-hidden="true"/><span>Nonaktif</span><strong>{{ summary.inactive }}</strong></p>
    </div>
  </section>
</template>
