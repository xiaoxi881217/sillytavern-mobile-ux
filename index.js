const KEY = 'qingjian_ui';
const DEFAULTS = Object.freeze({
    enabled: true, navigation: true, touch: true, editors: true,
    motion: false, compatibility: true, thirdParty: true, safeMode: false,
    position: 'right', favorite: 'characters',
});
const ROUTES = Object.freeze([
    { group: '聊天', items: [
        ['characters', '聊天与角色', '#rightNavDrawerIcon'],
        ['options', '聊天操作', '#options_button'],
        ['input', '消息输入', '#send_textarea'],
    ] },
    { group: '连接与生成', items: [
        ['connection', 'API 连接', '#API-status-top'],
        ['presets', '预设与参数', '#leftNavDrawerIcon'],
        ['prompts', '提示词预设', '#leftNavDrawerIcon', '#completion_prompt_manager'],
        ['reasoning', '推理设置', '#advanced-formatting-button .drawer-toggle', '#reasoning_auto_parse'],
    ] },
    { group: '个性化', items: [
        ['world', '世界书', '#WIDrawerIcon'],
        ['personas', '用户身份', '#persona-management-button .drawer-toggle'],
        ['background', '背景图片', '#backgrounds-drawer-toggle'],
    ] },
    { group: '更多设置', items: [
        ['user', '用户设置', '#user-settings-button .drawer-toggle'],
        ['regex', '正则', '#extensions-settings-button .drawer-toggle', '#regex_container'],
        ['extensions', '扩展设置', '#extensions-settings-button .drawer-toggle'],
        ['manager', '管理扩展', '#extensions-settings-button .drawer-toggle', '#extensions_details', 'click'],
    ] },
]);
const CORE_SETTINGS = new Set([
    'assets_container', 'expressions_container', 'sd_container',
    'tts_container', 'qr_container', 'regex_container', 'vectors_container',
    'caption_container', 'translation_container', 'summarize_container',
]);
let root;
let settingsPanel;
let settings;
let aborter;
let historyToken;
let active = false;
let loadPending = false;
let cancelNavigation;
let focusFrame;

function context() { return SillyTavern.getContext(); }
function text(key) { return context().translate(key, `qingjian:${key}`); }
function effective() { return settings.enabled && !settings.safeMode; }
function save() { context().saveSettingsDebounced(); }

function onOutsidePointerDown(event) {
    if (root && !root.contains(event.target)) setOpen(false);
}

function setOpen(open, fromHistory = false) {
    if (!root) return;
    const sheet = root.querySelector('.qingjian-sheet');
    if (open === !sheet.hidden) return;
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    focusFrame = undefined;
    sheet.hidden = !open;
    if (open) document.addEventListener('pointerdown', onOutsidePointerDown);
    else document.removeEventListener('pointerdown', onOutsidePointerDown);
    root.querySelector('.qingjian-launcher').setAttribute('aria-expanded', String(open));
    if (open) {
        refreshThirdParty();
        historyToken = Math.random().toString(36).slice(2);
        history.pushState({ ...history.state, qingjian: historyToken }, '');
        focusFrame = requestAnimationFrame(() => {
            focusFrame = requestAnimationFrame(() => {
                focusFrame = undefined;
                if (root && !sheet.hidden) sheet.querySelector('button')?.focus({ preventScroll: true });
            });
        });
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
        item.lang = heading.closest('[lang]:not(html)')?.lang || 'und';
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
        heading.textContent = text('第三方扩展入口');
        section.prepend(heading);
    }
    section.hidden = !section.childElementCount;
}

function buildNavigation() {
    root = document.createElement('div');
    root.id = 'qingjian-root';
    root.lang = 'zh-CN';
    const launcher = button('打开快捷导航', 'qingjian-launcher');
    launcher.setAttribute('aria-label', text('打开快捷导航'));
    launcher.setAttribute('aria-expanded', 'false');
    launcher.textContent = '☰';
    launcher.addEventListener('click', () => setOpen(true));
    const sheet = document.createElement('nav');
    sheet.className = 'qingjian-sheet';
    sheet.setAttribute('aria-label', text('快捷导航'));
    sheet.hidden = true;
    const header = document.createElement('div');
    header.className = 'qingjian-sheet-header';
    const title = document.createElement('strong');
    title.textContent = text('快捷导航');
    const close = button('关闭快捷导航', 'qingjian-close');
    close.setAttribute('aria-label', text('关闭快捷导航'));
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
    thirdParty.setAttribute('aria-label', text('第三方扩展入口'));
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
    if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
    focusFrame = undefined;
    aborter?.abort();
    document.removeEventListener('pointerdown', onOutsidePointerDown);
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
