const KEY = 'qingjian_ui';
const DEFAULTS = Object.freeze({
    enabled: true, navigation: true, touch: true, editors: true,
    motion: false, compatibility: true, thirdParty: true, safeMode: false,
    position: 'right', favorite: 'characters',
});
const ROUTES = Object.freeze([
    { group: 'Chat', items: [
        ['characters', 'Chats and characters', '#rightNavDrawerIcon'],
        ['options', 'Chat options', '#options_button'],
        ['input', 'Message input', '#send_textarea'],
    ] },
    { group: 'Connection and generation', items: [
        ['connection', 'API Connections', '#API-status-top'],
        ['presets', 'Presets and parameters', '#leftNavDrawerIcon'],
        ['prompts', 'Prompt manager', '#leftNavDrawerIcon', '#completion_prompt_manager'],
        ['reasoning', 'Reasoning', '#advanced-formatting-button .drawer-toggle', '#reasoning_auto_parse'],
    ] },
    { group: 'Personalization', items: [
        ['world', 'World Info', '#WIDrawerIcon'],
        ['personas', 'Personas', '#persona-management-button .drawer-toggle'],
        ['background', 'Backgrounds', '#backgrounds-drawer-toggle'],
    ] },
    { group: 'More settings', items: [
        ['user', 'User settings', '#user-settings-button .drawer-toggle'],
        ['regex', 'Regex', '#extensions-settings-button .drawer-toggle', '#regex_container'],
        ['extensions', 'Extension settings', '#extensions-settings-button .drawer-toggle'],
        ['manager', 'Manage extensions', '#extensions-settings-button .drawer-toggle', '#extensions_details', 'click'],
    ] },
]);
const CORE_SETTINGS = new Set([
    'assets_container', 'typing_indicator_container', 'expressions_container',
    'sd_container', 'tts_container', 'rvc_container', 'stt_container',
    'audio_container', 'silence_container', 'objective_container', 'blip_container',
    'live2d_container', 'vrm_container', 'timelines_container', 'webllm_container',
    'rss_container', 'websearch_container', 'emulatorjs_container', 'qr_container',
    'translation_container', 'caption_container', 'idle_container',
    'summarize_container', 'hypebot_container', 'regex_container',
    'vectors_container', 'randomizer_container', 'chromadb_container',
    'message_limit_container', 'injects_container', 'accuweather_container',
    'dice_container',
]);
let root;
let settingsPanel;
let settings;
let aborter;
let historyToken;
let active = false;
let loadPending = false;
let cancelNavigation;

function context() { return SillyTavern.getContext(); }
function text(key) { return context().translate(key, `qingjian:${key}`); }
function effective() { return settings.enabled && !settings.safeMode; }
function save() { context().saveSettingsDebounced(); }

function setOpen(open, fromHistory = false) {
    if (!root) return;
    const sheet = root.querySelector('.qingjian-sheet');
    if (open === !sheet.hidden) return;
    sheet.hidden = !open;
    root.querySelector('.qingjian-launcher').setAttribute('aria-expanded', String(open));
    if (open) {
        refreshThirdParty();
        historyToken = Math.random().toString(36).slice(2);
        history.pushState({ ...history.state, qingjian: historyToken }, '');
        sheet.querySelector('button')?.focus({ preventScroll: true });
    } else if (!fromHistory && historyToken && history.state?.qingjian === historyToken) {
        history.back();
    }
}

function afterDrawerOpen(panel, action) {
    cancelNavigation?.();
    if (!panel) return;
    let timer;
    let observer;
    let finished = false;
    const finish = (event) => {
        if (event && event.target !== panel) return;
        if (finished) return;
        finished = true;
        observer?.disconnect();
        panel.removeEventListener('transitionend', finish);
        clearTimeout(timer);
        if (panel.classList.contains('openDrawer')) action();
    };
    const opened = () => {
        observer?.disconnect();
        panel.addEventListener('transitionend', finish, { once: true });
        timer = setTimeout(finish, 400);
    };
    if (panel.classList.contains('openDrawer')) opened();
    else {
        observer = new MutationObserver(() => {
            if (panel.classList.contains('openDrawer')) opened();
        });
        observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
    }
    cancelNavigation = () => {
        finished = true;
        observer?.disconnect();
        panel.removeEventListener('transitionend', finish);
        clearTimeout(timer);
    };
}

