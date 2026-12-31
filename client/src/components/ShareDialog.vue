<script setup>
// *********************************************************************
// Podeli: izabrane komponente kao slika (fotografija, opis, količina, cena)
// za forum, Viber, oglas… Lokacije i beleške se nikad ne prikazuju.
// Količina i cena se ovde menjaju samo za sliku – stanje u programu se ne dira.
// *********************************************************************
import { ref, computed, watch, onBeforeUnmount } from 'vue';
import { useI18n } from 'vue-i18n';
import { useToast } from 'primevue/usetoast';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import { store, imageSrc } from '../store.js';
import { downloadBlob, stamp } from '../export.js';
import { drawSheet, shortDescription, PER_SHEET } from '../shareImage.js';

const { t, locale } = useI18n();
const toast = useToast();

// Naslov, izbor i cene se pamte u ovom pregledaču, da se ne kucaju ponovo
const KEY = 'shareImage';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const SHOW = ['category', 'maker', 'description', 'quantity', 'price'];
const title = ref('');
const currency = ref('€');
const show = ref({});
const prices = ref({});
const quantities = ref({});

const items = ref([]);
const sheets = ref([]);          // [{ blob, url }]
const current = ref(0);
const drawing = ref(false);
const error = ref('');

const pages = computed(() => Math.ceil(items.value.length / PER_SHEET));
const canCopy = !!(window.isSecureContext && navigator.clipboard?.write && window.ClipboardItem);

watch(() => store.share.visible, open => {
    if (!open) { release(); return; }
    const s = load();
    title.value = s.title || '';
    currency.value = s.currency ?? '€';
    show.value = Object.fromEntries(SHOW.map(k => [k, s.show?.[k] ?? true]));
    prices.value = { ...s.prices };
    const ids = new Set(store.share.ids);
    // iste vrste jedna do druge, kao u katalogu
    items.value = store.components.filter(c => ids.has(c.id))
        .sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.name.localeCompare(b.name));
    quantities.value = Object.fromEntries(items.value.map(c => [c.id, String(c.quantity)]));
    current.value = 0;
    render();
});

const priceText = v => {
    const s = String(v || '').trim();
    // "0,80" dobija valutu, a "dogovor" ostaje kako je upisano
    return s && /^[\d.,\s]+$/.test(s) && currency.value.trim() ? `${s} ${currency.value.trim()}` : s;
};
const quantityText = v => {
    const s = String(v ?? '').trim();
    return /^\d+$/.test(s) ? `${s} ${t('common.pcs')}` : s;
};
const cards = computed(() => items.value.map(c => ({
    src: imageSrc(c),
    title: c.mpn || c.name,
    category: show.value.category ? c.category : '',
    meta: show.value.maker ? [c.manufacturer, c.package].filter(Boolean).join(' · ') : '',
    description: show.value.description ? shortDescription(c) : '',
    quantity: show.value.quantity ? quantityText(quantities.value[c.id]) : '',
    price: show.value.price ? priceText(prices.value[c.id]) : ''
})));

function release() {
    clearTimeout(timer);
    run++;
    sheets.value.forEach(s => URL.revokeObjectURL(s.url));
    sheets.value = [];
}

let timer, run = 0;
async function render() {
    const mine = ++run;
    drawing.value = true;
    error.value = '';
    try {
        const all = cards.value, n = pages.value, done = [];
        for (let i = 0; i < n; i++) {
            const blob = await drawSheet({
                cards: all.slice(i * PER_SHEET, (i + 1) * PER_SHEET),
                title: title.value.trim(), footer: t('share.footer'), page: n > 1 ? `${i + 1}/${n}` : ''
            });
            if (mine !== run) return;          // u međuvremenu je nešto promenjeno
            done.push(blob);
        }
        sheets.value.forEach(s => URL.revokeObjectURL(s.url));
        sheets.value = done.map(blob => ({ blob, url: URL.createObjectURL(blob) }));
        if (current.value >= n) current.value = 0;
    } catch (e) {
        if (mine === run) error.value = e.message;
    } finally {
        if (mine === run) drawing.value = false;
    }
}

watch([title, currency, show, prices, quantities, locale], () => {
    if (!store.share.visible) return;
    const kept = Object.fromEntries(Object.entries(prices.value).filter(([, v]) => String(v || '').trim()));
    try { localStorage.setItem(KEY, JSON.stringify({ title: title.value, currency: currency.value, show: show.value, prices: kept })); } catch { /* privatni prozor */ }
    clearTimeout(timer);
    drawing.value = true;                      // dugmad čekaju novu sliku
    run++;
    timer = setTimeout(render, 350);
}, { deep: true });
onBeforeUnmount(release);

function removeItem(id) {
    items.value = items.value.filter(c => c.id !== id);
    if (items.value.length) render();
    else store.share.visible = false;
}

async function copy() {
    try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': sheets.value[current.value].blob })]);
        toast.add({ severity: 'success', summary: t('share.copied'), detail: t('share.copied_hint'), life: 3000 });
    } catch {
        toast.add({ severity: 'warn', summary: t('share.copy_failed'), detail: t('share.copy_failed_hint'), life: 6000 });
    }
}

async function saveAll() {
    const many = sheets.value.length > 1;
    for (const [i, s] of sheets.value.entries()) {
        downloadBlob(`components-${stamp()}${many ? `-${i + 1}` : ''}.png`, s.blob);
        if (many) await new Promise(r => setTimeout(r, 300));   // pregledač preskače preuzimanja u istom trenutku
    }
}
</script>

