// *********************************************************************
// Otvorene grane stabla (kategorije i lokacije) – pamte se u ovom pregledaču.
// Početno je sve zatvoreno; strelica otvara/zatvara granu.
// *********************************************************************
import { ref } from 'vue';

export function useOpenSet(key) {
    const read = () => { try { return new Set(JSON.parse(localStorage.getItem(key)) || []); } catch { return new Set(); } };
    const open = ref(read());
    const save = () => { try { localStorage.setItem(key, JSON.stringify([...open.value])); } catch { /* privatni prozor */ } };
    const set = s => { open.value = s; save(); };
    return {
        open,
        isOpen: id => open.value.has(id),
        toggle: id => { const s = new Set(open.value); s.has(id) ? s.delete(id) : s.add(id); set(s); },
        add: id => { if (id != null && !open.value.has(id)) set(new Set([...open.value, id])); },
        setAll: ids => set(new Set(ids))
    };
}
