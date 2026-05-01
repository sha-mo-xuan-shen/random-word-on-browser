(function() {
    'use strict';

    const CONFIG = {
        autoFadeTime: 5000,
        fadeDuration: 500,
        defaultEnabled: true
    };

    let state = {
        enabled: true,
        words: [],
        definitions: [],
        currentBubble: null,
        animationFrameId: null,
        fadeTimeout: null,
        fadeStartTime: null,
        fadeRemainingTime: null,
        fadePaused: false,
        favorites: [],
        controlPanel: null
    };

    const STORAGE_KEYS = {
        ENABLED: 'word_plugin_enabled',
        FAVORITES: 'word_plugin_favorites',
        AUTO_FADE_TIME: 'word_plugin_auto_fade_time'
    };

    function init() {
        loadSettings();
        loadWords();
        createControlPanel();
        setupEventListeners();
        setupKeyboardShortcuts();
    }

    function loadSettings() {
        try {
            const savedEnabled = localStorage.getItem(STORAGE_KEYS.ENABLED);
            state.enabled = savedEnabled !== null ? savedEnabled === 'true' : CONFIG.defaultEnabled;

            const savedFavorites = localStorage.getItem(STORAGE_KEYS.FAVORITES);
            state.favorites = savedFavorites ? JSON.parse(savedFavorites) : [];

            const savedFadeTime = localStorage.getItem(STORAGE_KEYS.AUTO_FADE_TIME);
            if (savedFadeTime) {
                const parsedTime = parseInt(savedFadeTime, 10);
                if (!isNaN(parsedTime) && parsedTime >= 1000) {
                    CONFIG.autoFadeTime = parsedTime;
                } else {
                    CONFIG.autoFadeTime = 5000;
                    saveSetting(STORAGE_KEYS.AUTO_FADE_TIME, CONFIG.autoFadeTime.toString());
                }
            }
        } catch (e) {
            console.warn('加载设置失败:', e);
        }
    }

    function saveSetting(key, value) {
        try {
            localStorage.setItem(key, value);
        } catch (e) {
            console.warn('保存设置失败:', e);
        }
    }

    function loadWords() {
        const jsonUrl = chrome.runtime.getURL('data/kaoyan.json');
        fetch(jsonUrl)
            .then(response => response.json())
            .then(data => {
                state.words = data.map(item => item.word);
                state.definitions = data.map(item => item.definition);
            })
            .catch(err => console.error('加载单词失败:', err));
    }

    function createControlPanel() {
        const panel = document.createElement('div');
        panel.id = 'word-plugin-panel';
        panel.innerHTML = `
            <div class="word-plugin-header">
                <span class="word-plugin-title">📚 单词助手</span>
                <button class="word-plugin-toggle" id="word-plugin-toggle-btn" title="开启/关闭插件">
                    <span class="word-plugin-toggle-text">开启</span>
                </button>
            </div>
            <div class="word-plugin-content">
                <div class="word-plugin-setting">
                    <label class="word-plugin-label">
                        <input type="checkbox" id="word-plugin-auto-fade" checked />
                        <span class="word-plugin-checkbox-label">自动淡出</span>
                    </label>
                </div>
                <div class="word-plugin-setting">
                    <label class="word-plugin-label">
                        <span class="word-plugin-slider-label">停留时长: <span id="word-plugin-fade-value">5</span>秒</span>
                        <input type="range" id="word-plugin-fade-slider" min="1" max="30" value="5" class="word-plugin-slider" />
                    </label>
                </div>
                <div class="word-plugin-buttons">
                    <button class="word-plugin-btn word-plugin-btn-secondary" id="word-plugin-favorites-btn" title="查看收藏">
                        💝 收藏 (<span id="word-plugin-favorites-count">0</span>)
                    </button>
                </div>
            </div>
            <div class="word-plugin-favorites-panel" id="word-plugin-favorites-panel" style="display: none;">
                <div class="word-plugin-favorites-header">
                    <span class="word-plugin-favorites-title">收藏的单词</span>
                    <button class="word-plugin-close-btn" id="word-plugin-close-favorites">✕</button>
                </div>
                <div class="word-plugin-favorites-list" id="word-plugin-favorites-list"></div>
                <div class="word-plugin-favorites-empty" id="word-plugin-favorites-empty" style="display: none;">
                    暂无收藏的单词
                </div>
            </div>
        `;
        document.body.appendChild(panel);
        state.controlPanel = panel;

        injectStyles();
        bindControlPanelEvents();
        updateToggleButton();
        updateFavoritesCount();
        syncSliderWithConfig();
    }

    function syncSliderWithConfig() {
        const panel = state.controlPanel;
        if (!panel) return;
        
        const fadeSlider = panel.querySelector('#word-plugin-fade-slider');
        const fadeValueDisplay = panel.querySelector('#word-plugin-fade-value');
        
        if (fadeSlider && fadeValueDisplay) {
            const seconds = Math.round(CONFIG.autoFadeTime / 1000);
            const clampedSeconds = Math.max(1, Math.min(30, seconds));
            fadeSlider.value = clampedSeconds;
            fadeValueDisplay.textContent = clampedSeconds;
        }
    }

    function injectStyles() {
        const style = document.createElement('style');
        style.textContent = `
            #word-plugin-panel {
                position: fixed;
                top: 20px;
                right: 20px;
                z-index: 999999;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 14px;
                line-height: 1.5;
            }

            #word-plugin-panel * {
                box-sizing: border-box;
                margin: 0;
                padding: 0;
            }

            .word-plugin-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 14px;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                border-radius: 12px 12px 0 0;
                color: white;
                box-shadow: 0 4px 15px rgba(102, 126, 234, 0.3);
            }

            .word-plugin-title {
                font-weight: 600;
                font-size: 15px;
            }

            .word-plugin-toggle {
                background: rgba(255, 255, 255, 0.2);
                border: none;
                border-radius: 20px;
                padding: 6px 14px;
                color: white;
                cursor: pointer;
                font-size: 13px;
                font-weight: 500;
                transition: all 0.3s ease;
            }

            .word-plugin-toggle:hover {
                background: rgba(255, 255, 255, 0.3);
            }

            .word-plugin-toggle.disabled {
                background: #ff6b6b;
            }

            .word-plugin-content {
                background: white;
                padding: 14px;
                border-radius: 0 0 12px 12px;
                box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
                min-width: 200px;
            }

            .word-plugin-setting {
                margin-bottom: 12px;
            }

            .word-plugin-setting:last-child {
                margin-bottom: 0;
            }

            .word-plugin-label {
                display: flex;
                flex-direction: column;
                gap: 6px;
                cursor: pointer;
            }

            .word-plugin-checkbox-label {
                margin-left: 6px;
                color: #333;
            }

            .word-plugin-slider-label {
                color: #666;
                font-size: 13px;
            }

            .word-plugin-slider {
                width: 100%;
                height: 6px;
                border-radius: 3px;
                background: #e0e0e0;
                outline: none;
                -webkit-appearance: none;
            }

            .word-plugin-slider::-webkit-slider-thumb {
                -webkit-appearance: none;
                width: 16px;
                height: 16px;
                border-radius: 50%;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                cursor: pointer;
                box-shadow: 0 2px 6px rgba(102, 126, 234, 0.4);
            }

            .word-plugin-buttons {
                margin-top: 14px;
                padding-top: 14px;
                border-top: 1px solid #eee;
            }

            .word-plugin-btn {
                width: 100%;
                padding: 10px;
                border: none;
                border-radius: 8px;
                cursor: pointer;
                font-size: 14px;
                font-weight: 500;
                transition: all 0.3s ease;
            }

            .word-plugin-btn-secondary {
                background: #f5f5f5;
                color: #333;
            }

            .word-plugin-btn-secondary:hover {
                background: #e8e8e8;
            }

            .word-plugin-favorites-panel {
                position: absolute;
                top: 100%;
                right: 0;
                margin-top: 10px;
                background: white;
                border-radius: 12px;
                box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
                min-width: 280px;
                max-width: 350px;
                max-height: 400px;
                overflow: hidden;
                display: flex;
                flex-direction: column;
            }

            .word-plugin-favorites-header {
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 12px 16px;
                background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
                color: white;
            }

            .word-plugin-favorites-title {
                font-weight: 600;
            }

            .word-plugin-close-btn {
                background: none;
                border: none;
                color: white;
                font-size: 18px;
                cursor: pointer;
                padding: 0;
                width: 24px;
                height: 24px;
                display: flex;
                align-items: center;
                justify-content: center;
                border-radius: 50%;
                transition: background 0.2s;
            }

            .word-plugin-close-btn:hover {
                background: rgba(255, 255, 255, 0.2);
            }

            .word-plugin-favorites-list {
                overflow-y: auto;
                max-height: 320px;
            }

            .word-plugin-favorite-item {
                padding: 12px 16px;
                border-bottom: 1px solid #f0f0f0;
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
            }

            .word-plugin-favorite-item:last-child {
                border-bottom: none;
            }

            .word-plugin-favorite-word {
                font-weight: 600;
                color: #667eea;
                font-size: 15px;
            }

            .word-plugin-favorite-def {
                font-size: 13px;
                color: #666;
                margin-top: 4px;
            }

            .word-plugin-remove-favorite {
                background: none;
                border: none;
                color: #ff6b6b;
                cursor: pointer;
                font-size: 16px;
                padding: 4px;
                opacity: 0.7;
                transition: opacity 0.2s;
            }

            .word-plugin-remove-favorite:hover {
                opacity: 1;
            }

            .word-plugin-favorites-empty {
                padding: 40px 20px;
                text-align: center;
                color: #999;
            }

            .word-plugin-bubble {
                position: fixed;
                z-index: 999998;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                cursor: pointer;
                user-select: none;
                transition: opacity 0.3s ease;
            }

            .word-plugin-bubble-content {
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                color: white;
                padding: 12px 20px;
                border-radius: 12px;
                box-shadow: 0 4px 20px rgba(102, 126, 234, 0.4);
                position: relative;
            }

            .word-plugin-bubble-word {
                font-size: 20px;
                font-weight: 600;
                margin-bottom: 4px;
            }

            .word-plugin-bubble-def {
                font-size: 14px;
                opacity: 0.9;
                display: none;
            }

            .word-plugin-bubble.show-def .word-plugin-bubble-def {
                display: block;
            }

            .word-plugin-bubble.show-def .word-plugin-bubble-word {
                margin-bottom: 8px;
            }

            .word-plugin-bubble-actions {
                display: flex;
                gap: 8px;
                margin-top: 10px;
                padding-top: 10px;
                border-top: 1px solid rgba(255, 255, 255, 0.2);
            }

            .word-plugin-bubble-action {
                background: rgba(255, 255, 255, 0.2);
                border: none;
                border-radius: 6px;
                padding: 6px 12px;
                color: white;
                cursor: pointer;
                font-size: 13px;
                transition: background 0.2s;
            }

            .word-plugin-bubble-action:hover {
                background: rgba(255, 255, 255, 0.3);
            }

            .word-plugin-bubble-action.is-favorite {
                background: rgba(255, 107, 107, 0.4);
            }

            .word-plugin-toast {
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: rgba(0, 0, 0, 0.8);
                color: white;
                padding: 12px 24px;
                border-radius: 8px;
                z-index: 9999999;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 14px;
                animation: word-plugin-fadeIn 0.3s ease;
            }

            @keyframes word-plugin-fadeIn {
                from { opacity: 0; transform: translate(-50%, -50%) scale(0.9); }
                to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
            }
        `;
        document.head.appendChild(style);
    }

    function bindControlPanelEvents() {
        const panel = state.controlPanel;

        const toggleBtn = panel.querySelector('#word-plugin-toggle-btn');
        toggleBtn.addEventListener('click', togglePlugin);

        const autoFadeCheckbox = panel.querySelector('#word-plugin-auto-fade');
        autoFadeCheckbox.addEventListener('change', (e) => {
            const slider = panel.querySelector('#word-plugin-fade-slider');
            slider.disabled = !e.target.checked;
        });

        const fadeSlider = panel.querySelector('#word-plugin-fade-slider');
        fadeSlider.addEventListener('input', (e) => {
            const value = e.target.value;
            CONFIG.autoFadeTime = parseInt(value, 10) * 1000;
            saveSetting(STORAGE_KEYS.AUTO_FADE_TIME, CONFIG.autoFadeTime.toString());
            panel.querySelector('#word-plugin-fade-value').textContent = value;
        });

        const favoritesBtn = panel.querySelector('#word-plugin-favorites-btn');
        favoritesBtn.addEventListener('click', toggleFavoritesPanel);

        const closeFavoritesBtn = panel.querySelector('#word-plugin-close-favorites');
        closeFavoritesBtn.addEventListener('click', () => {
            panel.querySelector('#word-plugin-favorites-panel').style.display = 'none';
        });
    }

    function togglePlugin() {
        state.enabled = !state.enabled;
        saveSetting(STORAGE_KEYS.ENABLED, state.enabled.toString());
        updateToggleButton();
        showToast(state.enabled ? '插件已开启' : '插件已关闭');
    }

    function updateToggleButton() {
        const btn = state.controlPanel.querySelector('#word-plugin-toggle-btn');
        const text = btn.querySelector('.word-plugin-toggle-text');
        if (state.enabled) {
            btn.classList.remove('disabled');
            text.textContent = '开启中';
        } else {
            btn.classList.add('disabled');
            text.textContent = '已关闭';
        }
    }

    function toggleFavoritesPanel() {
        const panel = state.controlPanel.querySelector('#word-plugin-favorites-panel');
        const isVisible = panel.style.display !== 'none';
        panel.style.display = isVisible ? 'none' : 'flex';
        if (!isVisible) {
            renderFavorites();
        }
    }

    function renderFavorites() {
        const list = state.controlPanel.querySelector('#word-plugin-favorites-list');
        const empty = state.controlPanel.querySelector('#word-plugin-favorites-empty');
        
        list.innerHTML = '';
        
        if (state.favorites.length === 0) {
            empty.style.display = 'block';
            list.style.display = 'none';
            return;
        }

        empty.style.display = 'none';
        list.style.display = 'block';

        state.favorites.forEach((item, index) => {
            const div = document.createElement('div');
            div.className = 'word-plugin-favorite-item';
            div.innerHTML = `
                <div>
                    <div class="word-plugin-favorite-word">${item.word}</div>
                    <div class="word-plugin-favorite-def">${item.definition}</div>
                </div>
                <button class="word-plugin-remove-favorite" data-index="${index}" title="移除收藏">✕</button>
            `;
            
            div.querySelector('.word-plugin-remove-favorite').addEventListener('click', () => {
                removeFavorite(index);
            });
            
            list.appendChild(div);
        });
    }

    function addFavorite(word, definition) {
        const exists = state.favorites.some(item => item.word === word);
        if (exists) {
            showToast('该单词已收藏');
            return;
        }

        state.favorites.unshift({ word, definition });
        saveSetting(STORAGE_KEYS.FAVORITES, JSON.stringify(state.favorites));
        updateFavoritesCount();
        showToast('已添加到收藏');
    }

    function removeFavorite(index) {
        state.favorites.splice(index, 1);
        saveSetting(STORAGE_KEYS.FAVORITES, JSON.stringify(state.favorites));
        updateFavoritesCount();
        renderFavorites();
        showToast('已移除收藏');
    }

    function updateFavoritesCount() {
        const countEl = state.controlPanel.querySelector('#word-plugin-favorites-count');
        if (countEl) {
            countEl.textContent = state.favorites.length;
        }
    }

    function showToast(message) {
        const existingToast = document.querySelector('.word-plugin-toast');
        if (existingToast) {
            existingToast.remove();
        }

        const toast = document.createElement('div');
        toast.className = 'word-plugin-toast';
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, 1500);
    }

    function setupEventListeners() {
        document.addEventListener('click', handleClick, true);
    }

    function handleClick(e) {
        if (!state.enabled) return;
        if (state.words.length === 0) return;

        const panel = state.controlPanel;
        if (panel && panel.contains(e.target)) return;

        if (e.target.closest('.word-plugin-bubble')) return;

        e.stopPropagation();
        createBubble(e);
    }

    function createBubble(e) {
        clearCurrentBubble();

        const randomIndex = Math.floor(Math.random() * state.words.length);
        const word = state.words[randomIndex];
        const definition = state.definitions[randomIndex];

        const isFavorite = state.favorites.some(item => item.word === word);

        const bubble = document.createElement('div');
        bubble.className = 'word-plugin-bubble';
        bubble.innerHTML = `
            <div class="word-plugin-bubble-content">
                <div class="word-plugin-bubble-word">${word}</div>
                <div class="word-plugin-bubble-def">${definition}</div>
                <div class="word-plugin-bubble-actions">
                    <button class="word-plugin-bubble-action word-plugin-favorite-btn ${isFavorite ? 'is-favorite' : ''}">
                        ${isFavorite ? '❤️ 已收藏' : '💝 收藏'}
                    </button>
                    <button class="word-plugin-bubble-action word-plugin-close-bubble-btn">✕ 关闭</button>
                </div>
            </div>
        `;

        const offsetX = 20;
        const offsetY = 50;
        const initialX = e.clientX - offsetX;
        const initialY = e.clientY - offsetY;

        const content = bubble.querySelector('.word-plugin-bubble-content');
        document.body.appendChild(bubble);
        const rect = content.getBoundingClientRect();

        const maxX = window.innerWidth - rect.width - 20;
        const maxY = window.innerHeight - rect.height - 20;
        const finalX = Math.max(20, Math.min(initialX, maxX));
        const finalY = Math.max(20, Math.min(initialY, maxY));

        bubble.style.left = finalX + 'px';
        bubble.style.top = finalY + 'px';

        const favoriteBtn = bubble.querySelector('.word-plugin-favorite-btn');
        favoriteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (favoriteBtn.classList.contains('is-favorite')) {
                const index = state.favorites.findIndex(item => item.word === word);
                if (index > -1) {
                    removeFavorite(index);
                    favoriteBtn.classList.remove('is-favorite');
                    favoriteBtn.textContent = '💝 收藏';
                }
            } else {
                addFavorite(word, definition);
                favoriteBtn.classList.add('is-favorite');
                favoriteBtn.textContent = '❤️ 已收藏';
            }
        });

        const closeBtn = bubble.querySelector('.word-plugin-close-bubble-btn');
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            clearCurrentBubble();
        });

        bubble.addEventListener('mouseenter', () => {
            bubble.classList.add('show-def');
            pauseFadeTimeout();
        });

        bubble.addEventListener('mouseleave', () => {
            bubble.classList.remove('show-def');
            resumeFadeTimeout();
        });

        state.currentBubble = bubble;
        setupAutoFade();
    }

    function clearCurrentBubble() {
        if (state.currentBubble) {
            state.currentBubble.style.opacity = '0';
            setTimeout(() => {
                if (state.currentBubble && state.currentBubble.parentNode) {
                    state.currentBubble.remove();
                }
            }, 300);
            state.currentBubble = null;
        }
        clearFadeTimeout();
        state.fadeStartTime = null;
        state.fadeRemainingTime = null;
        state.fadePaused = false;
    }

    function clearFadeTimeout() {
        if (state.fadeTimeout) {
            clearTimeout(state.fadeTimeout);
            state.fadeTimeout = null;
        }
    }

    function pauseFadeTimeout() {
        if (state.fadeTimeout && state.fadeStartTime) {
            const elapsed = Date.now() - state.fadeStartTime;
            state.fadeRemainingTime = Math.max(0, CONFIG.autoFadeTime - elapsed);
            clearFadeTimeout();
            state.fadePaused = true;
        }
    }

    function resumeFadeTimeout() {
        const autoFadeCheckbox = state.controlPanel.querySelector('#word-plugin-auto-fade');
        if (!autoFadeCheckbox || !autoFadeCheckbox.checked) return;

        if (state.fadePaused && state.fadeRemainingTime !== null && state.fadeRemainingTime > 0) {
            clearFadeTimeout();
            state.fadeStartTime = Date.now();
            state.fadePaused = false;

            state.fadeTimeout = setTimeout(() => {
                clearCurrentBubble();
            }, state.fadeRemainingTime);
        } else if (!state.fadeTimeout) {
            setupAutoFade();
        }
    }

    function setupAutoFade() {
        const autoFadeCheckbox = state.controlPanel.querySelector('#word-plugin-auto-fade');
        if (!autoFadeCheckbox || !autoFadeCheckbox.checked) return;

        if (typeof CONFIG.autoFadeTime !== 'number' || 
            isNaN(CONFIG.autoFadeTime) || 
            CONFIG.autoFadeTime < 1000) {
            CONFIG.autoFadeTime = 5000;
        }

        clearFadeTimeout();

        state.fadeStartTime = Date.now();
        state.fadePaused = false;
        state.fadeRemainingTime = null;

        state.fadeTimeout = setTimeout(() => {
            clearCurrentBubble();
        }, CONFIG.autoFadeTime);
    }

    function setupKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            if (e.altKey && e.key === 'w') {
                e.preventDefault();
                togglePlugin();
            }

            if (e.altKey && e.key === 'f') {
                e.preventDefault();
                toggleFavoritesPanel();
            }

            if (e.key === 'Escape') {
                clearCurrentBubble();
                const favoritesPanel = state.controlPanel.querySelector('#word-plugin-favorites-panel');
                if (favoritesPanel.style.display !== 'none') {
                    favoritesPanel.style.display = 'none';
                }
            }
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();