function scrollToContent(target) {
    const heading = target.querySelector('h3, h4, .inline-drawer-header');
    const nodes = [heading, target, ...target.querySelectorAll(':scope > *')];
    const visible = nodes.find(node => node && node.isConnected &&
        getComputedStyle(node).display !== 'contents' &&
        [...node.getClientRects()].some(rect => rect.width > 0 && rect.height > 0));
    visible?.scrollIntoView({ block: 'center' });
}

function navigate(route) {
    setOpen(false);
    const trigger = document.querySelector(route[2]);
    if (!trigger) return;
    if (route[0] === 'input') {
        trigger.focus();
        return;
    }
    if (route[0] === 'options') {
        trigger.focus({ preventScroll: true });
        trigger.click();
        return;
    }
    const drawer = trigger.closest('.drawer');
    const panel = drawer?.querySelector(':scope > .drawer-content');
    if (!panel) return;
    if (panel.classList.contains('closedDrawer')) trigger.click();
    if (route[3]) {
        afterDrawerOpen(panel, () => {
            const target = document.querySelector(route[3]);
            if (!target) return;
            if (route[4] === 'click') target.click();
            else scrollToContent(target);
        });
    }
}

function button(label, className) {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.textContent = text(label);
    return element;
}

function refreshThirdParty() {
    const section = root?.querySelector('.qingjian-third-party');
    if (!section) return;
    section.replaceChildren();
    if (!settings.thirdParty) { section.hidden = true; return; }
    const candidates = document.querySelectorAll('#extensions_settings > [id], #extensions_settings2 > [id]');
    for (const candidate of candidates) {
        if (candidate.id === 'qingjian-settings' || CORE_SETTINGS.has(candidate.id)) continue;
        const heading = candidate.querySelector('h3, h4, .inline-drawer-header');
        const label = heading?.textContent?.trim().replace(/\s+/g, ' ').slice(0, 42);
        if (!label) continue;
        const item = button(label, 'qingjian-item');
        item.addEventListener('click', () => {
            setOpen(false);
            const drawer = document.querySelector('#extensions-settings-button');
            const panel = drawer?.querySelector(':scope > .drawer-content');
            if (!panel) return;
            if (panel.classList.contains('closedDrawer')) drawer.querySelector('.drawer-toggle')?.click();
            afterDrawerOpen(panel, () => {
                if (candidate.isConnected) scrollToContent(candidate);
            });
        });
        section.append(item);
    }
    if (section.childElementCount) {
        const heading = document.createElement('h3');
        heading.textContent = text('Third-party settings');
        section.prepend(heading);
    }
    section.hidden = !section.childElementCount;
}

function buildNavigation() {
    root = document.createElement('div');
    root.id = 'qingjian-root';
    const launcher = button('Open quick navigation', 'qingjian-launcher');
    launcher.setAttribute('aria-label', text('Open quick navigation'));
    launcher.setAttribute('aria-expanded', 'false');
    launcher.textContent = '☰';
    launcher.addEventListener('click', () => setOpen(true));
    const sheet = document.createElement('nav');
    sheet.className = 'qingjian-sheet';
    sheet.setAttribute('aria-label', text('Quick navigation'));
    sheet.hidden = true;
    const header = document.createElement('div');
    header.className = 'qingjian-sheet-header';
    const title = document.createElement('strong');
    title.textContent = text('Quick navigation');
    const close = button('Close quick navigation', 'qingjian-close');
    close.setAttribute('aria-label', text('Close quick navigation'));
    close.textContent = '×';
    close.addEventListener('click', () => setOpen(false));
    header.append(title, close);
    sheet.append(header);
    for (const group of ROUTES) {
        const section = document.createElement('section');
        section.dataset.group = group.group;
        const heading = document.createElement('h3');
        heading.textContent = text(group.group);
        section.append(heading);
        for (const route of group.items) {
            const item = button(route[1], 'qingjian-item');
            item.dataset.route = route[0];
            item.addEventListener('click', () => navigate(route));
            section.append(item);
        }
        sheet.append(section);
    }
    const thirdParty = document.createElement('section');
    thirdParty.className = 'qingjian-third-party';
    thirdParty.setAttribute('aria-label', text('Third-party settings'));
    sheet.append(thirdParty);
    root.append(launcher, sheet);
    document.body.append(root);
    syncNavigation();
}

