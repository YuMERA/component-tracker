<script setup>
// *********************************************************************
// Kategorije – dva nivoa, kao lokacije: kategorija › potkategorija ("MOSFET › Power").
// Dodavanje, potkategorija (+ u redu), izmena naziva i mesta, brisanje uz premeštanje komponenti.
// *********************************************************************
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useToast } from 'primevue/usetoast';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import Message from 'primevue/message';
import { api } from '../api.js';
import { store, loadAll, notifyTrashed } from '../store.js';
import { useOpenSet } from '../openState.js';

const { t } = useI18n();
const router = useRouter();
const toast = useToast();
const error = e => toast.add({ severity: 'error', summary: t('common.error'), detail: e.message, life: 4000 });

// Glavne kategorije su zatvorene; strelica otvara potkategorije (pamti se).
// Pretraga otvara samo grane u kojima je pogodak.
const open = useOpenSet('categories.open');
const search = ref('');
const rows = computed(() => {
    const q = search.value.trim().toLowerCase();
    if (q) {
        const hit = new Set(store.categories.filter(c => c.path.toLowerCase().includes(q)).flatMap(c => [c.id, c.parent_id]));
        return store.categories.filter(c => hit.has(c.id));
    }
    return store.categories.filter(c => !c.parent_id || open.isOpen(c.parent_id));
});
const mainCategories = computed(() => store.categories.filter(c => !c.parent_id));

// --- dodavanje i izmena (isti dijalog) ---
const dialog = ref({ visible: false, id: null, name: '', parent_id: null, child_count: 0 });
const openAdd = (parentId = null) => {
    open.add(parentId);   // nova potkategorija se odmah vidi
    dialog.value = { visible: true, id: null, name: '', parent_id: parentId, child_count: 0 };
};
const openEdit = c => (dialog.value = { visible: true, id: c.id, name: c.name, parent_id: c.parent_id, child_count: c.child_count });
// nadređena može biti samo glavna kategorija, i ne ona sama
const parentOptions = computed(() => mainCategories.value.filter(c => c.id !== dialog.value.id));

async function saveCategory() {
    const d = dialog.value;
    if (!d.name.trim()) return;
    try {
        if (d.id) await api.updateCategory(d.id, { name: d.name.trim(), parent_id: d.parent_id });
        else await api.createCategory(d.name.trim(), d.parent_id);
        d.visible = false;
        await loadAll();
        toast.add({ severity: 'success', summary: t('common.saved'), life: 1500 });
    } catch (e) { error(e); }
}

// --- brisanje: komponente u izabranu kategoriju, potkategorije postaju glavne ---
const del = ref({ visible: false, cat: null, moveTo: null });
const openDelete = cat => (del.value = { visible: true, cat, moveTo: null });
const moveOptions = computed(() => store.categories.filter(c => c.id !== del.value.cat?.id && c.parent_id !== del.value.cat?.id));

async function confirmDelete() {
    try {
        const r = await api.deleteCategory(del.value.cat.id, del.value.moveTo);
        del.value.visible = false;
        await loadAll();
        notifyTrashed(t('trash.moved_one', { name: del.value.cat.path }), r.trash);
    } catch (e) { error(e); }
}

const showComponents = id => router.push({ path: '/components', query: { cat: id } });
</script>

