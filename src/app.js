(function () {
  'use strict';

  var STORAGE_KEY = 'mytv.sources.v2';
  var LEGACY_STORAGE_KEY = 'mytv.sources.v1';
  var PROGRESS_KEY = 'mytv.progress.v1';
  var INITIAL_DATA_MARKER_KEY = 'mytv.initial-data-version.v1';
  var WATCH_HISTORY_KEY = 'mytv.watch-history.v1';
  var ENCRYPTED_TYPES_KEY = 'mytv.encrypted-types.v1';
  var ENCRYPTED_TYPES_VISIBLE_KEY = 'mytv.encrypted-types-visible.v1';
  var ENCRYPTED_TYPES_VISIBLE_KEY = 'mytv.encrypted-types-visible.v1';
  var LEGACY_HISTORY_HIDDEN_TYPES_KEY = 'mytv.history-hidden-types.v1';
  var SOURCE_COUNTS_KEY = 'mytv.source-counts.v1';
  var PROXY_CONFIG_KEY = 'mytv.proxy-config.v1';
  var THEME_KEY = 'mytv.theme.v1';
  var LIBRARY_CACHE_LIMIT = 20;
  var LIBRARY_PAGE_SIZE = 40;
  var WATCH_HISTORY_LIMIT = 50;
  var PLAYBACK_PROGRESS_LIMIT = 50;
  var webDeployment = !window.tizen && new URLSearchParams(window.location.search).get('web') === '1';
  var libraryCache = {};
  var HOME_KEY = 'mytv.home.v1';
  var ADULT_PASSWORD = '65535';
  var encryptedUnlocked = false;
  var adultPending = null;
  var adultEntry = '';
  var FETCH_TIMEOUT_MS = 15000;
  var PROXY_LOAD_FAILURE_MESSAGE = '片源加载失败，请重试！\n注：如已多次重试依然加载失败，请检查转发服务器是否开启或检查网络。';
  var LAN_GATEWAY = 'http://192.168.1.100:8765';
  var MAX_SUBSCRIPTION_BYTES = 1500000;
  var HEAVY_KEYS = { jar: true, spider: true, config: true, ext: true, doh: true };

  var $ = function (selector, root) { return (root || document).querySelector(selector); };
  var $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };

  function detectFlexGapSupport() {
    var probe = document.createElement('div');
    var first = document.createElement('div');
    var second = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-10000px;top:-10000px;display:flex;flex-direction:column;row-gap:1px;visibility:hidden;';
    first.style.cssText = 'height:1px;';
    second.style.cssText = 'height:1px;';
    probe.appendChild(first);
    probe.appendChild(second);
    document.documentElement.appendChild(probe);
    var supported = probe.scrollHeight === 3;
    probe.parentNode.removeChild(probe);
    document.documentElement.classList.toggle('no-flex-gap', !supported);
  }

  detectFlexGapSupport();

  function fitCanvasToViewport() {
    var canvas = $('#tv-canvas');
    if (!canvas) return;
    var pcPreview = !window.tizen && (webDeployment || new URLSearchParams(window.location.search).get('pc') === '1');
    canvas.classList.toggle('pc-preview', pcPreview);
    if (pcPreview) {
      canvas.style.left = '0';
      canvas.style.top = '0';
      canvas.style.transform = 'none';
      canvas.dataset.scale = '1';
      return;
    }
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.transform = 'none';
    canvas.dataset.scale = '1';
  }

  window.addEventListener('resize', fitCanvasToViewport);
  fitCanvasToViewport();

  var sources = [];
  var sourceCounts = {};
  var sourceCountLoading = false;
  var importMode = 'url';
  var editingSourceId = '';
  var importing = false;
  var importAbort = null;
  var refreshingId = null;
  var refreshAbort = null;
  var actionState = null;
  var focusTarget = { zone: 'page', key: 'add' };
  var focusBeforeModal = null;
  var pendingRemovalId = null;
  var toastTimer = 0;
  var exitArmedUntil = 0;
  var exitConfirmAfter = 0;
  var exitHintTimer = 0;
  var exitAction = '';
  var backHeld = false;
  var backReleaseTimer = 0;
  var stack = [{ name: 'sources' }];
  var browseAbort = null;
  var progressTimer = 0;
  var controlsTimer = 0;
  var playerWallClockTimer = 0;
  var startupSplashTimer = 0;
  var startupSplashDeadline = 0;
  var startupSplashSkipAfter = 0;
  var startupSplashActive = false;
  var SEEK_STEP_MS = 10000;
  var SEEK_HOLD_MS = 60000;
  var SEEK_HOLD_EVERY_MS = 400;
  var playerBusy = '';
  var playerPercent = -1;
  var playerMessage = '';
  var playerMessageDetail = '';
  var playerPaused = true;
  var playbackGeneration = 0;
  var nextEpisodeTimer = 0;
  var nextEpisodeIndex = -1;
  var episodePickerWasPlaying = false;
  var episodePickerLineIndex = -1;
  var nextEpisodeSeconds = 0;
  var seekDown = '';
  var seekTimer = 0;
  var seekTarget = -1;
  var seekNeedsApply = false;
  var seekInFlight = false;
  var seekSent = -1;
  var seekAttemptAt = 0;
  var seekOrigin = -1;
  var progressRows = [];
  var watchHistory = [];
  var encryptedTypes = [];
  var showEncryptedTypes = true;
  var proxyConfig = null;
  var proxyEditorId = '';
  var proxyFocusBeforeModal = null;
  var appTheme = 'day';
  var POSTER_COLUMNS = 7;
  var MEDIA_KEYS = ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaFastForward', 'MediaRewind'];
  var CONNECTED_SOURCES = [
    { api: 'http://caiji.dyttzyapi.com/api.php/provide/vod', flag: 'mytv.connected.caiji.dyttzyapi', name: '电影天堂' },
    { api: 'http://ffzy5.tv/api.php/provide/vod', flag: 'mytv.connected.ffzy5.tv', name: 'ffzy5.tv' }
  ];

  var elements = {};

  function text(value) {
    return String(value == null ? '' : value);
  }

  function finishStartupSplash() {
    if (!startupSplashActive) return;
    startupSplashActive = false;
    if (startupSplashTimer) window.clearInterval(startupSplashTimer);
    startupSplashTimer = 0;
    var progressFill = $('#startup-progress-fill');
    if (progressFill) progressFill.style.width = '100%';
    var splash = $('#startup-splash');
    if (splash) splash.hidden = true;
  }

  function startStartupSplash() {
    var splash = $('#startup-splash');
    var countdown = $('#startup-countdown');
    if (!splash || !countdown) return;
    startupSplashActive = true;
    startupSplashDeadline = Date.now() + 10000;
    startupSplashSkipAfter = Date.now() + 1200;
    var update = function () {
      var milliseconds = Math.max(0, startupSplashDeadline - Date.now());
      var remaining = Math.ceil(milliseconds / 1000);
      countdown.textContent = remaining ? remaining + ' 秒后进入' : '正在进入…';
      var progressFill = $('#startup-progress-fill');
      if (progressFill) progressFill.style.width = Math.round((10000 - milliseconds) / 100) + '%';
      if (!remaining) finishStartupSplash();
    };
    update();
    startupSplashTimer = window.setInterval(update, 200);
  }

  function safeFail(message) {
    var error = new Error(message);
    error.isSafeMessage = true;
    return error;
  }

  function splitMessageNote(message) {
    var value = String(message || '');
    var marker = value.indexOf('\n注：');
    if (marker === -1) return { main: value, note: '' };
    return { main: value.slice(0, marker), note: value.slice(marker + 1) };
  }

  function safeHostname(value) {
    try { return new URL(value).hostname; } catch (error) { return ''; }
  }

  function applyTheme(theme) {
    appTheme = window.MyTvLegacy && window.MyTvLegacy.isLegacy
      ? 'day'
      : (theme === 'night' ? 'night' : 'day');
    document.documentElement.setAttribute('data-theme', appTheme);
    document.documentElement.style.colorScheme = appTheme === 'night' ? 'dark' : 'light';
    $$('[data-theme-choice]').forEach(function (button) {
      var selected = button.dataset.themeChoice === appTheme;
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    var toggle = $('#toggle-theme');
    if (toggle) {
      var nightIcon = $('#theme-icon-night');
      var dayIcon = $('#theme-icon-day');
      if (appTheme === 'night') nightIcon.removeAttribute('hidden');
      else nightIcon.setAttribute('hidden', '');
      if (appTheme === 'day') dayIcon.removeAttribute('hidden');
      else dayIcon.setAttribute('hidden', '');
      nightIcon.style.display = appTheme === 'night' ? 'block' : 'none';
      dayIcon.style.display = appTheme === 'day' ? 'block' : 'none';
      toggle.setAttribute('aria-label', appTheme === 'day' ? '切换到夜晚外观' : '切换到白天外观');
    }
  }

  function loadTheme() {
    try { return localStorage.getItem(THEME_KEY) === 'night' ? 'night' : 'day'; }
    catch (error) { return 'day'; }
  }

  function chooseTheme(event) {
    var theme = event.currentTarget.dataset.themeChoice === 'night' ? 'night' : 'day';
    applyTheme(theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (error) { showToast('主题设置保存失败'); }
  }

  function toggleTheme() {
    var theme = appTheme === 'day' ? 'night' : 'day';
    applyTheme(theme);
    try { localStorage.setItem(THEME_KEY, theme); } catch (error) { showToast('主题设置保存失败'); }
  }

  function isTextEntry(element) {
    if (!element) return false;
    var tag = element.tagName;
    return tag === 'TEXTAREA' || (tag === 'INPUT' && ['button', 'submit', 'checkbox', 'radio'].indexOf(element.type) === -1);
  }

  function configSites(config) {
    if (config && Array.isArray(config.sites)) return config.sites;
    if (config && config.data && Array.isArray(config.data.sites)) return config.data.sites;
    return null;
  }

  function slimSite(site) {
    var api = '';
    var key = '';
    var name = '';
    var type = null;
    if (site && typeof site === 'object') {
      api = text(site.api).trim().slice(0, 500);
      key = text(site.key).trim().slice(0, 120);
      name = text(site.name || site.key || '未命名站点').trim().slice(0, 80);
      if (site.type !== undefined && site.type !== null && site.type !== '') {
        var numeric = Number(site.type);
        if (Number.isFinite(numeric)) type = numeric;
      }
    }
    return { key: key, name: name, type: type, api: api };
  }

  function sourceFormat(sites) {
    var types = sites.map(function (site) { return site.type; });
    var all = function (type) {
      return sites.length > 0 && types.every(function (value) { return value === type; });
    };
    if (all(0)) return 'CMS JSON';
    if (all(1)) return 'CMS XML';
    if (sites.length > 0 && types.every(function (value) { return value === 0 || value === 1; })) return 'CMS';
    return 'TVBox JSON';
  }

  function pickStoredName(name, url) {
    var raw = text(name).trim();
    if (raw && !/^https?:\/\//i.test(raw)) return raw.slice(0, 60);
    return (safeHostname(url) || 'TVBox 订阅').slice(0, 60);
  }

  function asSource(item) {
    if (!item || !item.id) return null;
    var rawSites = Array.isArray(item.sites) ? item.sites : configSites(item.config);
    if (!rawSites) return null;
    var sites = rawSites.map(slimSite).filter(function (site) {
      return site.name || site.key || site.api;
    });
    if (!sites.length) return null;
    var url = text(item.url).trim().slice(0, 2000);
    var now = new Date().toISOString();
    return {
      id: String(item.id),
      name: pickStoredName(item.name, url),
      url: url,
      format: sourceFormat(sites),
      sites: sites,
      enabled: item.enabled !== false,
      useProxy: typeof item.useProxy === 'boolean' ? item.useProxy : (proxyConfig ? proxyConfig.enabled !== false : true),
      createdAt: item.createdAt || now,
      updatedAt: item.updatedAt || now
    };
  }

  function hasHeavyFields(value) {
    if (!value || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(hasHeavyFields);
    var key;
    for (key in value) {
      if (Object.prototype.hasOwnProperty.call(HEAVY_KEYS, key)) return true;
      if (value[key] && typeof value[key] === 'object' && hasHeavyFields(value[key])) return true;
    }
    return false;
  }

  var storage = {
    load: function () {
      try {
        var current = localStorage.getItem(STORAGE_KEY);
        if (current) {
          var parsed = JSON.parse(current);
          var slim = Array.isArray(parsed) ? parsed.map(asSource).filter(Boolean) : [];
          var needsProxyMigration = Array.isArray(parsed) && parsed.some(function (item) { return item && typeof item.useProxy !== 'boolean'; });
          if (hasHeavyFields(parsed) || needsProxyMigration) {
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(slim)); } catch (error) { /* Keep the readable copy in memory. */ }
          }
          return slim;
        }
        var legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!legacy) return [];
        var parsedLegacy = JSON.parse(legacy);
        var migrated = Array.isArray(parsedLegacy) ? parsedLegacy.map(asSource).filter(Boolean) : [];
        if (storage.save(migrated)) {
          try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch (error) { /* v2 is already written. */ }
        }
        return migrated;
      } catch (error) {
        return [];
      }
    },
    save: function (next) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return true;
      } catch (error) {
        return false;
      }
    }
  };

  function loadProgress() {
    try {
      var raw = localStorage.getItem(PROGRESS_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (row) {
        return row && typeof row.key === 'string' && row.key && isFinite(row.positionMs) && row.positionMs >= 0;
      }).slice(0, PLAYBACK_PROGRESS_LIMIT);
    } catch (error) {
      return [];
    }
  }

  function saveProgress(rows) {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(rows));
    } catch (error) {
      return false;
    }
    progressRows = rows;
    return true;
  }

  function loadWatchHistory() {
    try {
      var raw = localStorage.getItem(WATCH_HISTORY_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      var safeRows = parsed.filter(function (row) {
        return row && row.sourceId && row.vodId != null && row.name && isFinite(row.watchedAt) && !row.protectedContent && !isEncryptedType(row.typeName);
      }).slice(0, WATCH_HISTORY_LIMIT);
      if (safeRows.length !== parsed.length) {
        try { localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(safeRows)); } catch (error) { /* Sensitive entries stay hidden for this session. */ }
      }
      return safeRows;
    } catch (error) {
      return [];
    }
  }

  function loadEncryptedTypes() {
    try {
      var raw = localStorage.getItem(ENCRYPTED_TYPES_KEY) || localStorage.getItem(LEGACY_HISTORY_HIDDEN_TYPES_KEY) || '[]';
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(function (name) { return String(name || '').trim(); }).filter(function (name) {
        return Boolean(name);
      });
    } catch (error) {
      return [];
    }
  }

  function loadEncryptedTypesVisibility() {
    try { return localStorage.getItem(ENCRYPTED_TYPES_VISIBLE_KEY) !== 'false'; }
    catch (error) { return true; }
  }

  function paintEncryptedTypesVisibility() {
    var toggle = $('#encrypted-types-visibility');
    if (!toggle) return;
    toggle.setAttribute('aria-checked', showEncryptedTypes ? 'true' : 'false');
    toggle.classList.toggle('is-on', showEncryptedTypes);
    var label = $('#encrypted-types-visibility-label');
    if (label) label.textContent = showEncryptedTypes ? '显示' : '隐藏';
    var control = $('.encrypted-visibility-control');
    if (control) control.classList.toggle('is-visible', showEncryptedTypes);
  }

  function requestEncryptedTypesVisibilityToggle() {
    openPasswordGate({ kind: 'toggle-encrypted-types-visibility' }, '验证密码');
  }

  function applyEncryptedTypesVisibilityToggle() {
    var next = !showEncryptedTypes;
    try { localStorage.setItem(ENCRYPTED_TYPES_VISIBLE_KEY, next ? 'true' : 'false'); }
    catch (error) { showToast('设置未能保存到本机'); return; }
    showEncryptedTypes = next;
    encryptedUnlocked = false;
    paintEncryptedTypesVisibility();
    if (!showEncryptedTypes) {
      stack.forEach(function (page) {
        if (!page || page.name !== 'library' || !encryptedClass(page, page.typeId)) return;
        page.typeId = '';
        page.parentId = '';
        page.focus = 'type:latest';
        page.items = [];
        page.pageNo = 1;
        page.pageCount = 1;
        page.total = 0;
        page.loading = true;
        page.loadingMore = false;
        page.moreError = '';
        page.error = '';
      });
    }
    showToast(showEncryptedTypes ? '已显示加密版块' : '已隐藏加密版块');
  }

  function isEncryptedType(typeName) {
    var name = String(typeName || '').trim();
    return encryptedTypes.indexOf(name) !== -1;
  }

  function applyEncryptedTypes() {
    var input = $('#encrypted-types');
    var names = String(input.value || '').split(/[,，、\n]+/).map(function (name) { return name.trim(); }).filter(Boolean);
    var next = names.filter(function (name, index) {
      return names.indexOf(name) === index;
    });
    try {
      localStorage.setItem(ENCRYPTED_TYPES_KEY, JSON.stringify(next));
      localStorage.removeItem(LEGACY_HISTORY_HIDDEN_TYPES_KEY);
    } catch (error) {
      showToast('配置未能保存到本机');
      return;
    }
    encryptedTypes = next;
    encryptedUnlocked = false;
    var safeRows = watchHistory.filter(function (row) { return !isEncryptedType(row.typeName); });
    if (safeRows.length !== watchHistory.length) saveWatchHistory(safeRows);
    input.value = next.join('、');
    stack.forEach(function (page) {
      if (!page || page.name !== 'library' || (!page.query && !encryptedClass(page, page.typeId))) return;
      page.items = [];
      page.pageNo = 1;
      page.pageCount = 1;
      page.total = 0;
      page.loading = true;
      page.loadingMore = false;
      page.error = '';
      page.moreError = '';
      page.pendingColumn = null;
    });
    showToast('已保存加密版块配置');
  }

  function saveWatchHistory(rows) {
    var next = rows.slice(0, WATCH_HISTORY_LIMIT);
    try {
      localStorage.setItem(WATCH_HISTORY_KEY, JSON.stringify(next));
    } catch (error) {
      watchHistory = next;
      return false;
    }
    watchHistory = next;
    return true;
  }

  function loadSourceCounts() {
    try {
      var parsed = JSON.parse(localStorage.getItem(SOURCE_COUNTS_KEY) || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      Object.keys(parsed).forEach(function (id) {
        var entry = parsed[id];
        if (!entry || typeof entry !== 'object') { delete parsed[id]; return; }
        var hasCount = entry.count !== null && entry.count !== undefined && isFinite(entry.count);
        var platform = entry.refreshPlatform === 'tv' || entry.refreshPlatform === 'preview' ? entry.refreshPlatform : '';
        var status = platform && (entry.refreshStatus === 'success' || entry.refreshStatus === 'failed') ? entry.refreshStatus : '';
        if (!hasCount && !status) { delete parsed[id]; return; }
        parsed[id] = {
          count: hasCount ? Number(entry.count) : null,
          updatedAt: Number(entry.updatedAt) || 0,
          refreshStatus: status,
          refreshPlatform: platform,
          refreshMode: entry.refreshMode === 'proxy' ? 'proxy' : (entry.refreshMode === 'direct' ? 'direct' : ''),
          durationMs: entry.durationMs !== null && entry.durationMs !== undefined && isFinite(entry.durationMs) && entry.durationMs >= 0 ? Number(entry.durationMs) : null
        };
      });
      return parsed;
    } catch (error) {
      return {};
    }
  }

  function saveSourceCounts() {
    try {
      localStorage.setItem(SOURCE_COUNTS_KEY, JSON.stringify(sourceCounts));
      return true;
    } catch (error) {
      return false;
    }
  }

  function recordWatch(detailPage, line, episode) {
    var media = detailPage.media;
    if (detailPage.protectedContent || isEncryptedType(media.typeName)) return;
    var row = {
      sourceId: detailPage.sourceId,
      sourceName: (findSource(detailPage.sourceId) || {}).name || '',
      vodId: detailPage.vodId,
      name: media.name,
      typeName: media.typeName || '',
      year: media.year || '',
      area: media.area || '',
      pic: media.pic || '',
      lineName: line.name || '',
      episodeName: episode.name || '',
      watchedAt: Date.now()
    };
    var key = String(row.sourceId) + '|' + String(row.vodId);
    var next = [row].concat(watchHistory.filter(function (item) {
      return String(item.sourceId) + '|' + String(item.vodId) !== key;
    }));
    if (!saveWatchHistory(next)) showToast('观看记录暂时无法保存到本机');
  }

  function progressIdentity(sourceId, vodId, lineName, episodeName) {
    return [String(sourceId || ''), String(vodId || ''), String(lineName || ''), String(episodeName || '')].join('\u0001');
  }

  // Keep a resume point only after the opening has passed, and drop it near the end.
  function rememberPosition(key, positionMs, durationMs) {
    if (!key) return;
    var position = Math.round(positionMs || 0);
    var duration = Math.round(durationMs || 0);
    if (position < 0) position = 0;
    var keep = position >= 15000 && !(duration > 0 && position > duration - 20000);
    var next = progressRows.filter(function (item) { return item.key !== key; });
    if (keep) next.unshift({ key: key, positionMs: position, durationMs: duration, updatedAt: Date.now() });
    if (next.length > PLAYBACK_PROGRESS_LIMIT) next = next.slice(0, PLAYBACK_PROGRESS_LIMIT);
    saveProgress(next);
  }

  function rememberedPosition(key) {
    var row = null;
    progressRows.forEach(function (item) {
      if (item.key === key) row = item;
    });
    if (!row) return 0;
    var position = Math.round(row.positionMs);
    var duration = Math.round(row.durationMs || 0);
    if (position < 15000) return 0;
    if (duration > 0 && position > duration - 20000) return 0;
    return position;
  }

  function commit(next) {
    if (!storage.save(next)) {
      sources = storage.load();
      render();
      return false;
    }
    sources = next;
    return true;
  }

  function normalizeConfig(parsed) {
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw safeFail('配置内容必须是 JSON 对象。');
    }
    var sites = configSites(parsed);
    if (!sites || !sites.length) {
      throw safeFail('没有找到站点列表。当前版本需要包含 sites 数组的 TVBox 配置。');
    }
    var clean = sites.map(slimSite).filter(function (site) {
      return site.name || site.key || site.api;
    });
    if (!clean.length) throw safeFail('站点列表中没有可识别的站点。');
    var title = '';
    if (typeof parsed.name === 'string') title = parsed.name;
    else if (typeof parsed.title === 'string') title = parsed.title;
    return { sites: clean, name: title };
  }

  function makeSource(config, options) {
    var now = new Date().toISOString();
    var hostname = options.hostname || safeHostname(options.url || '');
    var explicit = text(options.name).trim();
    var name = explicit || pickStoredName(config.name, options.url || '');
    if (!explicit && !config.name) name = hostname || 'TVBox 订阅';
    return {
      id: 'src-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      name: name.slice(0, 60),
      url: text(options.url || '').trim(),
      format: sourceFormat(config.sites),
      sites: config.sites,
      enabled: true,
      useProxy: false,
      createdAt: now,
      updatedAt: now
    };
  }

  function currentPage() {
    return stack[stack.length - 1];
  }

  function isCmsSource(source) {
    return cmsApi(source) !== '';
  }

  function cmsApi(source) {
    var site = (source && source.sites || []).filter(function (item) {
      return Number(item.type) === 0 && item.api;
    })[0];
    return site ? site.api : '';
  }

  function makeCmsSource(url, explicitName) {
    var now = new Date().toISOString();
    var base = window.MyTvCms.baseUrl(url);
    var host = safeHostname(base);
    var name = text(explicitName).trim();
    if (!name) name = host === 'caiji.dyttzyapi.com' ? '电影天堂' : (host || 'CMS 订阅');
    return {
      id: 'src-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
      name: name.slice(0, 60),
      url: base,
      format: 'CMS JSON',
      sites: [{ key: host || 'cms', name: name.slice(0, 80), type: 0, api: base }],
      enabled: true,
      useProxy: false,
      createdAt: now,
      updatedAt: now
    };
  }

  function sourceFromDocument(raw, url, explicitName) {
    var parsed;
    try { parsed = JSON.parse(raw); } catch (error) { throw safeFail('服务器返回的内容不是有效 JSON。'); }
    if (window.MyTvCms && MyTvCms.isPayload(parsed)) return makeCmsSource(url, explicitName);
    return makeSource(normalizeConfig(parsed), { name: explicitName, url: url, hostname: safeHostname(url) });
  }

  function displayHost(source) {
    if (!source.url) return '由 JSON 粘贴导入';
    return safeHostname(source.url) || '订阅链接';
  }

  function summaryText() {
    if (!sources.length) return '还没有订阅。添加你自己的 TVBox / CMS 订阅。';
    var enabled = sources.filter(function (source) { return source.enabled; }).length;
    return sources.length + ' 个订阅，' + enabled + ' 个已启用。上下键选择，确认键打开操作。';
  }

  function render() {
    if (!elements.list || currentPage().name !== 'sources') return;
    var list = elements.list;
    list.innerHTML = '';
    elements.summary.textContent = summaryText();
    var hasSources = sources.length > 0;
    elements.empty.hidden = hasSources;
    list.hidden = !hasSources;

    var currentHome = homeSource();
    var homeId = currentHome ? currentHome.id : '';
    sources.forEach(function (source) {
      var open = actionState && actionState.id === source.id;
      var isDefault = source.id === homeId;
      var row = document.createElement('article');
      row.className = 'source-row' + (open ? ' actions-open' : '');
      row.dataset.sourceId = source.id;
      row.dataset.focusable = '';
      row.dataset.zone = 'list';
      row.tabIndex = -1;
      row.setAttribute('role', 'listitem');
      row.setAttribute('aria-expanded', open ? 'true' : 'false');
      row.setAttribute('aria-label', source.name + '，' + source.format + '，' + source.sites.length + ' 个站点，' + (source.enabled ? '已启用' : '已停用') + (source.useProxy ? '，使用转发' : '，直连') + (isDefault ? '，默认主页' : ''));

      var line = document.createElement('div');
      line.className = 'source-line';
      var identity = document.createElement('div');
      identity.className = 'source-identity';
      var name = document.createElement('div');
      name.className = 'source-name';
      var nameText = document.createElement('span');
      nameText.className = 'source-name-text';
      nameText.textContent = source.name;
      name.appendChild(nameText);
      if (isDefault) {
        var mark = document.createElement('span');
        mark.className = 'default-mark';
        mark.textContent = '默认';
        name.appendChild(mark);
      }
      var host = document.createElement('div');
      host.className = 'source-host';
      host.textContent = displayHost(source);
      identity.appendChild(name);
      identity.appendChild(host);

      var facts = document.createElement('div');
      facts.className = 'source-facts';
      var format = document.createElement('span');
      format.className = 'format-badge';
      format.textContent = source.format || 'TVBox JSON';
      var count = document.createElement('span');
      count.className = 'site-count';
      count.textContent = source.sites.length + ' 个站点';
      var proxyMode = document.createElement('span');
      proxyMode.className = 'source-proxy-mode' + (source.useProxy ? ' is-proxy' : '');
      proxyMode.textContent = source.useProxy ? '转发' : '直连';
      proxyMode.title = source.useProxy ? '该片源通过转发服务器读取' : '该片源直接连接来源服务器';
      var status = document.createElement('span');
      status.className = 'status-badge' + (source.enabled ? '' : ' disabled');
      var dot = document.createElement('i');
      dot.className = 'status-dot';
      dot.setAttribute('aria-hidden', 'true');
      status.appendChild(dot);
      status.appendChild(document.createTextNode(source.enabled ? '已启用' : '已停用'));
      facts.appendChild(format);
      facts.appendChild(count);
      facts.appendChild(proxyMode);
      facts.appendChild(status);
      line.appendChild(identity);
      line.appendChild(facts);

      var actions = document.createElement('div');
      actions.className = 'row-actions';
      actions.hidden = !open;
      var actionItems = [];
      if (isCmsSource(source)) actionItems.push({ label: '浏览', action: 'browse' });
      if (isCmsSource(source) && source.enabled && !isDefault) actionItems.push({ label: '设为默认', action: 'default' });
      actionItems.push({ label: source.useProxy ? '切换为直连' : '切换为转发', action: 'proxy' });
      actionItems.push({ label: source.enabled ? '停用' : '启用', action: 'toggle' });
      actionItems.push({ label: refreshingId === source.id ? '正在更新' : '更新订阅', action: 'refresh' });
      actionItems.push({ label: '编辑', action: 'edit' });
      actionItems.push({ label: '删除', action: 'delete', danger: true });
      actionItems.forEach(function (item, index) {
        item.index = index;
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'row-action' + (item.danger ? ' delete' : '');
        button.dataset.focusable = '';
        button.dataset.zone = 'actions';
        button.dataset.actionIndex = String(item.index);
        button.dataset.action = item.action;
        if (item.action === 'edit') {
          var editIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          editIcon.setAttribute('viewBox', '0 0 24 24');
          editIcon.setAttribute('aria-hidden', 'true');
          editIcon.classList.add('button-icon');
          var editPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          editPath.setAttribute('d', 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z');
          editIcon.appendChild(editPath);
          button.appendChild(editIcon);
          var editLabel = document.createElement('span');
          editLabel.textContent = item.label;
          button.appendChild(editLabel);
        } else button.textContent = item.label;
        button.setAttribute('aria-label', item.label + ' ' + source.name);
        button.addEventListener('click', function () { runAction(source.id, item.action); });
        actions.appendChild(button);
      });

      row.appendChild(line);
      row.appendChild(actions);
      row.addEventListener('click', function (event) {
        if (event.target.closest('.row-action')) return;
        openActions(source.id, 0);
      });
      list.appendChild(row);
    });

    restoreFocus();
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { elements.toast.classList.remove('show'); }, 2800);
  }

  function setMessage(message, isError) {
    var parts = splitMessageNote(message);
    elements.message.innerHTML = '';
    elements.message.appendChild(document.createTextNode(parts.main));
    if (parts.note) {
      var note = document.createElement('span');
      note.className = 'form-message-note';
      note.textContent = parts.note;
      elements.message.appendChild(note);
    }
    elements.message.classList.toggle('error', Boolean(isError));
    elements.message.hidden = !message;
  }

  function setBusy(busy) {
    importing = busy;
    elements.submitLabel.textContent = busy ? '正在读取…' : '读取并添加';
    elements.submit.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function applyInitialData() {
    var seed = window.MYTV_INITIAL_DATA;
    if (!seed || !seed.version || !seed.data || typeof seed.data !== 'object') return;
    try {
      if (localStorage.getItem(INITIAL_DATA_MARKER_KEY) === String(seed.version)) return;
      Object.keys(localStorage).forEach(function (key) {
        if (key.indexOf('mytv.') === 0) localStorage.removeItem(key);
      });
      Object.keys(seed.data).forEach(function (key) {
        var value = seed.data[key];
        if (key.indexOf('mytv.') === 0 && typeof value === 'string') localStorage.setItem(key, value);
      });
      localStorage.setItem(INITIAL_DATA_MARKER_KEY, String(seed.version));
    } catch (error) { /* The app falls back to fresh defaults if seeding is unavailable. */ }
  }

  function visibleFocusables(root) {
    return $$('[data-focusable]', root).filter(function (element) {
      if (element.disabled || element.closest('[hidden]')) return false;
      var rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  function scrollIntoContainer(element) {
    var canvas = $('#tv-canvas');
    var scale = canvas ? Number(canvas.dataset.scale) || 1 : 1;
    var margin = 16 * scale;
      [element.closest('.source-list'), element.closest('.poster-grid'), element.closest('.history-list'), element.closest('.settings-content'), element.closest('.proxy-server-list'), element.closest('.picker-list'), element.closest('.chip-row'), element.closest('.episode-list'), element.closest('.player-episode-list'), element.closest('.player-line-list'), element.closest('.modal'), element.closest('.confirm-dialog')].forEach(function (container) {
      if (!container) return;
      var elementRect = element.getBoundingClientRect();
      var containerRect = container.getBoundingClientRect();
      if (elementRect.top < containerRect.top) container.scrollTop -= (containerRect.top - elementRect.top + margin) / scale;
      else if (elementRect.bottom > containerRect.bottom) container.scrollTop += (elementRect.bottom - containerRect.bottom + margin) / scale;
      if (elementRect.left < containerRect.left) container.scrollLeft -= (containerRect.left - elementRect.left + margin) / scale;
      else if (elementRect.right > containerRect.right) container.scrollLeft += (elementRect.right - containerRect.right + margin) / scale;
    });
  }

  function markFocused(element) {
    $$('.focused').forEach(function (node) { node.classList.remove('focused'); });
    if (!element) return;
    element.classList.add('focused');
    var row = element.closest('.source-row');
    if (row) row.classList.add('focused');
  }

  function focusElement(element) {
    if (!element) return;
    markFocused(element);
    element.focus({ preventScroll: true });
    var row = element.closest('.source-row');
    scrollIntoContainer(row || element);
    if (element.classList.contains('poster-card')) {
      var page = currentPage();
      if (page && page.name === 'library') page.lastFocusedCardIndex = $$('#library-list .poster-card').indexOf(element);
      scheduleMore();
    }
  }

  function rowById(id) {
    return $('.source-row[data-source-id="' + CSS.escape(id) + '"]');
  }

  function restoreFocus() {
    if (!elements.deleteModal.hidden) {
      if (!elements.deleteModal.contains(document.activeElement)) focusElement($('#keep-source'));
      return;
    }
    if (!elements.modal.hidden) return;
    if (actionState) {
      var row = rowById(actionState.id);
      var buttons = row ? $$('.row-action', row) : [];
      focusElement(buttons[actionState.index] || buttons[0] || row);
      return;
    }
    if (focusTarget.key && focusTarget.key.indexOf('row:') === 0) {
      var remembered = rowById(focusTarget.key.slice(4));
      if (remembered) { focusElement(remembered); return; }
    }
    if (focusTarget.key === 'empty' && !elements.empty.hidden) {
      focusElement($('#empty-add'));
      return;
    }
    focusElement($('#open-add'));
  }

  function pageEntries() {
    var entries = [];
    if (isShown($('#open-add'))) entries.push($('#open-add'));
    if (!sources.length && isShown($('#empty-add'))) entries.push($('#empty-add'));
    $$('#source-list .source-row').forEach(function (row) {
      if (isShown(row)) entries.push(row);
    });
    return entries;
  }

  function isShown(element) {
    return Boolean(element) && !element.disabled && !element.closest('[hidden]') && element.getBoundingClientRect().width > 0;
  }

  function rememberEntry(element) {
    if (!element) return;
    if (element.classList.contains('source-row')) focusTarget = { zone: 'page', key: 'row:' + element.dataset.sourceId };
    else if (element.id === 'empty-add') focusTarget = { zone: 'page', key: 'empty' };
    else focusTarget = { zone: 'page', key: 'add' };
  }

  function moveWithin(items, delta) {
    if (!items.length) return;
    var index = items.indexOf(document.activeElement);
    if (index === -1) index = delta < 0 ? items.length - 1 : 0;
    else index = Math.max(0, Math.min(items.length - 1, index + delta));
    return items[index];
  }

  function openActions(id, index) {
    actionState = { id: id, index: index || 0 };
    focusTarget = { zone: 'actions', id: id, index: actionState.index };
    render();
  }

  function closeActions() {
    if (!actionState) return;
    focusTarget = { zone: 'page', key: 'row:' + actionState.id };
    actionState = null;
    render();
  }

  function moveFocus(key) {
    if (elements.proxyEditor && !elements.proxyEditor.hidden) {
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        var editorItems = visibleFocusables(elements.proxyEditor);
        focusElement(moveWithin(editorItems, key === 'ArrowDown' ? 1 : -1));
      }
      return;
    }
    if (elements.proxyManager && !elements.proxyManager.hidden) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        var activeProxyRow = document.activeElement.closest('.proxy-server-row');
        if (activeProxyRow) {
          var rowButtons = visibleFocusables(activeProxyRow);
          focusElement(moveWithin(rowButtons, key === 'ArrowRight' ? 1 : -1));
        }
        return;
      }
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        var proxyItems = visibleFocusables(elements.proxyManager);
        focusElement(moveWithin(proxyItems, key === 'ArrowDown' ? 1 : -1));
      }
      return;
    }
    if (elements.adultModal && !elements.adultModal.hidden) {
      moveAdultPad(key);
      return;
    }
    if (elements.sourcePicker && !elements.sourcePicker.hidden) {
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        var choices = $$('#source-picker [data-focusable]');
        focusElement(moveWithin(choices, key === 'ArrowDown' ? 1 : -1));
      }
      return;
    }
    if (!elements.deleteModal.hidden) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        var choice = moveWithin([$('#keep-source'), $('#confirm-delete')], key === 'ArrowRight' ? 1 : -1);
        focusElement(choice);
      }
      return;
    }
    if (!elements.modal.hidden) {
      moveModal(key);
      return;
    }
    if (currentPage().name === 'library') { moveLibrary(key); return; }
    if (currentPage().name === 'history') { moveHistory(key); return; }
    if (currentPage().name === 'detail') { moveDetail(key); return; }
    if (currentPage().name === 'player') {
      if (key === 'ArrowLeft' || key === 'ArrowRight') seekBy(key === 'ArrowRight' ? SEEK_STEP_MS : -SEEK_STEP_MS);
      return;
    }
    if (currentPage().name === 'settings') {
      if ((key === 'ArrowLeft' || key === 'ArrowRight') && document.activeElement.matches('[data-theme-choice]')) {
        focusElement(moveWithin($$('.theme-options [data-focusable]'), key === 'ArrowRight' ? 1 : -1));
        return;
      }
      if ((key === 'ArrowLeft' || key === 'ArrowRight') && document.activeElement.closest('.proxy-actions')) {
        var proxyActionButtons = visibleFocusables(document.activeElement.closest('.proxy-actions'));
        focusElement(moveWithin(proxyActionButtons, key === 'ArrowRight' ? 1 : -1));
        return;
      }
      var settingButtons = visibleFocusables($('#view-settings'));
      if (key === 'ArrowUp' || key === 'ArrowDown') focusElement(moveWithin(settingButtons, key === 'ArrowDown' ? 1 : -1));
      return;
    }
    if (actionState) {
      var currentRow = rowById(actionState.id);
      var buttons = currentRow ? $$('.row-action', currentRow) : [];
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        var nextButton = moveWithin(buttons, key === 'ArrowRight' ? 1 : -1);
        actionState.index = buttons.indexOf(nextButton);
        focusTarget.index = actionState.index;
        focusElement(nextButton);
        return;
      }
      var ids = sources.map(function (source) { return source.id; });
      var current = ids.indexOf(actionState.id);
      var nextIndex = current + (key === 'ArrowUp' ? -1 : 1);
      if (nextIndex < 0 || nextIndex >= ids.length) return;
      openActions(ids[nextIndex], actionState.index);
      return;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      var next = moveWithin(pageEntries(), key === 'ArrowUp' ? -1 : 1);
      rememberEntry(next);
      focusElement(next);
    }
  }

  function moveModal(key) {
    var active = document.activeElement;
    if ((key === 'ArrowLeft' || key === 'ArrowRight') && active && active.classList.contains('modal-tab')) {
      selectMode(key === 'ArrowRight' ? 'json' : 'url', false);
      focusElement($(key === 'ArrowRight' ? '#tab-json' : '#tab-url'));
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (active && active.closest('.modal-actions')) {
        var buttons = visibleFocusables($('.modal-actions'));
        focusElement(moveWithin(buttons, key === 'ArrowRight' ? 1 : -1));
      }
      return;
    }
    var items = visibleFocusables(elements.modal);
    focusElement(moveWithin(items, key === 'ArrowDown' ? 1 : -1));
  }

  function openModal(source) {
    editingSourceId = source ? source.id : '';
    focusBeforeModal = document.activeElement;
    if (!source) actionState = null;
    elements.modal.hidden = false;
    setBusy(false);
    setMessage('', false);
    elements.form.reset();
    selectMode('url', false);
    if (source) {
      $('#modal-title').textContent = '编辑片源';
      elements.submitLabel.textContent = '保存修改';
      if (source.url) {
        selectMode('url', false);
        elements.sourceUrl.value = source.url;
        elements.sourceName.value = source.name;
        focusElement(elements.sourceUrl);
      } else {
        selectMode('json', false);
        elements.sourceJson.value = JSON.stringify({ name: source.name, sites: source.sites }, null, 2);
        elements.jsonName.value = source.name;
        focusElement(elements.sourceJson);
      }
      return;
    }
    $('#modal-title').textContent = '添加片源';
    elements.submitLabel.textContent = '读取并添加';
    focusElement($('#source-url'));
  }

  function closeModal(options) {
    var restore = !options || options.restore !== false;
    var back = focusBeforeModal && document.contains(focusBeforeModal) ? focusBeforeModal : $('#open-add');
    elements.modal.hidden = true;
    if (importAbort) importAbort.abort();
    importAbort = null;
    setBusy(false);
    setMessage('', false);
    editingSourceId = '';
    $('#modal-title').textContent = '添加片源';
    elements.submitLabel.textContent = '读取并添加';
    focusBeforeModal = null;
    if (!restore) return;
    rememberEntry(back);
    focusElement(back);
  }

  function selectMode(mode, focusField) {
    importMode = mode;
    var urlActive = mode === 'url';
    elements.urlFields.hidden = !urlActive;
    elements.jsonFields.hidden = urlActive;
    elements.urlTab.classList.toggle('active', urlActive);
    elements.jsonTab.classList.toggle('active', !urlActive);
    elements.urlTab.setAttribute('aria-selected', String(urlActive));
    elements.jsonTab.setAttribute('aria-selected', String(!urlActive));
    setMessage('', false);
    if (focusField !== false) {
      focusElement(urlActive ? elements.sourceUrl : elements.sourceJson);
    }
  }

  function readLimitedText(response) {
    var declared = Number(response.headers.get('Content-Length'));
    if (Number.isFinite(declared) && declared > MAX_SUBSCRIPTION_BYTES) {
      return Promise.reject(safeFail('订阅内容过大。请去掉内嵌脚本或 jar 后再导入。'));
    }
    if (!response.body || typeof response.body.getReader !== 'function') {
      return response.text().then(enforceTextSize);
    }
    var reader = response.body.getReader();
    var decoder = new TextDecoder();
    var received = 0;
    var result = '';
    var pump = function () {
      return reader.read().then(function (chunk) {
        if (chunk.done) {
          result += decoder.decode();
          return result;
        }
        received += chunk.value.byteLength;
        if (received > MAX_SUBSCRIPTION_BYTES) {
          return reader.cancel().then(function () {
            throw safeFail('订阅内容过大。请去掉内嵌脚本或 jar 后再导入。');
          });
        }
        result += decoder.decode(chunk.value, { stream: true });
        return pump();
      });
    };
    return pump();
  }

  function enforceTextSize(value) {
    if (value.length > MAX_SUBSCRIPTION_BYTES) {
      throw safeFail('订阅内容过大。请去掉内嵌脚本或 jar 后再导入。');
    }
    return value;
  }

  function requestOnce(url, outerSignal, timeoutMs) {
    var controller = new AbortController();
    var timedOut = false;
    var timer = window.setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, timeoutMs || FETCH_TIMEOUT_MS);
    var abortFromOuter = function () { controller.abort(); };
    if (outerSignal) {
      if (outerSignal.aborted) controller.abort();
      else outerSignal.addEventListener('abort', abortFromOuter);
    }
    var requestCredentials = 'omit';
    try {
      if (new URL(url, location.href).origin === location.origin) requestCredentials = 'same-origin';
    } catch (error) { /* Keep credentials omitted for invalid or remote URLs. */ }
    return fetch(url, {
      method: 'GET',
      credentials: requestCredentials,
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' }
    }).then(function (response) {
      if (!response.ok) {
        if (url.indexOf('/cms-proxy?') !== -1) throw safeFail(PROXY_LOAD_FAILURE_MESSAGE);
        throw safeFail('订阅服务器返回 HTTP ' + response.status + '。');
      }
      return readLimitedText(response);
    }).catch(function (error) {
      if (outerSignal && outerSignal.aborted && !timedOut) {
        var cancelled = safeFail('已取消读取。');
        cancelled.cancelled = true;
        throw cancelled;
      }
      if (error && error.isSafeMessage) throw error;
      if (timedOut || (error && error.name === 'AbortError')) {
        var timeout = safeFail(url.indexOf('/cms-proxy?') === -1
          ? '片源暂时没加载出来，请检查网络连接后重试，或改用“粘贴 JSON”添加。'
          : PROXY_LOAD_FAILURE_MESSAGE);
        timeout.timedOut = true;
        throw timeout;
      }
      var network = safeFail(url.indexOf('/cms-proxy?') !== -1
        ? PROXY_LOAD_FAILURE_MESSAGE
        : '片源暂时没加载出来，请检查网络连接后重试，或改用“粘贴 JSON”添加。');
      network.cors = true;
      throw network;
    }).finally(function () {
      window.clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener('abort', abortFromOuter);
    });
  }

  function proxyUrl(base, url) {
    return base.replace(/\/$/, '') + '/cms-proxy?url=' + encodeURIComponent(url);
  }

  function defaultProxyConfig() {
    return {
      enabled: true,
      activeId: 'proxy-default',
      servers: [{ id: 'proxy-default', name: '默认转发服务器', url: LAN_GATEWAY }]
    };
  }

  function normalizeProxyConfig(value) {
    var fallback = defaultProxyConfig();
    if (!value || typeof value !== 'object') return fallback;
    var servers = Array.isArray(value.servers) ? value.servers.filter(function (server) {
      if (!server || typeof server !== 'object' || !server.id || !server.name || !server.url) return false;
      try {
        var parsed = new URL(server.url);
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.host;
      } catch (error) { return false; }
    }).map(function (server) {
      return { id: String(server.id), name: String(server.name).slice(0, 40), url: String(server.url).replace(/\/$/, '') };
    }) : [];
    if (!servers.length) return fallback;
    var activeId = servers.some(function (server) { return server.id === value.activeId; }) ? value.activeId : servers[0].id;
    return { enabled: value.enabled !== false, activeId: activeId, servers: servers };
  }

  function loadProxyConfig() {
    try { return normalizeProxyConfig(JSON.parse(localStorage.getItem(PROXY_CONFIG_KEY) || 'null')); }
    catch (error) { return defaultProxyConfig(); }
  }

  function saveProxyConfig() {
    try { localStorage.setItem(PROXY_CONFIG_KEY, JSON.stringify(proxyConfig)); }
    catch (error) { showToast('转发服务设置保存失败'); }
  }

  function activeProxyServer() {
    return proxyConfig.servers.filter(function (server) { return server.id === proxyConfig.activeId; })[0] || proxyConfig.servers[0];
  }

  function paintProxySettings() {
    var server = activeProxyServer();
    $('#current-proxy-address').textContent = server ? server.name + ' · ' + server.url : '未配置转发服务器';
    $('#test-proxy-server').disabled = false;
    $('#proxy-status').textContent = '尚未测试连接';
  }

  function fetchRaw(url, outerSignal, source) {
    if (window.tizen) {
      if (source && source.useProxy === false) return requestOnce(url, outerSignal);
      var server = activeProxyServer();
      if (!server) return Promise.reject(safeFail(PROXY_LOAD_FAILURE_MESSAGE));
      return requestOnce(proxyUrl(server.url, url), outerSignal);
    }
    return requestOnce(url, outerSignal).catch(function (error) {
      if (!error || error.cancelled) throw error;
      if (!error.cors || (location.protocol !== 'http:' && location.protocol !== 'https:')) throw error;
      return requestOnce(location.origin + '/cms-proxy?url=' + encodeURIComponent(url), outerSignal);
    });
  }

  function duplicateOf(source, exceptId) {
    return sources.some(function (item) {
      if (exceptId && item.id === exceptId) return false;
      return (source.url && item.url === source.url) || item.name === source.name;
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (importing) return;
    var editingId = editingSourceId;
    setMessage('', false);
    setBusy(true);
    var pending = null;
    try {
      if (importMode === 'url') {
        var url = elements.sourceUrl.value.trim();
        if (!/^https?:\/\//i.test(url)) throw safeFail('请输入以 http:// 或 https:// 开头的订阅地址。');
        importAbort = new AbortController();
        pending = fetchRaw(url, importAbort.signal).then(function (raw) {
          return sourceFromDocument(raw, url, elements.sourceName.value.trim());
        });
      } else {
        var raw = elements.sourceJson.value.trim();
        if (!raw) throw safeFail('请先粘贴 TVBox JSON 配置。');
        var parsed;
        try { parsed = JSON.parse(raw); } catch (error) { throw safeFail('JSON 格式不正确，请检查后再导入。'); }
        if (window.MyTvCms && MyTvCms.isPayload(parsed)) throw safeFail('这是 CMS 接口返回的数据。请用订阅地址导入，不要粘贴列表。');
        pending = Promise.resolve(makeSource(normalizeConfig(parsed), { name: elements.jsonName.value.trim() }));
      }
    } catch (error) {
      setBusy(false);
      setMessage(error && error.isSafeMessage ? error.message : '导入失败，请检查配置。', true);
      return;
    }
    pending.then(function (source) {
      if (elements.modal.hidden) return;
      if (duplicateOf(source, editingId)) throw safeFail('已有同名或相同地址的片源。');
      var isNewCmsSource = !editingId && cmsApi(source);
      if (isNewCmsSource) {
        var savedHome = findSource(readHomeId());
        if (!savedHome || !cmsApi(savedHome)) {
          var previousHome = homeSource();
          if (previousHome && !writeHomeId(previousHome.id)) {
            throw safeFail('没能保留原默认片源，请检查本机存储空间后重试。');
          }
        }
      }
      var next;
      if (editingId) {
        var existing = findSource(editingId);
        if (!existing) throw safeFail('这个片源已不存在，请关闭后重试。');
        source.id = existing.id;
        source.enabled = existing.enabled;
        source.useProxy = existing.useProxy;
        source.createdAt = existing.createdAt;
        source.updatedAt = new Date().toISOString();
        next = sources.map(function (item) { return item.id === existing.id ? source : item; });
      } else next = [source].concat(sources);
      if (!commit(next)) throw safeFail('本机存储空间不足，已保留原来的片源。');
      if (editingId) invalidateLibrarySource(editingId);
      elements.form.reset();
      focusTarget = { zone: 'page', key: 'row:' + source.id };
      actionState = null;
      closeModal({ restore: false });
      render();
      showToast((editingId ? '已更新“' : '已添加“') + source.name + '”');
    }).catch(function (error) {
      setBusy(false);
      if (!error || error.cancelled || elements.modal.hidden) return;
      setMessage(error.isSafeMessage ? error.message : '导入失败，请检查配置。', true);
    });
  }

  function runAction(id, action) {
    if (action === 'browse') useHome(id);
    else if (action === 'default') setDefaultHome(id);
    else if (action === 'edit') editSource(id);
    else if (action === 'toggle') toggleSource(id);
    else if (action === 'proxy') toggleSourceProxy(id);
    else if (action === 'refresh') refreshSource(id);
    else if (action === 'delete') askRemove(id);
  }

  function editSource(id) {
    var source = findSource(id);
    if (!source) return;
    openModal(source);
  }

  function toggleSource(id) {
    var next = sources.map(function (source) {
      if (source.id !== id) return source;
      return Object.assign({}, source, { enabled: !source.enabled, updatedAt: new Date().toISOString() });
    });
    if (!commit(next)) {
      showToast('本机存储空间不足，已保留原来的片源');
      return;
    }
    actionState = { id: id, index: 0 };
    render();
  }

  function toggleSourceProxy(id) {
    var source = findSource(id);
    if (!source) return;
    var next = sources.map(function (item) {
      if (item.id !== id) return item;
      return Object.assign({}, item, { useProxy: !item.useProxy, updatedAt: new Date().toISOString() });
    });
    if (!commit(next)) {
      showToast('本机存储空间不足，未能保存连接方式');
      return;
    }
    actionState = { id: id, index: 0 };
    render();
    showToast('“' + source.name + '”已切换为' + (source.useProxy ? '直连' : '转发'));
  }

  function refreshSource(id) {
    var source = sources.filter(function (item) { return item.id === id; })[0];
    if (!source || refreshingId) return;
    if (!source.url) {
      showToast('这份片源由 JSON 粘贴导入，没有订阅地址可更新。');
      return;
    }
    refreshingId = id;
    refreshAbort = new AbortController();
    render();
    fetchRaw(source.url, refreshAbort.signal, source).then(function (raw) {
      if (refreshingId !== id) return;
      var updated = sourceFromDocument(raw, source.url, source.name);
      var next = sources.map(function (item) {
        if (item.id !== id) return item;
        updated.id = item.id;
        updated.enabled = item.enabled;
        updated.useProxy = item.useProxy;
        updated.createdAt = item.createdAt;
        updated.name = item.name;
        updated.updatedAt = new Date().toISOString();
        return updated;
      });
      refreshingId = null;
      refreshAbort = null;
      if (!commit(next)) {
        showToast('本机存储空间不足，已保留原来的片源');
        return;
      }
      showToast('已更新“' + source.name + '”的订阅');
      render();
    }).catch(function (error) {
      if (refreshingId === id) refreshingId = null;
      refreshAbort = null;
      if (error && error.cancelled) { render(); return; }
      showToast(error && error.isSafeMessage ? error.message : '订阅更新失败。');
      render();
    });
  }

  function askRemove(id) {
    var source = sources.filter(function (item) { return item.id === id; })[0];
    if (!source) return;
    pendingRemovalId = id;
    $('#delete-description').textContent = '“' + source.name + '”将从这台电视移除。';
    elements.deleteModal.hidden = false;
    focusElement($('#keep-source'));
  }

  function closeDelete() {
    elements.deleteModal.hidden = true;
    pendingRemovalId = null;
    if (actionState) {
      var row = rowById(actionState.id);
      var buttons = row ? $$('.row-action', row) : [];
      focusElement(buttons[actionState.index] || buttons[0] || row);
      return;
    }
    restoreFocus();
  }

  function confirmRemove() {
    var source = sources.filter(function (item) { return item.id === pendingRemovalId; })[0];
    if (!source) { closeDelete(); return; }
    var index = sources.indexOf(source);
    var removedId = source.id;
    var wasDefault = readHomeId() === removedId;
    var next = sources.filter(function (item) { return item.id !== source.id; });
    if (!commit(next)) {
      showToast('本机存储空间不足，已保留原来的片源');
      closeDelete();
      return;
    }
    delete sourceCounts[removedId];
    saveSourceCounts();
    if (wasDefault) {
      var replacement = null;
      var cursor;
      for (cursor = 0; cursor < next.length; cursor += 1) {
        if (cmsApi(next[cursor])) { replacement = next[cursor]; break; }
      }
      if (replacement) {
        if (writeHomeId(replacement.id)) replaceHomeLibrary(replacement.id);
      } else clearHomeId();
    } else if (stack.some(function (page) { return page.name === 'library' && page.sourceId === removedId; })) {
      var kept = homeSource();
      if (kept) replaceHomeLibrary(kept.id);
    }
    var neighbor = next[Math.min(index, next.length - 1)];
    actionState = null;
    focusTarget = neighbor ? { zone: 'page', key: 'row:' + neighbor.id } : { zone: 'page', key: 'add' };
    elements.deleteModal.hidden = true;
    pendingRemovalId = null;
    render();
    showToast('已删除片源');
  }

  function setSection(label) {
    var section = $('.section-label');
    if (section) section.textContent = label;
  }

  function showViews() {
    var name = currentPage().name;
    $('#view-sources').hidden = name !== 'sources';
    $('#view-library').hidden = name !== 'library';
    $('#view-detail').hidden = name !== 'detail';
    $('#view-history').hidden = name !== 'history';
    $('#view-settings').hidden = name !== 'settings';
    $('#view-player').hidden = name !== 'player';
    hideScreenStatus();
  }

  function hideScreenStatus() {
    var block = $('#screen-status');
    if (!block) return;
    block.hidden = true;
    block.innerHTML = '';
  }

  function showScreenStatus(message, options) {
    options = options || {};
    var block = $('#screen-status');
    if (!block) return;
    block.innerHTML = '';
    if (options.spin) {
      var spinner = document.createElement('div');
      spinner.className = 'status-spinner';
      block.appendChild(spinner);
    }
    var parts = splitMessageNote(message);
    var copy = document.createElement('p');
    copy.textContent = parts.main;
    block.appendChild(copy);
    if (parts.note) {
      var note = document.createElement('p');
      note.className = 'status-note';
      note.textContent = parts.note;
      block.appendChild(note);
    }
    if (options.actionLabel) block.appendChild(button(options.actionClass || 'secondary-button', options.actionLabel, options.action));
    block.hidden = false;
  }

  function readHomeId() {
    try { return localStorage.getItem(HOME_KEY) || ''; } catch (error) { return ''; }
  }

  function writeHomeId(id) {
    try {
      localStorage.setItem(HOME_KEY, id);
      return true;
    } catch (error) {
      return false;
    }
  }

  function clearHomeId() {
    try { localStorage.removeItem(HOME_KEY); } catch (error) { /* The source list is unchanged. */ }
  }

  function homeSource() {
    var saved = findSource(readHomeId());
    if (saved && saved.enabled && cmsApi(saved)) return saved;
    var index;
    for (index = 0; index < sources.length; index += 1) {
      if (sources[index].enabled && cmsApi(sources[index])) return sources[index];
    }
    return null;
  }

  function replaceHomeLibrary(id) {
    var index;
    for (index = 0; index < stack.length; index += 1) {
      if (stack[index].name === 'library' && stack[index].sourceId !== id) stack[index] = libraryState(id);
    }
  }

  function setDefaultHome(id) {
    var source = findSource(id);
    if (!source || !source.enabled || !cmsApi(source)) {
      showToast('这个片源不能作为主页');
      return;
    }
    if (!writeHomeId(source.id)) {
      showToast('没能保存默认主页，片源列表未改动');
      return;
    }
    var changed = stack.some(function (page) { return page.name === 'library' && page.sourceId !== source.id; });
    if (changed && browseAbort) browseAbort.abort();
    replaceHomeLibrary(source.id);
    actionState = null;
    focusTarget = { zone: 'page', key: 'row:' + source.id };
    render();
    showToast('已将“' + source.name + '”设为默认主页');
  }

  function libraryState(id) {
    return {
      name: 'library',
      sourceId: id,
      typeId: '',
      parentId: '',
      pageNo: 1,
      query: '',
      classes: [],
      items: [],
      pageCount: 1,
      total: 0,
      latestNoMore: false,
      sourceTotal: 0,
      loading: true,
      loadingMore: false,
      lastFocusedCardIndex: -1,
      moreError: '',
      pendingColumn: null,
      error: '',
      emptyRetried: false,
      focus: 'type:latest'
    };
  }

  function libraryCacheId(page) {
    if (!page || page.name !== 'library' || !page.typeId || page.query) return '';
    return String(page.sourceId || '') + '|' + String(page.typeId);
  }

  function readLibraryCache(page) {
    var id = libraryCacheId(page);
    if (!id) return null;
    var entry = libraryCache[id];
    return entry && Array.isArray(entry.items) ? entry : null;
  }

  function writeLibraryCache(page) {
    var id = libraryCacheId(page);
    if (!id) return;
    libraryCache[id] = {
      cachedAt: Date.now(),
      items: page.items,
      classes: page.classes,
      pageNo: page.pageNo,
      pageCount: page.pageCount,
      total: page.total
    };
    var keys = Object.keys(libraryCache).sort(function (left, right) {
      return Number(libraryCache[right].cachedAt || 0) - Number(libraryCache[left].cachedAt || 0);
    });
    keys.slice(LIBRARY_CACHE_LIMIT).forEach(function (key) { delete libraryCache[key]; });
  }

  function invalidateLibrarySource(sourceId) {
    var prefix = String(sourceId || '') + '|';
    delete sourceCounts[sourceId];
    saveSourceCounts();
    Object.keys(libraryCache).forEach(function (key) {
      if (key.indexOf(prefix) === 0) delete libraryCache[key];
    });
    stack.forEach(function (page) {
      if (!page || page.name !== 'library' || page.sourceId !== sourceId) return;
      page.items = [];
      page.pageNo = 1;
      page.pageCount = 1;
      page.total = 0;
      page.sourceTotal = 0;
      page.classes = [];
      page.loading = true;
      page.loadingMore = false;
      page.moreError = '';
      page.error = '';
      page.pendingColumn = null;
      page.latestNoMore = false;
    });
  }

  function useHome(id) {
    var source = findSource(id);
    if (!source || !source.enabled || !cmsApi(source)) return;
    stack = [libraryState(source.id)];
    if (elements.sourcePicker) elements.sourcePicker.hidden = true;
    loadLibrary();
  }

  function openSources() {
    if (currentPage().name === 'sources') return;
    actionState = null;
    stack.push({ name: 'sources' });
    showViews();
    render();
  }

  function openSettings() {
    stack.push({ name: 'settings' });
    $('#encrypted-types').value = encryptedTypes.join('、');
    paintProxySettings();
    paintEncryptedTypesVisibility();
    $('#view-settings .settings-content').scrollTop = 0;
    showViews();
    focusElement($('#view-settings [data-focusable]'));
  }

  function renderProxyManager() {
    var list = $('#proxy-server-list');
    list.innerHTML = '';
    proxyConfig.servers.forEach(function (server) {
      var row = document.createElement('div');
      row.className = 'proxy-server-row';
      var copy = document.createElement('div');
      copy.className = 'proxy-server-copy';
      var name = document.createElement('strong');
      name.textContent = server.name;
      var address = document.createElement('span');
      address.textContent = server.url;
      copy.appendChild(name);
      copy.appendChild(address);
      row.appendChild(copy);
      if (server.id === proxyConfig.activeId) {
        var current = document.createElement('span');
        current.className = 'proxy-server-current';
        current.textContent = '当前';
        row.appendChild(current);
      } else {
        row.appendChild(button('secondary-button proxy-select', '使用', function () {
          proxyConfig.activeId = server.id;
          saveProxyConfig();
          paintProxySettings();
          renderProxyManager();
        }));
      }
      row.appendChild(button('secondary-button proxy-edit', '编辑', function () { openProxyEditor(server); }));
      row.appendChild(button('danger-button proxy-remove', '删除', function () {
        if (proxyConfig.servers.length <= 1) { showToast('至少保留一个转发服务器'); return; }
        proxyConfig.servers = proxyConfig.servers.filter(function (item) { return item.id !== server.id; });
        if (proxyConfig.activeId === server.id) proxyConfig.activeId = proxyConfig.servers[0].id;
        saveProxyConfig();
        paintProxySettings();
        renderProxyManager();
      }));
      list.appendChild(row);
    });
  }

  function openProxyManager() {
    proxyFocusBeforeModal = document.activeElement;
    renderProxyManager();
    elements.proxyManager.hidden = false;
    focusElement($('#proxy-server-list [data-focusable]') || $('#add-proxy-server'));
  }

  function closeProxyManager() {
    elements.proxyManager.hidden = true;
    focusElement(proxyFocusBeforeModal && document.contains(proxyFocusBeforeModal) ? proxyFocusBeforeModal : $('#manage-proxy-servers'));
  }

  function openProxyEditor(server) {
    proxyEditorId = server ? server.id : '';
    $('#proxy-editor-title').textContent = server ? '编辑转发服务器' : '添加转发服务器';
    $('#proxy-server-name').value = server ? server.name : '';
    $('#proxy-server-url').value = server ? server.url : '';
    $('#proxy-editor-message').hidden = true;
    elements.proxyEditor.hidden = false;
    focusElement($('#proxy-server-name'));
  }

  function closeProxyEditor() {
    elements.proxyEditor.hidden = true;
    focusElement(proxyEditorId ? $('#proxy-server-list .proxy-edit') : $('#add-proxy-server'));
  }

  function saveProxyEditor() {
    var name = $('#proxy-server-name').value.trim();
    var rawUrl = $('#proxy-server-url').value.trim();
    var errorMessage = '';
    var normalizedUrl = '';
    if (!name) errorMessage = '请填写服务器名称。';
    else {
      try {
        var parsed = new URL(rawUrl);
        if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.host || parsed.username || parsed.password || parsed.search || parsed.hash || parsed.pathname !== '/') {
          errorMessage = '请输入完整的服务器地址，例如 http://192.168.1.100:8765。';
        } else normalizedUrl = parsed.origin;
      } catch (error) { errorMessage = '请输入有效的服务器地址。'; }
    }
    if (errorMessage) {
      var message = $('#proxy-editor-message');
      message.textContent = errorMessage;
      message.hidden = false;
      return;
    }
    if (proxyEditorId) {
      proxyConfig.servers = proxyConfig.servers.map(function (server) {
        return server.id === proxyEditorId ? { id: server.id, name: name, url: normalizedUrl } : server;
      });
    } else {
      var id = 'proxy-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
      proxyConfig.servers.push({ id: id, name: name, url: normalizedUrl });
      proxyConfig.activeId = id;
    }
    saveProxyConfig();
    paintProxySettings();
    elements.proxyEditor.hidden = true;
    renderProxyManager();
    focusElement($('#proxy-server-list .proxy-edit') || $('#add-proxy-server'));
  }

  function testProxyServer() {
    var source = sources.filter(function (item) { return cmsApi(item); })[0];
    if (!source) {
      $('#proxy-status').textContent = '请先添加支持的 CMS 片源后再测试';
      return;
    }
    var server = activeProxyServer();
    var status = $('#proxy-status');
    var testButton = $('#test-proxy-server');
    testButton.disabled = true;
    var isTv = Boolean(window.tizen);
    status.textContent = isTv ? '正在测试当前服务器…' : '正在测试本地预览转发…';
    var url = MyTvCms.listUrl(cmsApi(source), { ac: 'videolist', pg: 1, pagesize: 1 });
    var proxyRequest = isTv
      ? proxyUrl(server.url, url)
      : location.origin + '/cms-proxy?url=' + encodeURIComponent(url);
    requestOnce(proxyRequest).then(function (raw) {
      MyTvCms.parseList(JSON.parse(raw));
      status.textContent = isTv ? '当前服务器连接成功' : '本地预览转发连接成功';
    }).catch(function () {
      status.textContent = isTv
        ? '当前服务器连接失败，请检查服务器是否启动及网络地址'
        : '本地预览转发失败，请确认预览服务（8766）和转发服务已启动';
    }).finally(function () { testButton.disabled = false; });
  }

  function clearLibraryCache() {
    libraryCache = {};
    stack.forEach(function (page) {
      if (!libraryCacheId(page)) return;
      page.items = [];
      page.pageNo = 1;
      page.pageCount = 1;
      page.total = 0;
      page.loading = true;
      page.loadingMore = false;
      page.moreError = '';
      page.error = '';
      page.pendingColumn = null;
    });
    showToast('已清除影片缓存');
  }

  function openHistory() {
    stack.push({ name: 'history' });
    paintHistory();
    focusElement($('#history-list .history-open') || $('#clear-history'));
  }

  function historyIdentity(item) {
    return String(item.sourceId) + '|' + String(item.vodId);
  }

  function historyDateText(timestamp) {
    var date = new Date(Number(timestamp));
    if (isNaN(date.getTime())) return '';
    var pad = function (value) { return value < 10 ? '0' + value : String(value); };
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function historyPlaybackProgress(item) {
    var key = progressIdentity(item.sourceId, item.vodId, item.lineName, item.episodeName);
    var found = null;
    progressRows.forEach(function (row) { if (row.key === key) found = row; });
    if (!found || !Number(found.positionMs)) return null;
    var durationMs = Number(found.durationMs) || 0;
    var positionMs = Number(found.positionMs) || 0;
    return {
      positionMs: positionMs,
      durationMs: durationMs,
      percent: durationMs > 0 ? Math.max(0, Math.min(100, Math.floor(positionMs * 100 / durationMs))) : null
    };
  }

  function openHistoryDetail(item) {
    var page = currentPage();
    page.focus = historyIdentity(item);
    openDetail(item.vodId, item.sourceId, { lineName: item.lineName, episodeName: item.episodeName }, item.typeName);
  }

  function deleteHistory(item) {
    var id = historyIdentity(item);
    var next = watchHistory.filter(function (row) { return historyIdentity(row) !== id; });
    if (!saveWatchHistory(next)) showToast('记录已从列表移除，但未能写入本机存储');
    else showToast('已删除观看记录');
    paintHistory();
    focusElement($('#history-list .history-open') || $('#clear-history'));
  }

  function clearWatchHistory() {
    if (!watchHistory.length) return;
    if (!saveWatchHistory([])) showToast('记录已清空，但未能写入本机存储');
    else showToast('已清空观看历史');
    paintHistory();
    focusElement($('#clear-history'));
  }

  function paintHistory() {
    showViews();
    setSection('观看历史');
    var list = $('#history-list');
    list.innerHTML = '';
    $('#history-summary').textContent = watchHistory.length + ' / ' + WATCH_HISTORY_LIMIT + ' 部';
    if (!watchHistory.length) {
      var empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = '还没有观看记录';
      list.appendChild(empty);
      return;
    }
    watchHistory.forEach(function (item) {
      var row = document.createElement('article');
      row.className = 'history-item';
      row.dataset.historyId = historyIdentity(item);
      row.setAttribute('role', 'listitem');
      var poster = document.createElement('img');
      poster.className = 'history-poster';
      poster.alt = '';
      var posterFallback = document.createElement('div');
      posterFallback.className = 'history-poster-fallback';
      posterFallback.textContent = item.name.slice(0, 1);
      posterFallback.hidden = !!item.pic;
      if (item.pic) {
        poster.src = item.pic;
        poster.addEventListener('error', function () {
          poster.hidden = true;
          posterFallback.hidden = false;
        });
      } else poster.hidden = true;
      row.appendChild(poster);
      row.appendChild(posterFallback);
      var copy = document.createElement('div');
      copy.className = 'history-copy';
      var title = document.createElement('h2');
      title.className = 'history-title';
      title.textContent = item.name;
      var meta = document.createElement('p');
      meta.className = 'history-meta';
      var historySource = item.sourceName || ((findSource(item.sourceId) || {}).name) || '片源已删除';
      var sourcePrefix = document.createElement('span');
      sourcePrefix.className = 'history-source-prefix';
      sourcePrefix.textContent = '片源：';
      var sourceMeta = document.createElement('span');
      sourceMeta.className = 'history-source-label';
      sourceMeta.textContent = historySource;
      meta.appendChild(sourcePrefix);
      meta.appendChild(sourceMeta);
      var otherMeta = [item.year, item.area, item.typeName].filter(Boolean);
      if (otherMeta.length) meta.appendChild(document.createTextNode(' · ' + otherMeta.join(' · ')));
      copy.appendChild(title);
      copy.appendChild(meta);
      var episode = document.createElement('p');
      episode.className = 'history-resume';
      episode.textContent = '上次观看集数：' + (item.episodeName || '单集');
      copy.appendChild(episode);
      var progress = historyPlaybackProgress(item);
      var progressText = document.createElement('p');
      progressText.className = 'history-progress-text';
      if (progress) {
        progressText.textContent = '续播进度：' + formatClock(progress.positionMs) + (progress.durationMs > 0 ? ' / ' + formatClock(progress.durationMs) : '') + (progress.percent == null ? '' : ' · ' + progress.percent + '%');
        copy.appendChild(progressText);
        if (progress.percent != null) {
          var progressTrack = document.createElement('div');
          progressTrack.className = 'history-progress-track';
          progressTrack.setAttribute('aria-hidden', 'true');
          var progressFill = document.createElement('div');
          progressFill.className = 'history-progress-fill';
          progressFill.style.width = progress.percent + '%';
          progressTrack.appendChild(progressFill);
          copy.appendChild(progressTrack);
        }
      } else {
        progressText.textContent = '续播进度：暂无';
        copy.appendChild(progressText);
      }
      var watchedAt = document.createElement('p');
      watchedAt.className = 'history-watched-at';
      watchedAt.textContent = '上次观看时间：' + historyDateText(item.watchedAt);
      row.appendChild(copy);
      var actions = document.createElement('div');
      actions.className = 'history-actions';
      var actionButtons = document.createElement('div');
      actionButtons.className = 'history-action-buttons';
      var open = iconButton('secondary-button history-open', '继续观看', 'play', function () { openHistoryDetail(item); });
      open.setAttribute('aria-label', '继续观看：' + item.name);
      var remove = iconButton('danger-button history-delete', '删除', 'trash', function () { deleteHistory(item); });
      remove.setAttribute('aria-label', '删除观看记录：' + item.name);
      actionButtons.appendChild(open);
      actionButtons.appendChild(remove);
      actions.appendChild(actionButtons);
      actions.appendChild(watchedAt);
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  function openSourcePicker() {
    renderSourcePicker();
    elements.sourcePicker.hidden = false;
    focusElement($('#source-picker-list .selected') || $('#source-picker-list [data-focusable]') || $('#refresh-source-counts'));
  }

  function renderSourcePicker() {
    var list = $('#source-picker-list');
    var current = currentPage();
    list.innerHTML = '';
    var availableSources = sources.filter(function (source) { return source.enabled; });
    if (!availableSources.length) {
      var empty = document.createElement('p');
      empty.className = 'source-picker-empty';
      empty.textContent = '没有已启用的片源，请前往片源管理启用。';
      list.appendChild(empty);
      return;
    }
    availableSources.forEach(function (source) {
      var choice = button('source-pick', source.name, function () { useHome(source.id); });
      choice.textContent = '';
      var routeLabel = document.createElement('span');
      routeLabel.className = 'source-route-mode ' + (source.useProxy ? 'proxy' : 'direct');
      routeLabel.textContent = source.useProxy ? '翻墙' : '直连';
      routeLabel.setAttribute('aria-label', '当前连接方式：' + routeLabel.textContent);
      choice.appendChild(routeLabel);
      var sourceName = document.createElement('span');
      sourceName.className = 'source-pick-name';
      sourceName.textContent = source.name;
      choice.appendChild(sourceName);
      var count = sourceCounts[source.id];
      if (count && count.count !== null) {
        var countLabel = document.createElement('span');
        countLabel.className = 'source-count';
        countLabel.textContent = '· ' + formatSourceCount(count.count) + ' 部';
        choice.appendChild(countLabel);
      } else if (!cmsApi(source) && !count) {
        var unavailable = document.createElement('span');
        unavailable.className = 'source-count';
        unavailable.textContent = '暂不可统计';
        choice.appendChild(unavailable);
      }
      var configuredMode = source.useProxy ? 'proxy' : 'direct';
      var hasCurrentResult = count && count.refreshStatus && count.refreshMode === configuredMode;
      if (hasCurrentResult) {
        if (count.durationMs !== null) {
          var durationLabel = document.createElement('span');
          durationLabel.className = 'source-refresh-time';
          durationLabel.textContent = (count.durationMs / 1000).toFixed(1) + ' 秒';
          durationLabel.setAttribute('aria-label', '刷新耗时 ' + durationLabel.textContent);
          choice.appendChild(durationLabel);
        }
        var resultLabel = document.createElement('span');
        resultLabel.className = 'source-refresh-result ' + (count.refreshStatus === 'success' ? 'success' : 'failed');
        resultLabel.textContent = count.refreshStatus === 'success' ? '成功' : '失败';
        resultLabel.setAttribute('aria-label', '最近检测' + resultLabel.textContent);
        choice.appendChild(resultLabel);
      }
      if (current && current.sourceId === source.id) {
        choice.classList.add('selected');
      }
      list.appendChild(choice);
    });
  }

  function formatSourceCount(count) {
    return String(Number(count) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function refreshSourceCounts() {
    if (sourceCountLoading) return;
    var supported = sources.filter(function (source) { return source.enabled && cmsApi(source); });
    if (!supported.length) {
      showToast('没有已启用且可统计影片数量的片源');
      return;
    }
    sourceCountLoading = true;
    var refreshButton = $('#refresh-source-counts');
    refreshButton.disabled = true;
    var label = $('span', refreshButton);
    if (label) label.textContent = '正在检测…';
    Promise.all(supported.map(function (source) {
      var startedAt = Date.now();
      var refreshPlatform = window.tizen ? 'tv' : 'preview';
      var refreshMode = source.useProxy ? 'proxy' : 'direct';
      return Promise.resolve().then(function () {
        var url = MyTvCms.listUrl(cmsApi(source), { ac: 'videolist', pg: 1, sort_direction: 'desc' });
        return fetchRaw(url, null, source);
      }).then(function (raw) {
        var data = MyTvCms.parseList(JSON.parse(raw));
        return { id: source.id, count: data.total, updatedAt: Date.now(), durationMs: Date.now() - startedAt, refreshStatus: 'success', refreshPlatform: refreshPlatform, refreshMode: refreshMode };
      }).catch(function () {
        return { id: source.id, failed: true, updatedAt: Date.now(), durationMs: Date.now() - startedAt, refreshStatus: 'failed', refreshPlatform: refreshPlatform, refreshMode: refreshMode };
      });
    })).then(function (results) {
      var refreshed = 0;
      var failed = 0;
      results.forEach(function (result) {
        var previous = sourceCounts[result.id];
        sourceCounts[result.id] = {
          count: result.failed ? (previous && previous.count != null ? previous.count : null) : result.count,
          updatedAt: result.updatedAt,
          refreshStatus: result.refreshStatus,
          refreshPlatform: result.refreshPlatform,
          refreshMode: result.refreshMode,
          durationMs: result.durationMs
        };
        if (result.failed) failed += 1;
        else refreshed += 1;
      });
      sourceCountLoading = false;
      refreshButton.disabled = false;
      if (label) label.textContent = '检测片源';
      saveSourceCounts();
      if (!elements.sourcePicker.hidden) {
        renderSourcePicker();
        focusElement(refreshButton);
      }
      showToast(failed ? ('已更新 ' + refreshed + ' 个片源，' + failed + ' 个未能获取') : '影片数量已刷新');
    });
  }

  function closeSourcePicker() {
    if (!elements.sourcePicker || elements.sourcePicker.hidden) return;
    elements.sourcePicker.hidden = true;
    focusElement($('#source-switch'));
  }

  function findSource(id) {
    return sources.filter(function (item) { return item.id === id; })[0];
  }

  function ensureConnected() {
    var added = [];
    CONNECTED_SOURCES.forEach(function (entry) {
      var present = sources.some(function (source) {
        return source.url === entry.api || cmsApi(source) === entry.api;
      });
      var flagged = false;
      try { flagged = localStorage.getItem(entry.flag) === '1'; } catch (error) { flagged = true; }
      if (present) {
        try { localStorage.setItem(entry.flag, '1'); } catch (error) { /* The source is already stored. */ }
        return;
      }
      if (flagged) return;
      added.push(entry);
    });
    if (!added.length) return;
    var next = sources.concat(added.map(function (entry) {
      return makeCmsSource(entry.api, entry.name);
    }));
    if (!commit(next)) return;
    added.forEach(function (entry) {
      try { localStorage.setItem(entry.flag, '1'); } catch (error) { /* The source itself was saved. */ }
    });
  }

  function button(className, label, onClick) {
    var element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.dataset.focusable = '';
    element.textContent = label;
    element.addEventListener('click', onClick);
    return element;
  }

  function iconButton(className, label, iconName, onClick) {
    var icons = {
      history: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2M21 3v5h-5',
      open: 'M3 12s3.2-6 9-6 9 6 9 6-3.2 6-9 6-9-6-9-6zm9-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
      play: 'm8 5 12 7-12 7z',
      trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3'
    };
    var element = document.createElement('button');
    element.type = 'button';
    element.className = className;
    element.dataset.focusable = '';
    var icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.classList.add('button-icon');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', icons[iconName] || icons.open);
    icon.appendChild(path);
    var textNode = document.createElement('span');
    textNode.textContent = label;
    element.appendChild(icon);
    element.appendChild(textNode);
    element.addEventListener('click', onClick);
    return element;
  }

  function hasMoreLibrary(page) {
    return Boolean(page) && page.pageNo < page.pageCount && !page.moreError && !page.latestNoMore;
  }

  function paintMoreStatus() {
    var page = currentPage();
    var pager = $('#library-pager');
    if (!pager || !page || page.name !== 'library') return;
    pager.innerHTML = '';
    if (page.loading || !page.items.length) return;
    var label = document.createElement('span');
    label.className = 'pager-label';
    label.textContent = libraryCountLabel(page);
    pager.appendChild(label);
    if (page.moreError) {
      pager.appendChild(button('secondary-button', '继续读取', function () {
        var cards = $$('#library-list .poster-card');
        var activeCard = document.activeElement.closest('.poster-card');
        var focusIndex = activeCard ? cards.indexOf(activeCard) : page.lastFocusedCardIndex;
        if (focusIndex < 0 && cards.length) focusIndex = cards.length - 1;
        if (cards[focusIndex]) focusElement(cards[focusIndex]);
        page.moreError = '';
        loadLibrary(true);
      }));
    }
  }

  function libraryCountLabel(page) {
    var shown = page.items.length;
    if (!page.query && !page.typeId) {
      var latestText = '最近 3 天更新，已显示 ' + shown + ' 部';
      if (page.loadingMore) latestText += ' · 正在继续读取…';
      return latestText;
    }
    var total = page.total || shown;
    var text = '共 ' + total + ' 部，已显示 ' + shown + ' 部';
    if (page.loadingMore) text += ' · 正在继续读取…';
    return text;
  }

  function scheduleMore() {
    var page = currentPage();
    if (!page || page.name !== 'library' || page.loading || page.loadingMore || !hasMoreLibrary(page)) return;
    var cards = $$('#library-list .poster-card');
    var index = cards.indexOf(document.activeElement);
    if (index === -1 || !cards.length) return;
    var lastRowStart = Math.floor((cards.length - 1) / POSTER_COLUMNS) * POSTER_COLUMNS;
    if (index >= Math.max(0, lastRowStart - 2 * POSTER_COLUMNS)) loadLibrary(true);
  }

  function loadMoreOnLibraryScroll() {
    var canvas = $('#tv-canvas');
    var list = $('#library-list');
    var page = currentPage();
    if (!canvas || !canvas.classList.contains('pc-preview') || !list || !page || page.name !== 'library' || page.loading || page.loadingMore || !hasMoreLibrary(page)) return;
    var remaining = list.scrollHeight - list.scrollTop - list.clientHeight;
    var threshold = Math.max(180, list.clientHeight * 0.2);
    if (remaining <= threshold) loadLibrary(true);
  }

  function requestMoreFromEdge(groups, rowIndex, column) {
    var page = currentPage();
    var group = groups[rowIndex];
    if (!page || !group || !group[0] || !group[0].classList.contains('poster-card') || !hasMoreLibrary(page)) return;
    page.pendingColumn = column;
    if (!page.loadingMore) loadLibrary(true);
  }

  function loadLibrary(append) {
    append = append === true;
    var page = currentPage();
    if (page.name !== 'library') return;
    if (!append && encryptedClass(page, page.typeId) && !encryptedUnlocked) {
      page.loading = false;
      openAdultGate(encryptedClass(page, page.typeId));
      return;
    }
    if (!append) {
      var cached = readLibraryCache(page);
      if (cached) {
        page.items = cached.items;
        page.classes = Array.isArray(cached.classes) ? cached.classes : page.classes;
        page.pageNo = Number(cached.pageNo) || 1;
        page.pageCount = Number(cached.pageCount) || 1;
        page.total = Number(cached.total) || page.items.length;
        page.loading = false;
        page.loadingMore = false;
        page.moreError = '';
        page.error = '';
        paintLibrary();
        return;
      }
    }
    if (append && (page.loading || page.loadingMore || !hasMoreLibrary(page))) return;
    if (browseAbort) browseAbort.abort();
    browseAbort = new AbortController();
    var signal = browseAbort.signal;
    var requestPage = append ? page.pageNo + 1 : page.pageNo;
    if (append) {
      page.loadingMore = true;
      page.moreError = '';
      paintMoreStatus();
    } else {
      page.loading = true;
      page.loadingMore = false;
      page.moreError = '';
      page.pendingColumn = null;
      page.error = '';
      paintLibrary();
    }
    var requestId = {};
    page.requestId = requestId;
    var source = findSource(page.sourceId);
    var api = cmsApi(source);
    var latestFeed = !page.query && !page.typeId;
    var videoUrl = MyTvCms.listUrl(api, {
      ac: 'videolist',
      pg: requestPage,
      pagesize: LIBRARY_PAGE_SIZE,
      t: page.typeId,
      wd: page.query,
      sort_direction: latestFeed ? 'desc' : ''
    });
    var classUrl = !append && !page.classes.length ? MyTvCms.listUrl(api, { ac: 'list', pg: 1 }) : '';
    var videoJob = fetchRaw(videoUrl, signal, source).then(function (raw) { return raw; }, function (error) { return { failed: error || {} }; });
    var classJob = classUrl ? fetchRaw(classUrl, signal, source).then(function (raw) { return raw; }, function () { return ''; }) : Promise.resolve('');
    Promise.all([videoJob, classJob]).then(function (parts) {
      if (currentPage() !== page || page.requestId !== requestId) return;
      if (parts[1]) {
        try {
          var listed = MyTvCms.parseList(JSON.parse(parts[1]));
          if (listed.classes.length) page.classes = listed.classes;
        } catch (error) { /* Keep the categories already on screen. */ }
      }
      if (parts[0] && parts[0].failed) {
        if (parts[0].failed.cancelled) return;
        page.loading = false;
        page.loadingMore = false;
        var failText = parts[0].failed.isSafeMessage ? parts[0].failed.message : '读取影片列表失败。';
        if (append) {
          page.moreError = failText;
          paintMoreStatus();
          return;
        }
        page.pendingColumn = null;
        page.error = failText;
        paintLibrary();
        return;
      }
      var data;
      try { data = MyTvCms.parseList(JSON.parse(parts[0])); }
      catch (error) {
        page.loading = false;
        page.loadingMore = false;
        if (append) {
          page.moreError = '读取影片列表失败。';
          paintMoreStatus();
          return;
        }
        page.pendingColumn = null;
        page.error = '读取影片列表失败。';
        paintLibrary();
        return;
      }
      if (data.classes.length) page.classes = data.classes;
      var kids = [];
      if (!append && !page.query && !data.total && page.typeId && !page.emptyRetried) {
        kids = page.classes.filter(function (child) { return String(child.parentId) === String(page.typeId); });
      }
      if (kids.length) {
        page.emptyRetried = true;
        page.typeId = kids[0].id;
        page.parentId = kids[0].parentId;
        page.focus = 'type:' + kids[0].id;
        loadLibrary();
        return;
      }
      page.emptyRetried = false;
      var seen = {};
      var fresh = [];
      if (append) page.items.forEach(function (item) { seen[String(item.id)] = true; });
      var latestOnly = !page.query && !page.typeId;
      var latestCutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
      var olderLatestItem = false;
      var candidateItems = latestOnly ? data.items.filter(function (item) {
        var timestamp = parseCmsTimestamp(item.updatedAt);
        if (timestamp == null) return false;
        if (timestamp < latestCutoff) {
          olderLatestItem = true;
          return false;
        }
        return true;
      }) : data.items;
      if (latestOnly && olderLatestItem) page.latestNoMore = true;
      candidateItems.forEach(function (item) {
        var id = String(item.id);
        if (seen[id]) return;
        seen[id] = true;
        fresh.push(item);
      });
      var oldCount = page.items.length;
      if (append && !fresh.length) {
        page.pageNo = Math.max(page.pageNo, data.pageCount || page.pageNo);
        page.pageCount = Math.max(1, data.pageCount || 1);
        page.loadingMore = false;
        page.pendingColumn = null;
        paintMoreStatus();
        return;
      }
      if (!page.query && !page.typeId) page.sourceTotal = data.total || page.sourceTotal || 0;
      page.items = append ? page.items.concat(fresh) : fresh;
      page.pageNo = requestPage;
      page.pageCount = Math.max(1, data.pageCount || 1);
      page.total = latestOnly ? page.items.length : data.total;
      page.loading = false;
      page.loadingMore = false;
      writeLibraryCache(page);
      var pending = page.pendingColumn;
      page.pendingColumn = null;
      if (append) {
        appendPosterCards(fresh, oldCount);
        paintSourceCount();
        paintMoreStatus();
        window.requestAnimationFrame(loadMoreOnLibraryScroll);
        if (pending != null) {
          var cards = $$('#library-list .poster-card');
          var landed = cards[Math.min(cards.length - 1, oldCount + pending)];
          if (landed) focusElement(landed);
        }
        return;
      }
      paintLibrary();
    });
  }

  function parseCmsTimestamp(value) {
    var text = String(value || '').trim();
    if (!text) return null;
    if (/^\d{10,13}$/.test(text)) {
      var numeric = Number(text);
      return text.length === 10 ? numeric * 1000 : numeric;
    }
    var match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (match) {
      var parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0)).getTime();
      return isNaN(parsed) ? null : parsed;
    }
    var fallback = Date.parse(text);
    return isNaN(fallback) ? null : fallback;
  }

  function encryptedClass(page, typeId) {
    var classes = page && page.classes ? page.classes : [];
    var index;
    if (!typeId) return null;
    for (index = 0; index < classes.length; index += 1) {
      if (String(classes[index].id) === String(typeId) && isEncryptedType(classes[index].name)) return classes[index];
    }
    return null;
  }

  function selectType(typeId, parentId, focus) {
    var page = currentPage();
    var locked = encryptedClass(page, typeId);
    if (locked && !encryptedUnlocked) {
      openAdultGate(locked);
      return;
    }
    page.typeId = typeId || '';
    page.parentId = parentId || '';
    page.pageNo = 1;
    page.query = '';
    page.latestNoMore = false;
    page.emptyRetried = false;
    page.focus = focus;
    var input = $('#library-search');
    if (input) input.value = '';
    loadLibrary();
  }

  function buildPosterCard(item, index) {
    var card = document.createElement('article');
    card.className = 'poster-card result-row';
    card.tabIndex = -1;
    card.dataset.focusable = '';
    card.dataset.focusKey = 'result:' + index;
    card.dataset.vodId = String(item.id);
    card.dataset.typeName = item.typeName || '';
    var frame = document.createElement('div');
    frame.className = 'poster-frame';
    var fallback = document.createElement('div');
    fallback.className = 'poster-fallback';
    fallback.textContent = item.name.slice(0, 1);
    if (item.pic) {
      var image = document.createElement('img');
      image.className = 'poster-image';
      image.alt = '';
      image.src = item.pic;
      fallback.hidden = true;
      image.addEventListener('error', function () {
        image.hidden = true;
        fallback.hidden = false;
      });
      frame.appendChild(image);
    }
    frame.appendChild(fallback);
    if (item.remarks) {
      var badge = document.createElement('div');
      badge.className = 'poster-badge';
      badge.textContent = item.remarks;
      frame.appendChild(badge);
    }
    if (item.score) {
      var score = document.createElement('div');
      score.className = 'poster-score';
      score.textContent = item.score;
      frame.appendChild(score);
    }
    var title = document.createElement('div');
    title.className = 'poster-title';
    title.textContent = item.name;
    card.appendChild(frame);
    card.appendChild(title);
    var metaText = [item.year, item.area, item.typeName].filter(Boolean).join(' · ');
    if (metaText) {
      var meta = document.createElement('div');
      meta.className = 'poster-meta';
      meta.textContent = metaText;
      card.appendChild(meta);
    }
    card.addEventListener('click', function () { openDetail(item.id, currentPage().sourceId, null, item.typeName); });
    return card;
  }

  function appendPosterCards(items, startIndex) {
    var list = $('#library-list');
    items.forEach(function (item, offset) {
      list.appendChild(buildPosterCard(item, startIndex + offset));
    });
  }

  function paintSourceCount() {
    var page = currentPage();
    var node = $('#source-switch-count');
    if (!node) return;
    if (!page || page.name !== 'library' || !page.sourceTotal) {
      node.hidden = true;
      node.textContent = '';
      return;
    }
    node.hidden = false;
    node.textContent = page.sourceTotal + ' 部';
  }

  function paintLibrary() {
    var page = currentPage();
    showViews();
    var source = findSource(page.sourceId);
    var switchName = $('#source-switch-name');
    if (switchName) switchName.textContent = source ? source.name : '片源';
    paintSourceCount();
    var latestView = !page.query && !page.typeId;
    var summary = page.loading ? '正在读取…' : (page.error ? '读取失败' : (latestView
      ? (page.items.length ? ('最近 3 天更新，已显示 ' + page.items.length + ' 部') : '最近 3 天没有更新的影片')
      : (page.total ? (page.total + ' 部') : '没有匹配的影片')));
    if (page.query) summary = '搜索“' + page.query + '”。' + summary;
    $('#library-summary').textContent = summary;
    paintSearchLabel(page.query || '');

    var categories = $('#category-row');
    categories.innerHTML = '';
    var visibleClasses = showEncryptedTypes
      ? page.classes
      : page.classes.filter(function (item) { return !isEncryptedType(item.name); });
    var filters = [{ id: '', parentId: 0, name: '最新' }].concat(visibleClasses);
    filters.forEach(function (item) {
      var selected = item.id === ''
        ? !page.query && page.typeId === ''
        : !page.query && String(page.typeId) === String(item.id);
      var chip = button('chip' + (selected ? ' selected' : ''), item.name, function () {
        if (item.id === '') selectType('', '', 'type:latest');
        else selectType(item.id, item.parentId, 'type:' + item.id);
      });
      chip.dataset.focusKey = item.id === '' ? 'type:latest' : 'type:' + item.id;
      categories.appendChild(chip);
    });

    var list = $('#library-list');
    list.innerHTML = '';
    if (page.loading) {
      showScreenStatus('正在读取影片…', { spin: true });
    } else if (page.error) {
      showScreenStatus(page.error, { actionLabel: '重试', action: function () { loadLibrary(); } });
    } else if (!page.items.length) {
      showScreenStatus('没有影片。');
    } else {
      page.items.forEach(function (item, index) {
        list.appendChild(buildPosterCard(item, index));
      });
    }

    paintMoreStatus();
    focusLibrary();
  }

  function rowsByTop(elements) {
    var rows = [];
    var row = [];
    var top = null;
    elements.forEach(function (element) {
      var nextTop = element.offsetTop;
      if (top == null || Math.abs(nextTop - top) > 8) {
        if (row.length) rows.push(row);
        row = [element];
        top = nextTop;
      } else row.push(element);
    });
    if (row.length) rows.push(row);
    return rows;
  }

  function libraryGroups() {
    var groups = [];
    var header = visibleFocusables($('.home-bar'));
    if (header.length) groups.push(header);
    rowsByTop(visibleFocusables($('#category-row'))).forEach(function (row) { groups.push(row); });
    var cards = $$('#library-list .poster-card');
    var cardRow = [];
    cards.forEach(function (card) {
      cardRow.push(card);
      if (cardRow.length === POSTER_COLUMNS) {
        groups.push(cardRow);
        cardRow = [];
      }
    });
    if (cardRow.length) groups.push(cardRow);
    $$('#library-list button[data-focusable]').forEach(function (button) { groups.push([button]); });
    var statusActions = visibleFocusables($('#screen-status'));
    if (statusActions.length) groups.push(statusActions);
    var pager = visibleFocusables($('#library-pager'));
    if (pager.length) groups.push(pager);
    return groups;
  }

  function rememberHeaderFocus(element) {
    if (!element || !element.id || !element.closest('.home-bar')) return;
    var page = currentPage();
    if (page && page.name === 'library') page.focus = 'header:' + element.id;
  }

  function headerFocusTarget() {
    var page = currentPage();
    var id = page && page.focus && page.focus.indexOf('header:') === 0 ? page.focus.slice(7) : '';
    var element = id ? document.getElementById(id) : null;
    if (!element || element.closest('[hidden]')) element = $('#library-search');
    return element;
  }

  // Left and right move the caret. At either end, the same key leaves the search field.
  function leaveSearchField(event) {
    var input = document.activeElement;
    if (!input || input.id !== 'library-search-input' || currentPage().name !== 'library') return false;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    if (start == null || end == null || start !== end) return false;
    var forward = eventKey(event) === 'ArrowRight';
    if (!forward && start !== 0) return false;
    if (forward && start !== input.value.length) return false;
    var header = visibleFocusables($('.home-bar'));
    var index = header.indexOf(input);
    var nextIndex = index + (forward ? 1 : -1);
    if (index === -1 || nextIndex < 0 || nextIndex >= header.length) return false;
    event.preventDefault();
    rememberHeaderFocus(header[nextIndex]);
    focusElement(header[nextIndex]);
    return true;
  }

  function moveLibrary(key) {
    var groups = libraryGroups();
    if (!groups.length) return;
    var active = document.activeElement;
    var rowIndex = 0;
    var column = 0;
    groups.forEach(function (group, index) {
      var found = group.indexOf(active);
      if (found !== -1) { rowIndex = index; column = found; }
    });
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      var row = groups[rowIndex];
      var posterRow = row[0] && row[0].classList.contains('poster-card');
      var activeIndex = row.indexOf(active);
      var direction = key === 'ArrowRight' ? 1 : -1;
      var atEdge = direction > 0 ? activeIndex === row.length - 1 : activeIndex === 0;
      if (posterRow && atEdge) {
        var adjacentRow = groups[rowIndex + direction];
        if (adjacentRow && adjacentRow[0] && adjacentRow[0].classList.contains('poster-card')) {
          var adjacentTarget = direction > 0 ? adjacentRow[0] : adjacentRow[adjacentRow.length - 1];
          focusElement(adjacentTarget);
          return;
        }
      }
      var next = moveWithin(row, key === 'ArrowRight' ? 1 : -1);
      rememberHeaderFocus(next);
      focusElement(next);
      return;
    }
    var nextRow = rowIndex + (key === 'ArrowDown' ? 1 : -1);
    if (nextRow < 0 || nextRow >= groups.length) {
      if (key === 'ArrowDown') requestMoreFromEdge(groups, rowIndex, column);
      return;
    }
    var currentGroup = groups[rowIndex];
    var nextGroup = groups[nextRow];
    var fromHeader = currentGroup[0] && currentGroup[0].closest('.home-bar');
    var fromChips = currentGroup[0] && currentGroup[0].classList.contains('chip');
    var toCards = nextGroup[0] && nextGroup[0].classList.contains('poster-card');
    var toChips = nextGroup[0] && nextGroup[0].classList.contains('chip');
    var toHeader = nextGroup[0] && nextGroup[0].closest('.home-bar');
    if (key === 'ArrowDown' && (fromChips || fromHeader) && (toCards || toChips)) {
      if (fromHeader && toChips) {
        focusElement($('#category-row .chip.selected') || nextGroup[0]);
        return;
      }
      if (fromChips && toCards) {
        focusElement(nextGroup[0]);
        return;
      }
    }
    if (key === 'ArrowUp' && fromChips && toHeader) {
      var back = headerFocusTarget();
      rememberHeaderFocus(back);
      focusElement(back);
      return;
    }
    var fromCards = currentGroup[0] && currentGroup[0].classList.contains('poster-card');
    if (key === 'ArrowUp' && fromCards && toChips) {
      focusElement($('#category-row .chip.selected') || nextGroup[0]);
      return;
    }
    var target = nextGroup[Math.min(column, nextGroup.length - 1)];
    focusElement(target);
  }

  function focusLibrary() {
    var page = currentPage();
    var match = $('[data-focus-key="' + CSS.escape(page.focus) + '"]');
    if (!match || match.closest('[hidden]')) match = $('#category-row [data-focusable]') || $('#library-search');
    focusElement(match);
  }

  function paintSearchLabel(query) {
    var search = $('#library-search');
    if (!search) return;
    search.textContent = query || '搜索全站影视';
    if (query) search.classList.remove('is-placeholder');
    else search.classList.add('is-placeholder');
  }

  function openSearch() {
    var page = currentPage();
    if (!page || page.name !== 'library') return;
    var input = $('#library-search-input');
    if (input) input.value = page.query || '';
    $('#library-search').hidden = true;
    $('#library-search-form').hidden = false;
    focusElement(input);
  }

  function activateSearchButton() {
    var form = $('#library-search-form');
    if (form && form.hidden) openSearch();
    else submitSearch();
  }

  function closeSearch() {
    var form = $('#library-search-form');
    if (!form || form.hidden) return;
    form.hidden = true;
    $('#library-search').hidden = false;
    paintSearchLabel(currentPage().query || '');
    focusElement($('#library-search'));
  }

  function moveAdultPad(key) {
    var keys = $$('#adult-pad [data-focusable]');
    var index = keys.indexOf(document.activeElement);
    if (index === -1) index = 0;
    var column = index % 3;
    var row = Math.floor(index / 3);
    if (key === 'ArrowLeft') column = Math.max(0, column - 1);
    if (key === 'ArrowRight') column = Math.min(2, column + 1);
    if (key === 'ArrowUp') row = Math.max(0, row - 1);
    if (key === 'ArrowDown') row = Math.min(3, row + 1);
    focusElement(keys[row * 3 + column]);
  }

  function paintAdultEntry() {
    var display = $('#adult-display');
    if (!display) return;
    display.textContent = adultEntry ? new Array(adultEntry.length + 1).join('•') : '请输入密码';
  }

  function openAdultGate(item) {
    openPasswordGate({ kind: 'section', id: item.id, parentId: item.parentId || '', focus: 'type:' + item.id }, '请输入密码');
  }

  function requestEncryptedTypesSave() {
    openPasswordGate({ kind: 'save-encrypted-types' }, '验证密码');
  }

  function openPasswordGate(pending, title) {
    adultPending = pending;
    adultEntry = '';
    paintAdultEntry();
    $('#adult-title').textContent = title;
    var message = $('#adult-message');
    if (message) message.hidden = true;
    elements.adultModal.hidden = false;
    focusElement($('#adult-pad [data-digit="1"]'));
  }

  function closeAdultGate() {
    var pending = adultPending;
    adultPending = null;
    adultEntry = '';
    if (elements.adultModal) elements.adultModal.hidden = true;
    $('#adult-title').textContent = '请输入密码';
    if (pending && pending.kind === 'save-encrypted-types') {
      focusElement($('#save-encrypted-types'));
      return;
    }
    if (pending && pending.kind === 'toggle-encrypted-types-visibility') {
      focusElement($('#encrypted-types-visibility'));
      return;
    }
    if (pending && pending.kind === 'loaded-detail') {
      if (currentPage() === pending.page) stack.pop();
      showCurrent();
      return;
    }
    if (pending && pending.kind === 'detail') {
      var returnTarget = pending.returnFocus;
      if (returnTarget && document.contains(returnTarget) && !returnTarget.closest('[hidden]')) focusElement(returnTarget);
      else showCurrent();
      return;
    }
    var chip = pending ? $('[data-focus-key="' + CSS.escape(pending.focus) + '"]') : null;
    focusElement(chip || $('#category-row .chip.selected') || $('#library-search'));
  }

  function pressAdultDigit(digit) {
    if (adultEntry.length >= 8) return;
    adultEntry += String(digit);
    paintAdultEntry();
    var message = $('#adult-message');
    if (message) message.hidden = true;
  }

  function confirmAdult() {
    if (adultEntry !== ADULT_PASSWORD) {
      adultEntry = '';
      paintAdultEntry();
      var message = $('#adult-message');
      if (message) {
        message.hidden = false;
        message.textContent = '密码不正确';
      }
      return;
    }
    var pending = adultPending;
    adultPending = null;
    adultEntry = '';
    elements.adultModal.hidden = true;
    $('#adult-title').textContent = '请输入密码';
    if (pending && pending.kind === 'save-encrypted-types') {
      applyEncryptedTypes();
      focusElement($('#save-encrypted-types'));
      return;
    }
    if (pending && pending.kind === 'toggle-encrypted-types-visibility') {
      applyEncryptedTypesVisibilityToggle();
      focusElement($('#encrypted-types-visibility'));
      return;
    }
    encryptedUnlocked = true;
    if (pending && pending.kind === 'detail') {
      openDetail(pending.vodId, pending.sourceId, pending.historyResume, pending.typeName);
      return;
    }
    if (pending && pending.kind === 'loaded-detail') {
      pending.page.protectedContent = true;
      paintDetail();
      return;
    }
    if (pending) selectType(pending.id, pending.parentId, pending.focus);
  }

  function onAdultPad(event) {
    var key = event.currentTarget.getAttribute('data-digit');
    if (key === 'delete') {
      adultEntry = adultEntry.slice(0, -1);
      paintAdultEntry();
      return;
    }
    if (key === 'ok') {
      confirmAdult();
      return;
    }
    pressAdultDigit(key);
  }

  function submitSearch() {
    var page = currentPage();
    if (page.name !== 'library') return;
    var form = $('#library-search-form');
    var input = $('#library-search-input');
    var query = form && !form.hidden && input ? input.value.trim() : page.query;
    applySearchQuery(page, query);
  }

  function applySearchQuery(page, query) {
    if (!page || page.name !== 'library') return;
    var form = $('#library-search-form');
    page.query = query;
    if (form) form.hidden = true;
    $('#library-search').hidden = false;
    paintSearchLabel(query);
    page.pageNo = 1;
    page.latestNoMore = false;
    if (page.query) {
      page.typeId = '';
      page.parentId = '';
    }
    page.focus = 'result:0';
    loadLibrary();
  }

  function openDetail(vodId, sourceId, historyResume, typeName) {
    var library = currentPage();
    var resolvedSourceId = sourceId || library.sourceId;
    var protectedContent = isEncryptedType(typeName) || (library.name === 'library' && Boolean(encryptedClass(library, library.typeId)));
    if (protectedContent && !encryptedUnlocked) {
      openPasswordGate({
        kind: 'detail',
        vodId: vodId,
        sourceId: resolvedSourceId,
        historyResume: historyResume || null,
        typeName: typeName || '',
        returnFocus: document.activeElement
      }, '请输入密码');
      return;
    }
    stack.push({
      name: 'detail',
      sourceId: resolvedSourceId,
      vodId: vodId,
      historyResume: historyResume || null,
      protectedContent: protectedContent,
      media: null,
      lineIndex: 0,
      loading: true,
      error: '',
      focus: 'line:0'
    });
    loadDetail();
  }

  function loadDetail() {
    var page = currentPage();
    if (page.name !== 'detail') return;
    if (!findSource(page.sourceId)) {
      page.loading = false;
      page.error = '这部影片对应的片源已删除。';
      paintDetail();
      return;
    }
    if (browseAbort) browseAbort.abort();
    browseAbort = new AbortController();
    var signal = browseAbort.signal;
    page.loading = true;
    page.error = '';
    var requestId = {};
    page.requestId = requestId;
    paintDetail();
    var source = findSource(page.sourceId);
    fetchRaw(MyTvCms.detailUrl(cmsApi(source), page.vodId), signal, source).then(function (raw) {
      if (currentPage() !== page || page.requestId !== requestId) return;
      page.media = MyTvCms.parseDetail(JSON.parse(raw));
      page.loading = false;
      if (!page.media) page.error = '没有找到这部影片。';
      if (page.media && isEncryptedType(page.media.typeName) && !page.protectedContent && !encryptedUnlocked) {
        openPasswordGate({ kind: 'loaded-detail', page: page }, '请输入密码');
        return;
      }
      if (page.media && isEncryptedType(page.media.typeName)) page.protectedContent = true;
      if (page.media && page.historyResume) {
        var target = findHistoryPlaybackTarget(page.media, page.historyResume);
        page.historyResume = null;
        if (target) {
          page.lineIndex = target.lineIndex;
          page.focus = 'episode:' + target.episodeIndex;
          enterPlayer(page, target.lineIndex, target.episodeIndex);
          return;
        }
        showToast('上次观看的集数已不可用，请重新选择。');
      }
      paintDetail();
    }).catch(function (error) {
      if (currentPage() !== page || page.requestId !== requestId || (error && error.cancelled)) return;
      page.loading = false;
      page.error = error && error.isSafeMessage ? error.message : '读取影片详情失败。';
      paintDetail();
    });
  }

  function findHistoryPlaybackTarget(media, historyResume) {
    var lines = media.lines || [];
    var lineIndex;
    var episodeIndex;
    for (lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      if (lines[lineIndex].name !== historyResume.lineName) continue;
      for (episodeIndex = 0; episodeIndex < lines[lineIndex].episodes.length; episodeIndex += 1) {
        if (lines[lineIndex].episodes[episodeIndex].name === historyResume.episodeName) {
          return { lineIndex: lineIndex, episodeIndex: episodeIndex };
        }
      }
    }
    for (lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      for (episodeIndex = 0; episodeIndex < lines[lineIndex].episodes.length; episodeIndex += 1) {
        if (lines[lineIndex].episodes[episodeIndex].name === historyResume.episodeName) {
          return { lineIndex: lineIndex, episodeIndex: episodeIndex };
        }
      }
    }
    return null;
  }

  function appendDetailFact(parent, label, value) {
    if (!value) return;
    var row = document.createElement('p');
    row.className = 'detail-fact';
    var mark = document.createElement('span');
    mark.className = 'detail-label';
    mark.textContent = label;
    row.appendChild(mark);
    row.appendChild(document.createTextNode(value));
    parent.appendChild(row);
  }

  function paintDetail() {
    var page = currentPage();
    showViews();
    setSection('详情');
    var root = $('#view-detail');
    root.innerHTML = '';
    if (page.loading) {
      showScreenStatus('正在读取影片…', { spin: true });
      return;
    }
    if (page.error || !page.media) {
      showScreenStatus(page.error || '没有找到这部影片。', { actionLabel: '重试', action: function () { loadDetail(); } });
      focusElement($('#screen-status [data-focusable]'));
      return;
    }
    var media = page.media;
    var layout = document.createElement('div');
    layout.className = 'detail-page';
    var head = document.createElement('div');
    head.className = 'detail-head';
    var wrap = document.createElement('div');
    wrap.className = 'detail-poster-wrap';
    var posterFallback = document.createElement('div');
    posterFallback.className = 'poster-fallback';
    posterFallback.textContent = media.name.slice(0, 1);
    if (media.pic) {
      var poster = document.createElement('img');
      poster.className = 'detail-poster';
      poster.alt = '';
      poster.src = media.pic;
      posterFallback.hidden = true;
      poster.addEventListener('error', function () {
        poster.hidden = true;
        posterFallback.hidden = false;
      });
      wrap.appendChild(poster);
    }
    wrap.appendChild(posterFallback);
    head.appendChild(wrap);
    var copy = document.createElement('div');
    copy.className = 'detail-copy';
    var titleRow = document.createElement('div');
    titleRow.className = 'detail-title-row';
    var title = document.createElement('h1');
    title.textContent = media.name;
    titleRow.appendChild(title);
    if (media.score) {
      var score = document.createElement('div');
      score.className = 'detail-score';
      score.textContent = media.score;
      titleRow.appendChild(score);
    }
    var meta = document.createElement('p');
    meta.className = 'detail-meta';
    meta.textContent = [media.typeName, media.year, media.area, media.remarks].filter(Boolean).join(' · ');
    copy.appendChild(titleRow);
    if (meta.textContent) copy.appendChild(meta);
    appendDetailFact(copy, '导演', media.director);
    appendDetailFact(copy, '演员', media.actor);
    if (media.content) {
      var plot = document.createElement('p');
      plot.className = 'detail-plot';
      plot.textContent = media.content;
      copy.appendChild(plot);
    }
    var lines = document.createElement('div');
    lines.className = 'chip-row';
    lines.id = 'line-row';
    media.lines.forEach(function (line, index) {
      var chip = button('chip' + (index === page.lineIndex ? ' selected' : ''), line.name, function () {
        page.lineIndex = index;
        page.focus = 'line:' + index;
        paintDetail();
      });
      chip.dataset.focusKey = 'line:' + index;
      lines.appendChild(chip);
    });
    copy.appendChild(lines);
    head.appendChild(copy);
    var episodes = document.createElement('div');
    episodes.className = 'episode-list';
    var currentLine = media.lines[page.lineIndex] || media.lines[0];
    if (!currentLine) {
      var missing = document.createElement('div');
      missing.className = 'list-status';
      missing.textContent = '没有可播放的地址。';
      episodes.appendChild(missing);
    } else {
      currentLine.episodes.forEach(function (episode, index) {
        var episodeButton = button('episode-button', episode.name, function () { enterPlayer(page, page.lineIndex, index); });
        episodeButton.dataset.focusKey = 'episode:' + index;
        episodes.appendChild(episodeButton);
      });
    }
    var section = document.createElement('div');
    section.className = 'detail-section';
    section.textContent = '选集';
    layout.appendChild(head);
    layout.appendChild(section);
    layout.appendChild(episodes);
    root.appendChild(layout);
    var target = $('[data-focus-key="' + CSS.escape(page.focus) + '"]') || $('#line-row [data-focusable]') || $('#view-detail [data-focusable]');
    focusElement(target);
  }

  function moveDetail(key) {
    var lines = $$('#line-row .chip');
    var episodes = $$('.episode-button');
    var active = document.activeElement;
    var lineIndex = lines.indexOf(active);
    if (lineIndex !== -1) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        focusElement(moveWithin(lines, key === 'ArrowRight' ? 1 : -1));
        return;
      }
      if (key === 'ArrowDown' && episodes.length) focusElement(episodes[0]);
      return;
    }
    var index = episodes.indexOf(active);
    if (index === -1) {
      focusElement(lines[0] || episodes[0]);
      return;
    }
    var columns = 6;
    if (key === 'ArrowLeft') index = Math.max(Math.floor(index / columns) * columns, index - 1);
    if (key === 'ArrowRight') index = Math.min(Math.min(episodes.length - 1, Math.floor(index / columns) * columns + columns - 1), index + 1);
    if (key === 'ArrowUp') {
      if (index < columns) { focusElement(lines[currentPage().lineIndex] || lines[0]); return; }
      index -= columns;
    }
    if (key === 'ArrowDown' && index + columns < episodes.length) index += columns;
    focusElement(episodes[index]);
  }

  function moveHistory(key) {
    var groups = [];
    var clear = $('#clear-history');
    if (clear && !clear.disabled) groups.push([clear]);
    $$('#history-list .history-actions').forEach(function (actions) {
      var row = visibleFocusables(actions);
      if (row.length) groups.push(row);
    });
    if (!groups.length) return;
    var rowIndex = 0;
    var column = 0;
    groups.forEach(function (group, index) {
      var found = group.indexOf(document.activeElement);
      if (found !== -1) { rowIndex = index; column = found; }
    });
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      focusElement(moveWithin(groups[rowIndex], key === 'ArrowRight' ? 1 : -1));
      return;
    }
    var nextRow = rowIndex + (key === 'ArrowDown' ? 1 : -1);
    if (nextRow < 0 || nextRow >= groups.length) return;
    focusElement(groups[nextRow][Math.min(column, groups[nextRow].length - 1)]);
  }

  function enterPlayer(detailPage, lineIndex, episodeIndex) {
    var line = detailPage.media.lines[lineIndex];
    var episode = line && line.episodes[episodeIndex];
    if (!episode) return;
    detailPage.focus = 'episode:' + episodeIndex;
    var progressKey = progressIdentity(detailPage.sourceId, detailPage.vodId, line.name, episode.name);
    var resumeMs = rememberedPosition(progressKey);
    recordWatch(detailPage, line, episode);
    stack.push({
      name: 'player',
      title: detailPage.media.name,
      episodeName: episode.name,
      lineName: line.name,
      url: episode.url,
      progressKey: progressKey,
      lineIndex: lineIndex,
      episodeIndex: episodeIndex,
      completionHandled: false
    });
    showViews();
    startPlayerWallClock();
    $('#player-title').textContent = detailPage.media.name;
    $('#player-episode').textContent = line.name + ' · ' + episode.name;
    beginPlayerBusy('open');
    setMediaKeys(true);
    if (resumeMs > 0) {
      seekTarget = resumeMs;
      seekNeedsApply = true;
      seekOrigin = 0;
    }
    showControls();
    if (resumeMs > 0) showToast('从 ' + formatClock(resumeMs) + ' 继续');
    startPlayback(episode.url);
    window.clearInterval(progressTimer);
    progressTimer = window.setInterval(paintProgress, 500);
  }

  function startPlayerWallClock() {
    window.clearTimeout(playerWallClockTimer);
    function updateClock() {
      var now = new Date();
      var time = $('#player-wall-clock');
      if (time) time.textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var delay = 60000 - now.getSeconds() * 1000 - now.getMilliseconds();
      playerWallClockTimer = window.setTimeout(updateClock, Math.max(1000, delay));
    }
    updateClock();
  }

  function stopPlayerWallClock() {
    window.clearTimeout(playerWallClockTimer);
    playerWallClockTimer = 0;
  }

  function playerDetailPage() {
    var playerIndex = stack.length - 1;
    return playerIndex > 0 && stack[playerIndex].name === 'player' && stack[playerIndex - 1].name === 'detail'
      ? stack[playerIndex - 1]
      : null;
  }

  function currentPlayerLine() {
    var player = currentPage();
    var detail = playerDetailPage();
    return player && player.name === 'player' && detail && detail.media && detail.media.lines[player.lineIndex];
  }

  function clearNextEpisodeCountdown() {
    window.clearInterval(nextEpisodeTimer);
    nextEpisodeTimer = 0;
    nextEpisodeIndex = -1;
    nextEpisodeSeconds = 0;
    var overlay = $('#player-next-episode');
    if (overlay) overlay.hidden = true;
  }

  function startNextEpisodeCountdown(index) {
    var player = currentPage();
    var detail = playerDetailPage();
    var line = currentPlayerLine();
    var episode = line && line.episodes[index];
    if (!player || player.name !== 'player' || !detail || !episode) return;
    clearNextEpisodeCountdown();
    nextEpisodeIndex = index;
    nextEpisodeSeconds = 5;
    $('#player-next-title').textContent = episode.name;
    $('#player-next-seconds').textContent = String(nextEpisodeSeconds);
    $('#player-next-episode').hidden = false;
    playerMessage = '';
    playerMessageDetail = '';
    renderPlayerNote();
    showControls();
    focusElement($('#cancel-next-episode'));
    nextEpisodeTimer = window.setInterval(function () {
      if (currentPage() !== player || nextEpisodeIndex < 0) {
        clearNextEpisodeCountdown();
        return;
      }
      nextEpisodeSeconds -= 1;
      if (nextEpisodeSeconds <= 0) {
        var next = nextEpisodeIndex;
        clearNextEpisodeCountdown();
        playPlayerEpisode(next);
        return;
      }
      $('#player-next-seconds').textContent = String(nextEpisodeSeconds);
    }, 1000);
  }

  function cancelNextEpisode() {
    clearNextEpisodeCountdown();
    notePlayer('播放结束');
  }

  function handlePlaybackCompleted() {
    var player = currentPage();
    var line = currentPlayerLine();
    if (!player || player.name !== 'player') return;
    if (player.completionHandled) return;
    player.completionHandled = true;
    playerPaused = true;
    paintProgress();
    var next = player.episodeIndex + 1;
    if (line && next < line.episodes.length) startNextEpisodeCountdown(next);
    else notePlayer('播放结束');
  }

  function openEpisodePicker() {
    var player = currentPage();
    var detail = playerDetailPage();
    if (!player || player.name !== 'player' || !detail || !detail.media.lines.length) return;
    if (nextEpisodeIndex >= 0) cancelNextEpisode();
    if ($('#player-controls').hidden) showControls();
    window.clearTimeout(controlsTimer);
    episodePickerWasPlaying = !playerPaused && !playerBusy && !playerMessage;
    if (episodePickerWasPlaying) pausePlayback();
    episodePickerLineIndex = player.lineIndex;
    $('#player-episode-picker').hidden = false;
    renderEpisodePicker();
    focusElement($('#player-episode-list [data-episode-index="' + player.episodeIndex + '"]') || $('#player-line-list [data-line-index="' + episodePickerLineIndex + '"]') || $('#close-player-episodes'));
  }

  function renderEpisodePicker() {
    var player = currentPage();
    var detail = playerDetailPage();
    if (!player || player.name !== 'player' || !detail) return;
    var lineList = $('#player-line-list');
    var episodeList = $('#player-episode-list');
    var activeLine = detail.media.lines[episodePickerLineIndex];
    if (!activeLine) return;
    $('#player-episode-picker-title').textContent = player.title;
    lineList.innerHTML = '';
    detail.media.lines.forEach(function (line, index) {
      var choice = button('player-line-choice' + (index === episodePickerLineIndex ? ' selected' : '') + (index === player.lineIndex ? ' playing' : ''), line.name, function () {
        episodePickerLineIndex = index;
        renderEpisodePicker();
        focusElement($('#player-line-list [data-line-index="' + index + '"]'));
      });
      choice.dataset.lineIndex = String(index);
      choice.setAttribute('aria-label', line.name + (index === player.lineIndex ? '，当前播放线路' : ''));
      if (index === player.lineIndex) {
        var badge = document.createElement('span');
        badge.className = 'player-line-playing-badge';
        badge.textContent = '正在播放';
        choice.appendChild(badge);
      }
      lineList.appendChild(choice);
    });
    episodeList.innerHTML = '';
    if (!activeLine.episodes.length) {
      var empty = document.createElement('div');
      empty.className = 'player-line-empty';
      empty.textContent = '此线路暂无可播放剧集';
      episodeList.appendChild(empty);
      return;
    }
    activeLine.episodes.forEach(function (episode, index) {
      var isPlayingEpisode = episodePickerLineIndex === player.lineIndex && index === player.episodeIndex;
      var choice = button('player-episode-choice' + (isPlayingEpisode ? ' current' : ''), episode.name, function () {
        if (isPlayingEpisode) {
          closeEpisodePicker(true);
          return;
        }
        playPlayerEpisode(episodePickerLineIndex, index);
      });
      choice.dataset.episodeIndex = String(index);
      episodeList.appendChild(choice);
    });
  }

  function closeEpisodePicker(resume) {
    var picker = $('#player-episode-picker');
    if (!picker || picker.hidden) return;
    picker.hidden = true;
    if (resume && episodePickerWasPlaying) resumePlayback();
    episodePickerWasPlaying = false;
    episodePickerLineIndex = -1;
    showControls();
    focusElement($('#open-player-episodes'));
  }

  function moveEpisodePicker(key) {
    var lines = $$('#player-line-list [data-focusable]');
    var choices = $$('#player-episode-list [data-focusable]');
    var current = choices.indexOf(document.activeElement);
    var currentLine = lines.indexOf(document.activeElement);
    if (document.activeElement.id === 'close-player-episodes') {
      if (key === 'ArrowDown' && lines.length) focusElement(lines[Math.max(0, episodePickerLineIndex)]);
      return;
    }
    if (currentLine !== -1) {
      if (key === 'ArrowLeft' || key === 'ArrowRight') focusElement(moveWithin(lines, key === 'ArrowRight' ? 1 : -1));
      else if (key === 'ArrowUp') focusElement($('#close-player-episodes'));
      else if (key === 'ArrowDown' && choices.length) {
        var playingChoice = choices.filter(function (choice) { return choice.classList.contains('current'); })[0];
        focusElement(playingChoice || choices[0]);
      }
      return;
    }
    if (current < 0) {
      if (key === 'ArrowDown' && choices.length) focusElement(choices[0]);
      return;
    }
    var columns = 6;
    var next = current;
    if (key === 'ArrowLeft') next = Math.max(0, current - 1);
    else if (key === 'ArrowRight') next = Math.min(choices.length - 1, current + 1);
    else if (key === 'ArrowUp' && current - columns >= 0) next = current - columns;
    else if (key === 'ArrowUp') { focusElement(lines[Math.max(0, episodePickerLineIndex)]); return; }
    else if (key === 'ArrowDown') next = Math.min(choices.length - 1, current + columns);
    if (choices[next]) focusElement(choices[next]);
  }

  function playPlayerEpisode(lineIndex, episodeIndex) {
    var player = currentPage();
    var detail = playerDetailPage();
    if (episodeIndex == null) {
      episodeIndex = lineIndex;
      lineIndex = player && player.lineIndex;
    }
    var line = detail && detail.media.lines[lineIndex];
    var episode = line && line.episodes[episodeIndex];
    if (!player || player.name !== 'player' || !detail || !episode) return;
    if (lineIndex === player.lineIndex && episodeIndex === player.episodeIndex) {
      closeEpisodePicker(true);
      return;
    }
    clearNextEpisodeCountdown();
    $('#player-episode-picker').hidden = true;
    episodePickerWasPlaying = false;
    episodePickerLineIndex = -1;
    stopPlayback();
    detail.lineIndex = lineIndex;
    detail.focus = 'episode:' + episodeIndex;
    var progressKey = progressIdentity(detail.sourceId, detail.vodId, line.name, episode.name);
    var resumeMs = rememberedPosition(progressKey);
    recordWatch(detail, line, episode);
    player.lineIndex = lineIndex;
    player.episodeIndex = episodeIndex;
    player.episodeName = episode.name;
    player.lineName = line.name;
    player.url = episode.url;
    player.progressKey = progressKey;
    player.completionHandled = false;
    $('#player-episode').textContent = line.name + ' · ' + episode.name;
    if (resumeMs > 0) {
      seekTarget = resumeMs;
      seekNeedsApply = true;
      seekOrigin = 0;
      showToast('从 ' + formatClock(resumeMs) + ' 继续');
    }
    beginPlayerBusy('open');
    setMediaKeys(true);
    showControls();
    startPlayback(episode.url);
    window.clearInterval(progressTimer);
    progressTimer = window.setInterval(paintProgress, 500);
  }

  function setMediaKeys(active) {
    if (!window.tizen || !tizen.tvinputdevice) return;
    MEDIA_KEYS.forEach(function (name) {
      try {
        if (active && tizen.tvinputdevice.registerKey) tizen.tvinputdevice.registerKey(name);
        if (!active && tizen.tvinputdevice.unregisterKey) tizen.tvinputdevice.unregisterKey(name);
      } catch (error) { /* This remote key stays with the platform. */ }
    });
  }

  function showAvplay() {
    document.documentElement.classList.add('avplay-active');
    syncDisplayRect();
  }

  function syncDisplayRect() {
    if (!window.webapis || !webapis.avplay || !document.documentElement.classList.contains('avplay-active')) return;
    try { webapis.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX'); } catch (error) { /* Older firmware uses the default mode. */ }
    try { webapis.avplay.setDisplayRect(0, 0, 1920, 1080); } catch (error) { /* Rect can be set again after prepare. */ }
  }

  function hideAvplay() {
    document.documentElement.classList.remove('avplay-active');
  }

  function formatClock(ms) {
    var total = Math.max(0, Math.floor((ms || 0) / 1000));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var seconds = total % 60;
    function pad(value) { return (value < 10 ? '0' : '') + value; }
    if (hours > 0) return hours + ':' + pad(minutes) + ':' + pad(seconds);
    return pad(minutes) + ':' + pad(seconds);
  }

  function rawPlaybackClock() {
    if (window.webapis && webapis.avplay) {
      try {
        var state = webapis.avplay.getState();
        return {
          current: webapis.avplay.getCurrentTime() || 0,
          duration: webapis.avplay.getDuration() || 0,
          playing: state === 'PLAYING'
        };
      } catch (error) {
        return { current: 0, duration: 0, playing: false };
      }
    }
    var video = $('#player-video');
    var duration = video && isFinite(video.duration) ? Math.round(video.duration * 1000) : 0;
    return {
      current: video ? Math.round((video.currentTime || 0) * 1000) : 0,
      duration: duration,
      playing: !!(video && !video.paused && !video.ended)
    };
  }

  // While a seek is waiting out buffering, the player clock stays put.
  // The bar shows the position the remote already asked for.
  function playbackClock() {
    var clock = rawPlaybackClock();
    if (seekTarget >= 0) clock.current = seekTarget;
    return clock;
  }

  function settleSeek() {
    if (seekTarget < 0) return;
    var raw = rawPlaybackClock();
    if (!seekNeedsApply && !seekInFlight) {
      var close = Math.abs(raw.current - seekTarget) < 8000;
      var leftOrigin = seekOrigin >= 0 && Math.abs(raw.current - seekOrigin) > 1500;
      if (close || leftOrigin) {
        seekTarget = -1;
        seekOrigin = -1;
        return;
      }
    }
    if (seekNeedsApply) applySeek(false);
  }

  function paintProgress() {
    settleSeek();
    var clock = playbackClock();
    var toggle = $('#player-toggle');
    if (toggle) {
      var playing = !playerPaused;
      toggle.classList.toggle('is-playing', playing);
      toggle.setAttribute('aria-label', playing ? '暂停' : '播放');
    }
    var played = clock.duration > 0 ? clock.current / clock.duration : 0;
    if (played < 0) played = 0;
    if (played > 1) played = 1;
    var fill = $('#player-progress-fill');
    if (fill) fill.style.width = (played * 100) + '%';
    var time = $('#player-time');
    if (time) time.textContent = formatClock(clock.current) + ' / ' + (clock.duration > 0 ? formatClock(clock.duration) : '--:--');
    paintPausedMark();
  }

  function paintPausedMark() {
    var mark = $('#player-paused');
    if (!mark) return;
    var busy = playerBusy === 'open' || playerBusy === 'buffer' || !!playerMessage;
    mark.hidden = !playerPaused || busy;
  }

  function showControls() {
    var bar = $('#player-controls');
    if (!bar) return;
    bar.hidden = false;
    document.documentElement.classList.add('player-controls-open');
    syncDisplayRect();
    window.clearTimeout(controlsTimer);
    var status = $('#player-status');
    if (status && !status.textContent && !playerPaused) controlsTimer = window.setTimeout(hideControls, 5000);
    var active = document.activeElement;
    if (!bar.contains(active) || active.id === 'player-toggle' || active.id === 'player-progress') {
      markFocused(null);
      $('#view-player').focus({ preventScroll: true });
    }
    paintProgress();
  }

  function hideControls() {
    window.clearTimeout(controlsTimer);
    var bar = $('#player-controls');
    if (bar) bar.hidden = true;
    document.documentElement.classList.remove('player-controls-open');
    syncDisplayRect();
  }

  function renderPlayerNote() {
    var status = $('#player-status');
    var primary = $('#player-status-primary');
    var detail = $('#player-status-detail');
    var center = $('#player-center');
    var spinner = $('#player-spinner');
    var text = '';
    var spinning = playerBusy === 'open' || playerBusy === 'buffer';
    if (spinning) {
      text = playerBusy === 'open' ? '正在打开' : '正在缓冲';
      text += playerPercent >= 0 ? ' ' + playerPercent + '%' : '…';
    } else {
      text = playerMessage || '';
    }
    if (primary) primary.textContent = text;
    else if (status) status.textContent = text;
    if (detail) detail.textContent = spinning ? '' : (playerMessageDetail || '');
    if (center) center.hidden = !text;
    if (spinner) spinner.hidden = !spinning;
  }

  function beginPlayerBusy(kind) {
    playerBusy = kind;
    playerPercent = -1;
    playerMessage = '';
    playerMessageDetail = '';
    renderPlayerNote();
  }

  function clearPlayerNote() {
    playerBusy = '';
    playerPercent = -1;
    playerMessage = '';
    playerMessageDetail = '';
    renderPlayerNote();
  }

  function notePlayer(message, detail) {
    playerBusy = '';
    playerPercent = -1;
    playerMessage = message || '';
    playerMessageDetail = detail || '';
    renderPlayerNote();
    showControls();
  }

  function noteBufferPercent(percent) {
    var value = Math.round(Number(percent));
    if (isNaN(value)) return;
    if (value < 0) value = 0;
    if (value > 100) value = 100;
    if (!playerBusy) playerBusy = 'buffer';
    playerPercent = value;
    renderPlayerNote();
  }

  function resumePlayback() {
    playerPaused = false;
    if (window.webapis && webapis.avplay) {
      try { webapis.avplay.play(); } catch (error) { playerPaused = true; }
    } else {
      var video = $('#player-video');
      if (video) {
        var attempt = video.play();
        if (attempt && attempt.catch) attempt.catch(function () { playerPaused = true; paintProgress(); });
      }
    }
    paintProgress();
  }

  function pausePlayback() {
    playerPaused = true;
    if (window.webapis && webapis.avplay) {
      try { webapis.avplay.pause(); } catch (error) { playerPaused = false; }
    } else {
      var video = $('#player-video');
      if (video) video.pause();
    }
    paintProgress();
  }

  function togglePlayback() {
    if (playerPaused) resumePlayback();
    else pausePlayback();
    showControls();
  }

  function clampSeek(ms, duration) {
    var next = ms;
    if (next < 0) next = 0;
    if (duration > 0 && next > duration - 500) next = Math.max(0, duration - 500);
    return next;
  }

  function applySeek(force) {
    if (seekTarget < 0 || seekInFlight) return;
    var now = Date.now();
    if (!force && now - seekAttemptAt < 700) return;
    seekAttemptAt = now;
    var raw = rawPlaybackClock();
    var next = clampSeek(seekTarget, raw.duration);
    seekTarget = next;
    if (window.webapis && webapis.avplay) {
      var state = '';
      try { state = webapis.avplay.getState(); } catch (error) { state = ''; }
      if (state !== 'PLAYING' && state !== 'PAUSED') {
        seekNeedsApply = true;
        return;
      }
      seekInFlight = true;
      seekSent = next;
      try {
        webapis.avplay.seekTo(next, function () {
          seekInFlight = false;
          if (Math.abs(seekTarget - seekSent) > 500) {
            seekNeedsApply = true;
            applySeek(true);
            return;
          }
          seekNeedsApply = false;
          paintProgress();
        }, function () {
          seekInFlight = false;
          seekNeedsApply = true;
        });
      } catch (error) {
        seekInFlight = false;
        seekNeedsApply = true;
      }
      return;
    }
    var video = $('#player-video');
    if (!video) {
      seekNeedsApply = true;
      return;
    }
    try {
      video.currentTime = next / 1000;
      seekNeedsApply = false;
    } catch (error) {
      seekNeedsApply = true;
    }
  }

  function seekTo(ms) {
    if (seekTarget < 0) seekOrigin = rawPlaybackClock().current;
    var duration = rawPlaybackClock().duration;
    seekTarget = clampSeek(ms, duration);
    seekNeedsApply = true;
    applySeek(true);
    showControls();
  }

  function seekBy(delta) {
    var base = seekTarget >= 0 ? seekTarget : rawPlaybackClock().current;
    seekTo(base + delta);
  }

  function stopSeekHold() {
    window.clearInterval(seekTimer);
    seekTimer = 0;
    seekDown = '';
  }

  function playerSeek(key) {
    if (seekDown === key) return;
    stopSeekHold();
    seekDown = key;
    var hold = key === 'ArrowRight' ? SEEK_HOLD_MS : -SEEK_HOLD_MS;
    seekBy(key === 'ArrowRight' ? SEEK_STEP_MS : -SEEK_STEP_MS);
    seekTimer = window.setInterval(function () {
      if (currentPage().name !== 'player') {
        stopSeekHold();
        return;
      }
      seekBy(hold);
    }, SEEK_HOLD_EVERY_MS);
  }

  function startPlayback(url) {
    var generation = ++playbackGeneration;
    if (window.webapis && webapis.avplay) {
      try { webapis.avplay.close(); } catch (error) { /* Nothing was open. */ }
      try {
        showAvplay();
        webapis.avplay.open(url);
        showAvplay();
        webapis.avplay.setListener({
          onbufferingstart: function () {
            if (generation !== playbackGeneration) return;
            if (playerBusy !== 'open') playerBusy = 'buffer';
            playerPercent = -1;
            playerMessage = '';
            playerMessageDetail = '';
            renderPlayerNote();
            showControls();
          },
          onbufferingprogress: function (percent) {
            if (generation !== playbackGeneration) return;
            noteBufferPercent(percent);
            paintProgress();
          },
          onbufferingcomplete: function () {
            if (generation !== playbackGeneration) return;
            showAvplay();
            if (playerBusy === 'buffer') clearPlayerNote();
            if (seekNeedsApply) applySeek(true);
            showControls();
          },
          onerror: function () {
            if (generation !== playbackGeneration) return;
            playerPaused = true;
            notePlayer('播放失败，请重试或切换线路。', '多次重试仍失败，请检查网络或更换线路。');
          },
          onstreamcompleted: function () {
            if (generation !== playbackGeneration) return;
            playerPaused = true;
            handlePlaybackCompleted();
          }
        });
        webapis.avplay.prepareAsync(function () {
          if (generation !== playbackGeneration) return;
          showAvplay();
          playerPaused = false;
          webapis.avplay.play();
          clearPlayerNote();
          if (seekNeedsApply) applySeek(true);
          showControls();
        }, function () {
          if (generation !== playbackGeneration) return;
          playerPaused = true;
          notePlayer('播放失败，请重试或切换线路。', '多次重试仍失败，请检查网络或更换线路。');
        });
      } catch (error) {
        hideAvplay();
        notePlayer('播放失败，请重试或切换线路。', '多次重试仍失败，请检查网络或更换线路。');
      }
      return;
    }
    var video = $('#player-video');
    video.onerror = function () { if (generation === playbackGeneration) notePlayer('这个地址没能在当前环境播放。电视上会交给 AVPlay。'); };
    video.onended = function () { if (generation === playbackGeneration) handlePlaybackCompleted(); };
    video.onloadedmetadata = function () {
      if (seekNeedsApply) applySeek(true);
    };
    video.onplaying = function () {
      playerPaused = false;
      if (seekNeedsApply) applySeek(true);
      clearPlayerNote();
      showControls();
    };
    video.onpause = function () {
      playerPaused = true;
      paintProgress();
    };
    video.ontimeupdate = function () { paintProgress(); };
    video.src = url;
    var attempt = video.play();
    if (attempt && attempt.catch) attempt.catch(function () { notePlayer('这个地址没能在当前环境播放。电视上会交给 AVPlay。'); });
  }

  function stopPlayback() {
    playbackGeneration += 1;
    clearNextEpisodeCountdown();
    $('#player-episode-picker').hidden = true;
    episodePickerWasPlaying = false;
    var page = currentPage();
    if (page && page.name === 'player') {
      var clock = playbackClock();
      rememberPosition(page.progressKey, clock.current, clock.duration);
    }
    window.clearInterval(progressTimer);
    progressTimer = 0;
    stopSeekHold();
    seekTarget = -1;
    seekNeedsApply = false;
    seekInFlight = false;
    seekSent = -1;
    seekOrigin = -1;
    playerPaused = true;
    var pausedMark = $('#player-paused');
    if (pausedMark) pausedMark.hidden = true;
    clearPlayerNote();
    setMediaKeys(false);
    hideControls();
    hideAvplay();
    if (window.webapis && webapis.avplay) {
      try { webapis.avplay.stop(); } catch (error) { /* Already stopped. */ }
      try { webapis.avplay.close(); } catch (error) { /* Already closed. */ }
    }
    var video = $('#player-video');
    if (!video) return;
    video.onerror = null;
    video.onended = null;
    video.onplaying = null;
    video.onpause = null;
    video.ontimeupdate = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  function leavePlayer() {
    stopPlayback();
    stopPlayerWallClock();
    if (currentPage().name === 'player') stack.pop();
    showViews();
    if (currentPage().name === 'detail') paintDetail();
    else if (currentPage().name === 'library') paintLibrary();
    else render();
  }

  function eventKey(event) {
    if (event.key && event.key !== 'Unidentified') return event.key;
    return ({
      8: 'Backspace',
      13: 'Enter',
      19: 'MediaPause',
      27: 'Escape',
      37: 'ArrowLeft',
      38: 'ArrowUp',
      39: 'ArrowRight',
      40: 'ArrowDown',
      412: 'MediaRewind',
      413: 'MediaStop',
      415: 'MediaPlay',
      417: 'MediaFastForward',
      10009: 'BrowserBack',
      10182: 'Exit',
      10252: 'MediaPlayPause'
    })[event.keyCode] || '';
  }

  function isRemoteBack(event) {
    var key = eventKey(event);
    return key === 'Escape' || key === 'XF86Back' || key === 'BrowserBack' || event.keyCode === 10009;
  }

  function isRemoteExit(event) {
    var key = eventKey(event);
    return key === 'Exit' || key === 'XF86Exit' || event.keyCode === 10182;
  }

  // config.xml enables hwkey-event, so the page receives Back and the platform will not leave on its own.
  function exitApp() {
    stopPlayback();
    if (browseAbort) browseAbort.abort();
    if (refreshAbort) refreshAbort.abort();
    if (importAbort) importAbort.abort();
    try {
      if (window.tizen && tizen.application && tizen.application.getCurrentApplication) {
        tizen.application.getCurrentApplication().exit();
        return;
      }
    } catch (error) { /* Fall through for the desktop preview. */ }
    document.documentElement.setAttribute('data-app-exit', '1');
  }

  function showCurrent() {
    var page = currentPage();
    if (page && page.name === 'library' && !findSource(page.sourceId)) {
      var fallback = homeSource();
      if (fallback) { useHome(fallback.id); return; }
      stack = [{ name: 'sources' }];
      render();
      return;
    }
    showViews();
    if (!page) return;
    if (page.name === 'detail') paintDetail();
    else if (page.name === 'library') {
      if (page.loading && !page.items.length && !page.error) loadLibrary();
      else paintLibrary();
    }
    else if (page.name === 'history') {
      paintHistory();
      focusElement($('#history-list .history-open') || $('#clear-history'));
    }
    else if (page.name === 'settings') { paintProxySettings(); focusElement($('#clear-library-cache')); }
    else render();
  }

  function focusIsBelowCategories() {
    var active = document.activeElement;
    if (!active || !active.closest) return false;
    return !!(active.closest('#library-list') || active.closest('#library-pager') || active.closest('#screen-status'));
  }

  function returnFocusToCategory() {
    dismissExitHint();
    var page = currentPage();
    var chip = $('#category-row .chip.selected') || $('#category-row [data-focusable]');
    var grid = $('#library-list');
    if (grid) grid.scrollTop = 0;
    if (!chip) return false;
    if (page && page.name === 'library' && chip.dataset.focusKey) page.focus = chip.dataset.focusKey;
    focusElement(chip);
    return true;
  }

  function handleBack() {
    if (elements.proxyEditor && !elements.proxyEditor.hidden) { closeProxyEditor(); return; }
    if (elements.proxyManager && !elements.proxyManager.hidden) { closeProxyManager(); return; }
    if (!elements.deleteModal.hidden) { closeDelete(); return; }
    if (!elements.modal.hidden) { closeModal(); return; }
    if (elements.adultModal && !elements.adultModal.hidden) { closeAdultGate(); return; }
    if ($('#library-search-form') && !$('#library-search-form').hidden) { closeSearch(); return; }
    if (elements.sourcePicker && !elements.sourcePicker.hidden) { closeSourcePicker(); return; }
    if (currentPage().name === 'player' && !$('#player-episode-picker').hidden) { closeEpisodePicker(true); return; }
    if (currentPage().name === 'player' && nextEpisodeIndex >= 0) { cancelNextEpisode(); return; }
    if (currentPage().name === 'library' && focusIsBelowCategories() && returnFocusToCategory()) return;
    if (currentPage().name === 'player') {
      if (!$('#player-controls').hidden) {
        hideControls();
        dismissExitHint();
        return;
      }
      requestExit('player');
      return;
    }
    if (stack.length > 1) {
      if (browseAbort) browseAbort.abort();
      if (currentPage().name === 'sources' && actionState) { closeActions(); return; }
      stack.pop();
      showCurrent();
      return;
    }
    if (currentPage().name === 'sources') {
      if (refreshAbort) refreshAbort.abort();
      if (actionState) { closeActions(); return; }
    }
    requestExit('app');
  }

  function dismissExitHint() {
    exitAction = '';
    exitArmedUntil = 0;
    exitConfirmAfter = 0;
    window.clearTimeout(exitHintTimer);
    setExitHint(false);
  }

  function setExitHint(show) {
    var hint = $('#exit-hint');
    if (!hint) return;
    hint.hidden = !show;
    hint.style.display = show ? 'block' : 'none';
  }

  // The remote keeps sending Back while the key is down, and event.repeat is
  // often unset. Those repeats used to confirm the exit before the hint painted.
  function markBackHeld() {
    backHeld = true;
    window.clearTimeout(backReleaseTimer);
    backReleaseTimer = window.setTimeout(function () {
      backHeld = false;
    }, 1600);
  }

  function releaseBackHold() {
    backHeld = false;
    window.clearTimeout(backReleaseTimer);
  }

  function sameBackPress(event) {
    event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    if (event.repeat || backHeld) {
      markBackHeld();
      return true;
    }
    markBackHeld();
    return false;
  }

  function requestExit(action) {
    var now = Date.now();
    if (exitAction === action && now < exitArmedUntil) {
      if (now < exitConfirmAfter) return;
      dismissExitHint();
      if (action === 'player') leavePlayer();
      else exitApp();
      return;
    }
    exitAction = action;
    exitArmedUntil = now + 4500;
    exitConfirmAfter = now + 400;
    setExitHint(true);
    window.clearTimeout(exitHintTimer);
    exitHintTimer = window.setTimeout(function () {
      if (exitAction === action) dismissExitHint();
    }, 4500);
  }

  // Backspace deletes characters in a field. Remote Back is a separate key.
  // Up and down leave a text field so the remote can reach the surrounding buttons.
  function isMediaKey(event) {
    var key = eventKey(event);
    var code = event.keyCode;
    if (key === 'MediaPlay' || code === 415) return 'play';
    if (key === 'MediaPause' || code === 19) return 'pause';
    if (key === 'MediaPlayPause' || code === 10252) return 'toggle';
    if (key === 'MediaStop' || code === 413) return 'stop';
    if (key === 'MediaFastForward' || code === 417) return 'forward';
    if (key === 'MediaRewind' || code === 412) return 'rewind';
    return '';
  }

  function remoteArrow(event) {
    var key = eventKey(event);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(key) !== -1) return key;
    return ({ 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' })[event.keyCode] || '';
  }

  function leaveEncryptedTypesTextarea(event) {
    var input = document.activeElement;
    if (!input || input.selectionStart == null || input.selectionEnd == null || input.selectionStart !== input.selectionEnd) return false;
    var before = input.value.slice(0, input.selectionStart);
    var after = input.value.slice(input.selectionEnd);
    var direction = 0;
    var key = eventKey(event);
    if (key === 'ArrowUp' && before.indexOf('\n') === -1) direction = -1;
    if (key === 'ArrowDown' && after.indexOf('\n') === -1) direction = 1;
    if (key === 'ArrowLeft' && input.selectionStart === 0) direction = -1;
    if (key === 'ArrowRight' && input.selectionEnd === input.value.length) direction = 1;
    if (!direction) return false;
    var controls = visibleFocusables($('#view-settings'));
    var index = controls.indexOf(input);
    var target = controls[index + direction];
    if (!target) return false;
    focusElement(target);
    return true;
  }

  function onKeyDown(event) {
    var key = eventKey(event);
    if (startupSplashActive) {
      event.preventDefault();
      event.stopPropagation();
      if (event.stopImmediatePropagation) event.stopImmediatePropagation();
      if (Date.now() >= startupSplashSkipAfter) finishStartupSplash();
      return;
    }
    if (isRemoteExit(event)) {
      if (sameBackPress(event)) return;
      requestExit('app');
      return;
    }
    if (isRemoteBack(event)) {
      if (sameBackPress(event)) return;
      handleBack();
      return;
    }
    if (key === 'Backspace') {
      if (isTextEntry(document.activeElement)) return;
      if (sameBackPress(event)) return;
      handleBack();
      return;
    }
    var editing = isTextEntry(document.activeElement);
    var arrow = remoteArrow(event);
    if (editing && document.activeElement.id === 'encrypted-types' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].indexOf(key) !== -1) {
      if (leaveEncryptedTypesTextarea(event)) event.preventDefault();
      return;
    }
    if (editing && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      if (leaveSearchField(event)) return;
      return;
    }
    if (!editing && currentPage().name === 'player' && !$('#player-episode-picker').hidden && arrow) {
      event.preventDefault();
      moveEpisodePicker(arrow);
      return;
    }
    if (!editing && currentPage().name === 'player' && nextEpisodeIndex >= 0 && (arrow === 'ArrowLeft' || arrow === 'ArrowRight')) {
      event.preventDefault();
      if (event.repeat) return;
      var nextActions = visibleFocusables($('#player-next-actions'));
      focusElement(moveWithin(nextActions, arrow === 'ArrowRight' ? 1 : -1));
      return;
    }
    if (!editing && currentPage().name === 'player' && nextEpisodeIndex >= 0 && (arrow === 'ArrowUp' || arrow === 'ArrowDown')) {
      event.preventDefault();
      return;
    }
    if (!editing && currentPage().name === 'player' && (arrow === 'ArrowUp' || arrow === 'ArrowDown')) {
      event.preventDefault();
      if (event.repeat) return;
      if ($('#player-controls').hidden) {
        showControls();
        if (arrow === 'ArrowDown') focusElement($('#open-player-episodes'));
        return;
      }
      if (document.activeElement.id === 'open-player-episodes' && arrow === 'ArrowUp') {
        markFocused(null);
        $('#view-player').focus({ preventScroll: true });
      } else if (document.activeElement.id !== 'open-player-episodes' && arrow === 'ArrowDown') {
        focusElement($('#open-player-episodes'));
      }
      return;
    }
    if (!editing && currentPage().name === 'player' && (arrow === 'ArrowLeft' || arrow === 'ArrowRight')) {
      event.preventDefault();
      if (event.repeat) return;
      if ($('#player-controls').hidden) showControls();
      if (document.activeElement.id === 'open-player-episodes') {
        markFocused(null);
        $('#view-player').focus({ preventScroll: true });
      }
      playerSeek(arrow);
      return;
    }
    if (arrow) {
      event.preventDefault();
      moveFocus(arrow);
      return;
    }
    var mediaKey = isMediaKey(event);
    if (mediaKey && currentPage().name === 'player') {
      event.preventDefault();
      if (mediaKey === 'stop') { leavePlayer(); return; }
      if (mediaKey === 'forward') { seekBy(SEEK_STEP_MS); return; }
      if (mediaKey === 'rewind') { seekBy(-SEEK_STEP_MS); return; }
      if (mediaKey === 'play') { resumePlayback(); showControls(); return; }
      if (mediaKey === 'pause') { pausePlayback(); showControls(); return; }
      togglePlayback();
      return;
    }
    if (key === 'Enter' || event.keyCode === 13) {
      var active = document.activeElement;
      if (currentPage().name === 'player') {
        event.preventDefault();
        if (!$('#player-episode-picker').hidden) {
          var pickerTarget = document.activeElement;
          if (pickerTarget && pickerTarget.id === 'close-player-episodes') closeEpisodePicker(true);
          else if (pickerTarget && pickerTarget.click) pickerTarget.click();
          return;
        }
        if (nextEpisodeIndex >= 0) {
          var nextTarget = document.activeElement;
          if (nextTarget && nextTarget.id === 'play-next-episode') playPlayerEpisode(nextEpisodeIndex);
          else cancelNextEpisode();
          return;
        }
        if ($('#player-controls').hidden) showControls();
        else if (document.activeElement.id === 'open-player-episodes') openEpisodePicker();
        else togglePlayback();
        return;
      }
      if (active && active.id === 'library-search') {
        event.preventDefault();
        openSearch();
        return;
      }
      if (active && active.id === 'library-search-input') {
        // Let Samsung's native IME handle its Search/Done key and submit the form.
        return;
      }
      if (active && active.id === 'library-search-submit') {
        event.preventDefault();
        activateSearchButton();
        return;
      }
      if (active && active.classList.contains('result-row')) {
        event.preventDefault();
        openDetail(active.dataset.vodId, currentPage().sourceId, null, active.dataset.typeName);
        return;
      }
      if (active && active.classList.contains('source-row')) {
        event.preventDefault();
        openActions(active.dataset.sourceId, 0);
      }
    }
  }

  function bindStaticControls() {
    $('#library-list').addEventListener('scroll', loadMoreOnLibraryScroll, { passive: true });
    $('#open-add').addEventListener('click', openModal);
    $('#empty-add').addEventListener('click', openModal);
    $('#cancel-add').addEventListener('click', function () { closeModal(); });
    $('#keep-source').addEventListener('click', closeDelete);
    $('#confirm-delete').addEventListener('click', confirmRemove);
    elements.urlTab.addEventListener('click', function () { selectMode('url'); });
    elements.jsonTab.addEventListener('click', function () { selectMode('json'); });
    elements.form.addEventListener('submit', handleSubmit);
    $('#library-search').addEventListener('click', openSearch);
    $('#library-search-submit').addEventListener('click', activateSearchButton);
    $('#library-search-form').addEventListener('submit', function (event) {
      event.preventDefault();
      submitSearch();
    });
    $$('#adult-pad [data-digit]').forEach(function (key) {
      key.addEventListener('click', onAdultPad);
    });
    $('#source-switch').addEventListener('click', openSourcePicker);
    $('#refresh-source-counts').addEventListener('click', refreshSourceCounts);
    $('#open-history').addEventListener('click', openHistory);
    $('#open-sources').addEventListener('click', openSources);
    $('#open-settings').addEventListener('click', openSettings);
    $('#toggle-theme').addEventListener('click', toggleTheme);
    $$('[data-theme-choice]').forEach(function (choice) { choice.addEventListener('click', chooseTheme); });
    $('#test-proxy-server').addEventListener('click', testProxyServer);
    $('#manage-proxy-servers').addEventListener('click', openProxyManager);
    $('#add-proxy-server').addEventListener('click', function () { openProxyEditor(null); });
    $('#cancel-proxy-editor').addEventListener('click', closeProxyEditor);
    $('#save-proxy-editor').addEventListener('click', saveProxyEditor);
    $('#save-encrypted-types').addEventListener('click', requestEncryptedTypesSave);
    $('#encrypted-types-visibility').addEventListener('click', requestEncryptedTypesVisibilityToggle);
    $('#clear-library-cache').addEventListener('click', clearLibraryCache);
    $('#clear-history').addEventListener('click', clearWatchHistory);
    $('#player-toggle').addEventListener('click', function () {
      if (currentPage().name === 'player') togglePlayback();
    });
    $('#open-player-episodes').addEventListener('click', openEpisodePicker);
    $('#close-player-episodes').addEventListener('click', function () { closeEpisodePicker(true); });
    $('#cancel-next-episode').addEventListener('click', cancelNextEpisode);
    $('#play-next-episode').addEventListener('click', function () {
      if (nextEpisodeIndex >= 0) playPlayerEpisode(nextEpisodeIndex);
    });
    $('#player-progress').addEventListener('click', function (event) {
      if (currentPage().name !== 'player') return;
      var clock = playbackClock();
      if (clock.duration <= 0) return;
      var rect = this.getBoundingClientRect();
      if (!rect.width) return;
      var ratio = (event.clientX - rect.left) / rect.width;
      if (ratio < 0) ratio = 0;
      if (ratio > 1) ratio = 1;
      seekTo(Math.round(clock.duration * ratio));
    });
    elements.modal.addEventListener('click', function (event) {
      if (event.target === elements.modal) closeModal();
    });
    elements.deleteModal.addEventListener('click', function (event) {
      if (event.target === elements.deleteModal) closeDelete();
    });
    elements.adultModal.addEventListener('click', function (event) {
      if (event.target === elements.adultModal) closeAdultGate();
    });
    elements.proxyManager.addEventListener('click', function (event) {
      if (event.target === elements.proxyManager) closeProxyManager();
    });
    elements.proxyEditor.addEventListener('click', function (event) {
      if (event.target === elements.proxyEditor) closeProxyEditor();
    });
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', function (event) {
      var key = eventKey(event);
      var arrow = remoteArrow(event);
      if (arrow === 'ArrowLeft' || arrow === 'ArrowRight') stopSeekHold();
      if (isRemoteBack(event) || isRemoteExit(event) || key === 'Backspace') {
        event.preventDefault();
        releaseBackHold();
      }
    }, true);
    document.addEventListener('focusin', function (event) {
      var target = event.target.closest('[data-focusable]');
      if (target) markFocused(target);
    });
  }

  function init() {
    if (webDeployment) {
      var splash = $('#startup-splash');
      if (splash) splash.hidden = true;
    } else {
      startStartupSplash();
      applyInitialData();
    }
    elements = {
      list: $('#source-list'),
      empty: $('#empty-state'),
      summary: $('#source-summary'),
      modal: $('#source-modal'),
      form: $('#source-form'),
      urlFields: $('#url-fields'),
      jsonFields: $('#json-fields'),
      urlTab: $('#tab-url'),
      jsonTab: $('#tab-json'),
      message: $('#form-message'),
      submit: $('#submit-source'),
      submitLabel: $('#submit-label'),
      sourceUrl: $('#source-url'),
      sourceName: $('#source-name'),
      sourceJson: $('#source-json'),
      jsonName: $('#json-source-name'),
      toast: $('#toast'),
      deleteModal: $('#delete-modal'),
      sourcePicker: $('#source-picker'),
      adultModal: $('#adult-modal'),
      proxyManager: $('#proxy-manager'),
      proxyEditor: $('#proxy-editor')
    };
    proxyConfig = loadProxyConfig();
    sources = storage.load();
    if (Object.prototype.hasOwnProperty.call(proxyConfig, 'enabled')) {
      delete proxyConfig.enabled;
      saveProxyConfig();
    }
    applyTheme(loadTheme());
    sourceCounts = loadSourceCounts();
    progressRows = loadProgress();
    encryptedTypes = loadEncryptedTypes();
    showEncryptedTypes = loadEncryptedTypesVisibility();
    paintEncryptedTypesVisibility();
    watchHistory = loadWatchHistory();
    ensureConnected();
    try {
      if (window.tizen && tizen.tvinputdevice && tizen.tvinputdevice.registerKey) {
        tizen.tvinputdevice.registerKey('Exit');
      }
    } catch (error) { /* An unregistered Exit key is still handled by the TV. */ }
    focusTarget = sources.length ? { zone: 'page', key: 'row:' + sources[0].id } : { zone: 'page', key: 'add' };
    bindStaticControls();
    var home = homeSource();
    if (home) useHome(home.id);
    else render();
  }

  document.addEventListener('DOMContentLoaded', init);
}());