function syncNavigation() {
    if (!root) return;
    root.hidden = !effective() || !settings.navigation;
    root.dataset.position = settings.position;
    const sheet = root.querySelector('.qingjian-sheet');
    for (const group of ROUTES) {
        const section = root.querySelector(`[data-group="${group.group}"]`);
        sheet.append(section);
        for (const route of group.items) {
            const item = section?.querySelector(`[data-route="${route[0]}"]`);
            if (item) section.append(item);
        }
    }
    const favorite = root.querySelector(`[data-route="${settings.favorite}"]`);
    if (favorite) {
        const section = favorite.parentElement;
        section.prepend(favorite);
        sheet.querySelector('.qingjian-sheet-header').after(section);
    }
    if (root.hidden) setOpen(false);
}

function apply() {
    const enabled = effective();
    document.documentElement.classList.toggle('qingjian-touch', enabled && settings.touch);
    document.documentElement.classList.toggle('qingjian-editors', enabled && settings.editors);
    document.documentElement.classList.toggle('qingjian-motion', enabled && settings.motion);
    document.documentElement.classList.toggle('qingjian-compat', enabled && settings.compatibility);
    syncNavigation();
}

function bindSettings() {
    for (const control of settingsPanel.querySelectorAll('[data-qj-setting]')) {
        const key = control.dataset.qjSetting;
        control.checked = Boolean(settings[key]);
        if (control.tagName === 'SELECT') control.value = settings[key];
        control.addEventListener('change', () => {
            settings[key] = control.type === 'checkbox' ? control.checked : control.value;
            save();
            apply();
        });
    }
    settingsPanel.querySelector('[data-qj-reset]').addEventListener('click', () => {
        Object.assign(settings, DEFAULTS);
        save();
        for (const control of settingsPanel.querySelectorAll('[data-qj-setting]')) {
            const value = settings[control.dataset.qjSetting];
            if (control.type === 'checkbox') control.checked = value;
            else control.value = value;
        }
        apply();
    });
}

async function initialize() {
    loadPending = false;
    if (!active || root) return;
    const host = document.querySelector('#extensions_settings2');
    if (!host) return;
    const folder = new URL('.', import.meta.url).pathname.split('/').filter(Boolean).at(-1);
    const markup = await context().renderExtensionTemplateAsync(`third-party/${folder}`, 'settings');
    if (!active) return;
    host.insertAdjacentHTML('beforeend', markup);
    settingsPanel = document.getElementById('qingjian-settings');
    bindSettings();
    buildNavigation();
    aborter = new AbortController();
    const { signal } = aborter;
    window.addEventListener('popstate', () => setOpen(false, true), { signal });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && root?.querySelector('.qingjian-sheet:not([hidden])')) setOpen(false);
    }, { signal });
    document.addEventListener('pointerdown', event => {
        if (root && !root.contains(event.target)) setOpen(false);
    }, { signal });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) setOpen(false);
    }, { signal });
    apply();
}

export function onActivate() {
    const extensionSettings = context().extensionSettings;
    extensionSettings[KEY] ??= {};
    settings = extensionSettings[KEY];
    for (const [key, value] of Object.entries(DEFAULTS)) settings[key] ??= value;
    active = true;
    if (document.readyState === 'complete') void initialize();
    else {
        loadPending = true;
        window.addEventListener('load', initialize, { once: true });
    }
}

export function onDisable() {
    active = false;
    if (loadPending) window.removeEventListener('load', initialize);
    loadPending = false;
    if (historyToken && history.state?.qingjian === historyToken) history.back();
    cancelNavigation?.();
    aborter?.abort();
    root?.remove();
    settingsPanel?.remove();
    root = undefined;
    settingsPanel = undefined;
    for (const name of ['touch', 'editors', 'motion', 'compat']) {
        document.documentElement.classList.remove(`qingjian-${name}`);
    }
}

export function onClean() {
    onDisable();
    delete context().extensionSettings[KEY];
    save();
}