<template>
    <Dialog v-model:visible="store.share.visible" modal :header="t('share.title', { n: items.length })"
            :style="{ width: 'min(76rem, 96vw)' }" :draggable="false">
        <div class="share">
            <div class="options">
                <label class="field"><span>{{ t('share.heading') }}</span>
                    <InputText v-model="title" :placeholder="t('share.heading_placeholder')" size="small" fluid maxlength="100" />
                </label>
                <div class="checks">
                    <label v-for="k in SHOW" :key="k" class="check">
                        <Checkbox v-model="show[k]" binary :inputId="`share-${k}`" /> <span>{{ t(`share.show_${k}`) }}</span>
                    </label>
                </div>

                <div class="list">
                    <div class="line head muted">
                        <span>{{ t('fields.component') }}</span>
                        <span>{{ t('fields.quantity') }}</span>
                        <span class="price-head">{{ t('share.price') }}
                            <InputText v-model="currency" size="small" class="currency" maxlength="5" :aria-label="t('share.currency')" v-tooltip.top="t('share.currency')" />
                        </span>
                        <span />
                    </div>
                    <div v-for="c in items" :key="c.id" class="line">
                        <span class="ellipsis" :title="c.name">{{ c.mpn || c.name }}</span>
                        <InputText v-model="quantities[c.id]" size="small" :disabled="!show.quantity" :aria-label="`${t('fields.quantity')} ${c.name}`" />
                        <InputText v-model="prices[c.id]" size="small" :disabled="!show.price" :aria-label="`${t('share.price')} ${c.name}`" />
                        <Button icon="pi pi-times" text rounded size="small" severity="secondary" @click="removeItem(c.id)"
                                :aria-label="t('share.remove')" v-tooltip.top="t('share.remove')" />
                    </div>
                </div>
                <p class="muted note">{{ t('share.note') }}</p>
            </div>

            <div class="preview">
                <Message v-if="error" severity="error">{{ t('share.failed') }} {{ error }}</Message>
                <div v-if="sheets.length > 1" class="pager">
                    <Button icon="pi pi-chevron-left" text size="small" :disabled="!current" @click="current--" :aria-label="t('share.previous')" />
                    <span>{{ t('share.page', { n: current + 1, total: sheets.length }) }}</span>
                    <Button icon="pi pi-chevron-right" text size="small" :disabled="current >= sheets.length - 1" @click="current++" :aria-label="t('share.next')" />
                </div>
                <img v-if="sheets[current]" :src="sheets[current].url" :alt="t('share.preview')" :class="{ stale: drawing }" />
                <div v-else-if="drawing" class="muted wait"><i class="pi pi-spin pi-spinner" /> {{ t('common.loading') }}</div>
            </div>
        </div>

        <template #footer>
            <Button :label="t('common.close')" severity="secondary" text @click="store.share.visible = false" />
            <Button v-if="canCopy" :label="t(sheets.length > 1 ? 'share.copy_this' : 'share.copy')" icon="pi pi-copy" outlined
                    :disabled="drawing || !sheets.length" @click="copy" />
            <Button :label="sheets.length > 1 ? t('share.save_all', { n: sheets.length }) : t('share.save')" icon="pi pi-download"
                    :disabled="drawing || !sheets.length" @click="saveAll" />
        </template>
    </Dialog>
</template>

<style scoped>
.share { display: grid; grid-template-columns: 26rem minmax(0, 1fr); gap: 1.25rem; height: 68vh; }
.options { display: flex; flex-direction: column; gap: .8rem; min-height: 0; }
.field { display: flex; flex-direction: column; gap: .25rem; font-size: .9rem; }
.checks { display: grid; grid-template-columns: 1fr 1fr; gap: .45rem .75rem; }
.check { display: flex; align-items: center; gap: .5rem; font-size: .9rem; cursor: pointer; }
.list { flex: 1; min-height: 8rem; overflow: auto; border: 1px solid var(--p-content-border-color); border-radius: 8px; }
.line { display: grid; grid-template-columns: minmax(0, 1fr) 4.5rem 6rem 2rem; gap: .4rem; align-items: center; padding: .25rem .5rem; font-size: .88rem; }
.line :deep(input) { width: 100%; text-align: right; }
.line.head { position: sticky; top: 0; z-index: 1; background: var(--p-content-background); border-bottom: 1px solid var(--p-content-border-color); }
.price-head { display: flex; align-items: center; gap: .35rem; }
.price-head :deep(.currency) { width: 2.9rem; text-align: center; padding-inline: .2rem; }
.note { margin: 0; font-size: .84rem; line-height: 1.45; }
.preview { overflow: auto; border-radius: 8px; background: var(--p-content-hover-background); padding: .75rem; text-align: center; }
.preview img { max-width: 100%; border: 1px solid var(--p-content-border-color); transition: opacity .15s; }
.preview img.stale { opacity: .55; }
.pager { display: flex; align-items: center; justify-content: center; gap: .5rem; margin-bottom: .5rem; font-size: .9rem; }
.wait { padding: 3rem; }
@media (max-width: 1000px) {
    .share { grid-template-columns: minmax(0, 1fr); height: auto; }
    .list { max-height: 16rem; }
}
</style>
