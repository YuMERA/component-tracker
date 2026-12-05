<script setup>
// Filteri sa brojačima. v-model = { q, status, categories: [], locations: [] }
// Vrednosti su id-jevi, a 'none' znači "bez kategorije / bez lokacije".
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { store, stockStatus } from '../store.js';
import { useOpenSet } from '../openState.js';

const { t } = useI18n();
const filters = defineModel({ required: true });

const statusCounts = computed(() => {
    const s = { all: store.components.length, ok: 0, low: 0, out: 0 };
    for (const c of store.components) s[stockStatus(c).key]++;
    return s;
});

// Kategorije kao stablo: glavne su zatvorene, strelica otvara potkategorije.
// Broj glavne uključuje i potkategorije; klik na naziv filtrira (glavna = sa svim potkategorijama).
const catOpen = useOpenSet('filters.categoriesOpen');
// izabrana potkategorija → njena glavna se otvori, da se vidi šta je uključeno
watch(() => filters.value.categories.slice(), ids => {
    for (const id of ids) catOpen.add(store.categories.find(c => c.id === id)?.parent_id);
}, { immediate: true });

const categoryItems = computed(() => {
    const counts = new Map();
    for (const c of store.components) counts.set(c.category_id ?? 'none', (counts.get(c.category_id ?? 'none') || 0) + 1);
    const children = id => store.categories.filter(x => x.parent_id === id && counts.get(x.id));
    const items = [];
    for (const cat of store.categories.filter(c => !c.parent_id)) {
        const kids = children(cat.id);
        const count = (counts.get(cat.id) || 0) + kids.reduce((s, x) => s + counts.get(x.id), 0);
        if (!count) continue;
        const open = catOpen.isOpen(cat.id);
        items.push({ id: cat.id, name: cat.name, depth: 0, count, branch: kids.length > 0, open });
        if (open) for (const k of kids) items.push({ id: k.id, name: k.name, depth: 1, count: counts.get(k.id) });
    }
    if (counts.get('none')) items.push({ id: 'none', name: t('filters.no_category'), count: counts.get('none'), muted: true });
    return items;
});

// Lokacije kao stablo (Ormar › Fioka › Kutija): zatvorene grane, strelica otvara podlokacije.
// Broj uključuje i podlokacije; 📍 samo kod glavnih lokacija (manje oznaka u redu).
const locOpen = useOpenSet('filters.locationsOpen');
// izabrana podlokacija → otvore se sve njene nadređene
watch(() => filters.value.locations.slice(), ids => {
    for (const id of ids) {
        for (let p = store.locations.find(l => l.id === id)?.parent_id; p; p = store.locations.find(l => l.id === p)?.parent_id) locOpen.add(p);
    }
}, { immediate: true });

const locationItems = computed(() => {
    const direct = new Map();
    let none = 0;
    for (const c of store.components) {
        if (!c.stock.some(s => s.location_id)) none++;
        for (const s of c.stock) if (s.location_id) direct.set(s.location_id, (direct.get(s.location_id) || new Set()).add(c.id));
    }
    const childrenOf = id => store.locations.filter(l => l.parent_id === id);
    const collect = (id, acc) => {
        for (const cid of direct.get(id) || []) acc.add(cid);
        for (const ch of childrenOf(id)) collect(ch.id, acc);
        return acc;
    };
    const items = [];
    const walk = (parentId, depth) => {
        for (const l of store.locations.filter(x => (x.parent_id ?? null) === parentId)) {
            const branch = childrenOf(l.id).length > 0;
            const open = branch && locOpen.isOpen(l.id);
            items.push({ id: l.id, name: l.name, depth, count: collect(l.id, new Set()).size, branch, open });
            if (open) walk(l.id, depth + 1);
        }
    };
    walk(null, 0);
    if (none) items.push({ id: 'none', name: t('filters.no_location'), depth: 0, count: none, muted: true });
    return items;
});

const statuses = [
    { key: 'all', icon: 'pi pi-list' },
    { key: 'low', icon: 'pi pi-exclamation-circle' },
    { key: 'out', icon: 'pi pi-ban' }
];

function toggle(list, id) {
    const arr = filters.value[list];
    const i = arr.indexOf(id);
    i >= 0 ? arr.splice(i, 1) : arr.push(id);
}

const activeCount = computed(() =>
    filters.value.categories.length + filters.value.locations.length + (filters.value.status !== 'all' ? 1 : 0));