<template>
    <div class="page narrow">
        <div class="page-head">
            <h1>{{ t('nav.categories') }}</h1>
            <span class="grow" />
            <Button :label="t('categories.add')" icon="pi pi-plus" @click="openAdd()" />
        </div>
        <p class="muted intro">{{ t('categories.intro') }}</p>

        <section class="card">
            <div class="toolbar">
                <IconField class="grow">
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="search" :placeholder="t('common.search')" fluid @keydown.esc="search = ''" />
                    <InputIcon v-if="search" class="pi pi-times" style="cursor: pointer" @click="search = ''" />
                </IconField>
            </div>

            <DataTable :value="rows" dataKey="id" size="small" rowHover>
                <template #empty><div class="muted empty">{{ t('categories.empty') }}</div></template>
                <Column :header="t('fields.name')">
                    <template #body="{ data }">
                        <span :class="data.parent_id ? 'child' : 'main'">
                            <Button v-if="!data.parent_id && data.child_count" :icon="open.isOpen(data.id) || search ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                    text rounded size="small" severity="secondary" class="twisty" :disabled="!!search"
                                    :aria-label="open.isOpen(data.id) ? t('common.collapse') : t('common.expand')" @click="open.toggle(data.id)" />
                            <span v-else-if="!data.parent_id" class="twisty-space" />
                            <i :class="data.parent_id ? 'pi pi-angle-right' : 'pi pi-tag'" />
                            <a href="#" class="name" @click.prevent="showComponents(data.id)">{{ data.name }}</a>
                        </span>
                    </template>
                </Column>
                <Column :header="t('locations.components')" style="width: 9rem">
                    <template #body="{ data }">
                        <a href="#" @click.prevent="showComponents(data.id)">{{ data.total_count }}</a>
                    </template>
                </Column>
                <Column style="width: 9rem">
                    <template #body="{ data }">
                        <div class="actions">
                            <Button v-if="!data.parent_id" icon="pi pi-plus" text rounded size="small" severity="secondary"
                                    @click="openAdd(data.id)" v-tooltip="t('categories.add_child')" />
                            <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" @click="openEdit(data)" v-tooltip="t('common.edit')" />
                            <Button icon="pi pi-trash" text rounded size="small" severity="danger" @click="openDelete(data)" v-tooltip="t('common.delete')" />
                        </div>
                    </template>
                </Column>
            </DataTable>
        </section>
    </div>

    <!-- Nova / izmena -->
    <Dialog v-model:visible="dialog.visible" modal :header="dialog.id ? t('categories.edit') : t('categories.add')" :style="{ width: 'min(30rem, 95vw)' }">
        <form class="dform" @submit.prevent="saveCategory">
            <div class="field">
                <label for="cat-name">{{ t('fields.name') }} *</label>
                <InputText id="cat-name" v-model="dialog.name" autofocus fluid />
            </div>
            <div class="field">
                <label for="cat-parent">{{ t('categories.parent') }}</label>
                <Select labelId="cat-parent" v-model="dialog.parent_id" :options="parentOptions" optionLabel="name" optionValue="id"
                        showClear filter :placeholder="t('categories.main_level')" :disabled="dialog.child_count > 0" fluid />
                <small v-if="dialog.child_count > 0" class="muted">{{ t('categories.has_children', { n: dialog.child_count }) }}</small>
            </div>
            <button type="submit" hidden />
        </form>
        <template #footer>
            <Button :label="t('common.cancel')" severity="secondary" text @click="dialog.visible = false" />
            <Button :label="t('common.save')" icon="pi pi-check" :disabled="!dialog.name.trim()" @click="saveCategory" />
        </template>
    </Dialog>

    <!-- Brisanje -->
    <Dialog v-model:visible="del.visible" modal :header="t('categories.delete_title')" :style="{ width: 'min(30rem, 95vw)' }">
        <p>{{ t('categories.delete_text', { name: del.cat?.path, n: del.cat?.component_count }) }}</p>
        <Message v-if="del.cat?.child_count" severity="info" class="mb">{{ t('categories.delete_children', { n: del.cat.child_count }) }}</Message>
        <div v-if="del.cat?.component_count" class="field">
            <label for="cat-move">{{ t('categories.move_to') }}</label>
            <Select labelId="cat-move" v-model="del.moveTo" :options="moveOptions" optionLabel="path" optionValue="id" filter showClear
                    :placeholder="t('filters.no_category')" fluid />
        </div>
        <template #footer>
            <Button :label="t('common.cancel')" severity="secondary" text @click="del.visible = false" />
            <Button :label="t('common.delete')" severity="danger" icon="pi pi-trash" @click="confirmDelete" />
        </template>
    </Dialog>
</template>

<style scoped>
.narrow { max-width: 52rem; }
.intro { margin: 0; }
.toolbar { display: flex; gap: .75rem; padding: .75rem; border-bottom: 1px solid var(--p-content-border-color); }
.main { display: inline-flex; align-items: center; gap: .5rem; font-weight: 600; }
.child { display: inline-flex; align-items: center; gap: .5rem; padding-left: 3.6rem; }
.twisty { width: 2rem; height: 2rem; }
.twisty-space { display: inline-block; width: 2rem; }
.main i, .child i { font-size: .85rem; color: var(--p-text-muted-color); }
.name { color: inherit; text-decoration: none; }
.name:hover { color: var(--p-primary-color); text-decoration: underline; }
.actions { display: flex; justify-content: flex-end; }
.dform { display: flex; flex-direction: column; gap: .9rem; }
.empty { padding: 1.5rem; text-align: center; }
.mb { margin-bottom: .75rem; }
</style>
