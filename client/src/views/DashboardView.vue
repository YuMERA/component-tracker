<script setup>
// Pregled: brojevi, poslednje dodate, kritične zalihe, poslednje promene stanja
import { computed, ref, onMounted, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import Tag from 'primevue/tag';
import { api } from '../api.js';
import { store, openComponent, stockStatus, imageSrc } from '../store.js';

const { t, d, locale } = useI18n();
// brojevi po jeziku aplikacije (3.972 na srpskom, 3,972 na engleskom), a ne po jeziku pregledača
const num = v => v.toLocaleString(locale.value === 'sr' ? 'sr-Latn-RS' : 'en-US');
const movements = ref([]);

const loadMovements = async () => (movements.value = await api.movements(12));
onMounted(loadMovements);
// osveži aktivnost kad se nešto promeni u listi
watch(() => store.components, loadMovements, { deep: true });

const stats = computed(() => {
    const s = { unique: store.components.length, total: 0, low: 0, out: 0 };
    for (const c of store.components) {
        s.total += c.quantity;
        const k = stockStatus(c).key;
        if (k === 'low') s.low++;
        if (k === 'out') s.out++;
    }
    return s;
});

const cards = computed(() => [
    { key: 'unique', icon: 'pi pi-microchip', value: stats.value.unique, to: '/components' },
    { key: 'total', icon: 'pi pi-box', value: stats.value.total, to: '/components' },
    { key: 'categories', icon: 'pi pi-tags', value: store.categories.length, to: '/categories' },
    { key: 'locations', icon: 'pi pi-map-marker', value: store.locations.length, to: '/locations' },
    { key: 'low', icon: 'pi pi-exclamation-circle', value: stats.value.low, to: '/components?status=low', tone: stats.value.low ? 'warn' : '' },
    { key: 'out', icon: 'pi pi-ban', value: stats.value.out, to: '/components?status=out', tone: stats.value.out ? 'danger' : '' }
]);

const recent = computed(() => [...store.components].sort((a, b) => b.id - a.id).slice(0, 6));
const critical = computed(() => store.components
    .filter(c => stockStatus(c).key !== 'ok')
    .sort((a, b) => (a.quantity - a.min_stock) - (b.quantity - b.min_stock))
    .slice(0, 6));

const hideImage = e => (e.target.style.display = 'none');
const fmtDate = (s, f = 'short') => d(new Date(s.replace(' ', 'T') + 'Z'), f);
</script>

<template>
    <div class="page dash">
        <div class="page-head"><h1>{{ t('nav.dashboard') }}</h1></div>

        <div class="cards">
            <router-link v-for="c in cards" :key="c.key" :to="c.to" class="card stat" :class="c.tone">
                <i :class="c.icon" />
                <div>
                    <div class="value num">{{ num(c.value) }}</div>
                    <div class="muted label">{{ t(`dashboard.${c.key}`) }}</div>
                </div>
            </router-link>
        </div>

        <div class="grid">
            <section class="card card-pad">
                <h3>{{ t('dashboard.recent') }}</h3>
                <div v-for="c in recent" :key="c.id" class="item" @click="openComponent(c.id)">
                    <div class="thumb"><img v-if="imageSrc(c)" :src="imageSrc(c)" alt="" @error="hideImage" /><i v-else class="pi pi-microchip" /></div>
                    <div class="grow">
                        <div class="ellipsis"><strong>{{ c.name }}</strong></div>
                        <div class="muted small ellipsis">{{ c.category || '—' }} · {{ fmtDate(c.created_at, 'date') }}</div>
                    </div>
                    <span class="num">{{ c.quantity }}</span>
                </div>
                <p v-if="!recent.length" class="muted">{{ t('dashboard.empty') }}</p>
            </section>

            <section class="card card-pad">
                <h3>{{ t('dashboard.critical') }}</h3>
                <div v-for="c in critical" :key="c.id" class="item" @click="openComponent(c.id)">
                    <div class="thumb"><img v-if="imageSrc(c)" :src="imageSrc(c)" alt="" @error="hideImage" /><i v-else class="pi pi-microchip" /></div>
                    <div class="grow">
                        <div class="ellipsis"><strong>{{ c.name }}</strong></div>
                        <div class="muted small">{{ t('dashboard.min', { n: c.min_stock }) }}</div>
                    </div>
                    <Tag :value="String(c.quantity)" :severity="stockStatus(c).severity" />
                </div>
                <p v-if="!critical.length" class="muted"><i class="pi pi-check-circle" /> {{ t('dashboard.all_ok') }}</p>
            </section>

            <section class="card card-pad">
                <h3>{{ t('dashboard.activity') }}</h3>
                <div v-for="m in movements" :key="m.id" class="item" @click="openComponent(m.component_id)">
                    <Tag v-if="m.delta" :value="(m.delta > 0 ? '+' : '') + m.delta" :severity="m.delta > 0 ? 'success' : 'danger'" class="mono delta" />
                    <Tag v-else-if="m.kind === 'trashed' || m.kind === 'restored'" :icon="m.kind === 'restored' ? 'pi pi-replay' : 'pi pi-trash'" severity="secondary" class="delta" />
                    <Tag v-else value="0" severity="secondary" class="mono delta" />
                    <div class="grow">
                        <div class="ellipsis"><strong>{{ m.component_name }}</strong></div>
                        <div class="muted small ellipsis">{{ t(`movement.${m.kind}`) }}<template v-if="m.delta"> · {{ m.location || t('filters.no_location') }}</template></div>
                    </div>
                    <span class="muted small">{{ fmtDate(m.created_at) }}</span>
                </div>
                <p v-if="!movements.length" class="muted">{{ t('drawer.no_history') }}</p>
            </section>
        </div>
    </div>
</template>

<style scoped>
/* Kartice su široke koliko traži najduži natpis, i sve iste širine – ne razvlače se preko ekrana.
   12rem = najduži natpis „Ukupno komada” (7,3rem; engleski su kraći) + ikona 1,4 + razmak 0,9 + ivice 2.
   U rem je, pa prati veličinu slova. Ako se natpis produži, poveća se ovaj broj (ili --card-w ispod). */
.dash { container-type: inline-size; }
.cards { --card-w: 12rem; display: grid; grid-template-columns: repeat(2, var(--card-w)); gap: .75rem; }
/* lomi se ravnomerno: 6 u redu, inače 3 + 3, inače 2 + 2 + 2 (nikad 5 + 1)
   6 kartica = 6 × 12 + 5 × 0,75 = 75,75rem;  3 kartice = 3 × 12 + 2 × 0,75 = 37,5rem */
@container (min-width: 37.5rem) { .cards { grid-template-columns: repeat(3, var(--card-w)); } }
@container (min-width: 75.75rem) { .cards { grid-template-columns: repeat(6, var(--card-w)); } }
/* usko (telefon – dve kartice od 12rem ne staju: 2 × 12 + 0,75 = 24,75rem): ikona iznad broja, pa kartica treba samo natpis + ivice */
@container (max-width: 25rem) {
    .cards { --card-w: 9.5rem; gap: .5rem; }   /* natpis 7,3 + ivice 1,8 */
    .cards .stat { flex-direction: column; align-items: flex-start; gap: .35rem; padding: .75rem .9rem; }
}
.label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stat > div { min-width: 0; }
.stat { display: flex; align-items: center; gap: .9rem; padding: .9rem 1rem; text-decoration: none; color: inherit; }
.stat:hover { border-color: var(--p-primary-color); }
.stat i { font-size: 1.4rem; color: var(--p-primary-color); }
.stat.warn i { color: var(--p-orange-500); }
.stat.danger i { color: var(--p-red-500); }
.value { font-size: 1.5rem; font-weight: 700; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr)); gap: 1rem; }
.item { display: flex; align-items: center; gap: .7rem; padding: .45rem .3rem; border-radius: 6px; cursor: pointer; }
.item:hover { background: var(--p-content-hover-background); }
.small { font-size: .82rem; }
.delta { min-width: 3.2rem; justify-content: center; }
</style>