function reset() {
    Object.assign(filters.value, { status: 'all', categories: [], locations: [] });
}
</script>

<template>
    <aside class="card panel">
        <div class="head">
            <strong>{{ t('filters.title') }}</strong>
            <a v-if="activeCount" href="#" @click.prevent="reset">{{ t('filters.reset', { n: activeCount }) }}</a>
        </div>

        <h4>{{ t('filters.stock') }}</h4>
        <button v-for="s in statuses" :key="s.key" class="item" :class="{ active: filters.status === s.key }"
                @click="filters.status = s.key">
            <i :class="s.icon" /> <span class="grow">{{ t(`status.${s.key}`) }}</span>
            <span class="count">{{ statusCounts[s.key] }}</span>
        </button>

        <h4>{{ t('nav.categories') }}</h4>
        <button v-for="c in categoryItems" :key="c.id" class="item" :class="{ active: filters.categories.includes(c.id), muted: c.muted }"
                :style="{ paddingLeft: c.depth ? '3.1rem' : '.3rem' }" @click="toggle('categories', c.id)">
            <span v-if="!c.depth" class="twisty" :role="c.branch ? 'button' : null" :aria-label="c.branch ? (c.open ? t('common.collapse') : t('common.expand')) : null"
                  @click.stop="c.branch && catOpen.toggle(c.id)">
                <i v-if="c.branch" :class="c.open ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" />
            </span>
            <span class="grow name">{{ c.name }}</span> <span class="count">{{ c.count }}</span>
        </button>

        <h4>{{ t('nav.locations') }}</h4>
        <button v-for="l in locationItems" :key="l.id" class="item" :class="{ active: filters.locations.includes(l.id), muted: l.muted }"
                :style="{ paddingLeft: l.depth ? `${1.2 + l.depth * 1.4}rem` : '.3rem' }" @click="toggle('locations', l.id)">
            <span class="twisty" :role="l.branch ? 'button' : null" :aria-label="l.branch ? (l.open ? t('common.collapse') : t('common.expand')) : null"
                  @click.stop="l.branch && locOpen.toggle(l.id)">
                <i v-if="l.branch" :class="l.open ? 'pi pi-chevron-down' : 'pi pi-chevron-right'" />
            </span>
            <i v-if="!l.depth" class="pi pi-map-marker" />
            <span class="grow name">{{ l.name }}</span> <span class="count">{{ l.count }}</span>
        </button>
    </aside>
</template>

<style scoped>
.panel { padding: .75rem; }
/* naslov i Reset ostaju na vrhu dok se lista filtera skroluje */
.head {
    display: flex; justify-content: space-between; align-items: center;
    position: sticky; top: -.75rem; z-index: 1;
    margin: -.75rem -.75rem 0; padding: .75rem;
    background: var(--p-content-background); border-bottom: 1px solid var(--p-content-border-color);
}
.head a { font-size: .85rem; text-decoration: none; }
/* naslovi sekcija: traka u boji preko cele širine panela, da se ne stapaju sa stavkama */
h4 {
    margin: 1rem -.75rem .35rem; padding: .45rem .75rem;
    font-size: .78rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em;
    color: var(--p-primary-color);
    background: color-mix(in srgb, var(--p-primary-color) 10%, var(--p-content-background));
    border-top: 1px solid color-mix(in srgb, var(--p-primary-color) 18%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--p-primary-color) 18%, transparent);
}
.head + h4 { margin-top: 0; border-top: 0; }
.item {
    display: flex; align-items: center; gap: .5rem; width: 100%;
    padding: .38rem .5rem; border: 0; border-radius: 6px; background: transparent;
    color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.item:hover { background: var(--p-content-hover-background); }
.item.active { background: var(--p-highlight-background); color: var(--p-highlight-color); font-weight: 600; }
.item.muted { font-style: italic; }
.item i { font-size: .8rem; opacity: .7; }
/* strelica za otvaranje grane – posebna površina za klik, ne filtrira */
.twisty { display: inline-flex; align-items: center; justify-content: center; width: 1.1rem; height: 1.1rem; border-radius: 4px; flex-shrink: 0; }
.twisty:has(i):hover { background: var(--p-content-border-color); }
.twisty i { font-size: .7rem; opacity: .8; }
/* dugački nazivi idu u novi red umesto da se skraćuju */
.name { overflow-wrap: anywhere; line-height: 1.3; }
.count { font-size: .8rem; color: var(--p-text-muted-color); }
</style>
