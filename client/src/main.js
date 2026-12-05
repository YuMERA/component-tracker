import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import Aura from '@primeuix/themes/aura';
import ToastService from 'primevue/toastservice';
import ConfirmationService from 'primevue/confirmationservice';
import Tooltip from 'primevue/tooltip';
import 'primeicons/primeicons.css';
import './style.css';
import App from './App.vue';
import { router } from './router.js';
import { i18n } from './i18n/index.js';

// Tooltip podrazumevano IZNAD elementa (PrimeVue stavlja desno, pa se kod dugmadi uz desnu ivicu
// ekrana tekst lomio). Gde je strana zadata (v-tooltip.right u meniju levo…), ostaje kako piše.
const SIDES = ['top', 'bottom', 'left', 'right'];
const withTop = b => (SIDES.some(s => b.modifiers?.[s]) ? b : { ...b, modifiers: { ...b.modifiers, top: true } });
const TooltipTop = Object.fromEntries(Object.entries(Tooltip).map(([k, v]) =>
    [k, typeof v === 'function' && k !== 'extend' ? (el, binding, ...rest) => v(el, withTop(binding), ...rest) : v]));

createApp(App)
    .use(PrimeVue, { theme: { preset: Aura, options: { darkModeSelector: '.app-dark' } } })
    .use(ToastService)
    .use(ConfirmationService)
    .use(router)
    .use(i18n)
    .directive('tooltip', TooltipTop)
    .mount('#app');
