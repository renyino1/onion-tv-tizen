(function (global) {
  'use strict';

  var document = global.document;
  var html = document.documentElement;
  var modernCssSupported = Boolean(
    global.CSS &&
    typeof global.CSS.supports === 'function' &&
    global.CSS.supports('color', 'var(--compat-test)') &&
    global.CSS.supports('display', 'grid')
  );
  var legacyMode = Boolean(global.tizen && !modernCssSupported);

  global.MyTvLegacy = { isLegacy: legacyMode };
  if (legacyMode) {
    html.className += ' legacy-tizen';
    var legacyStyles = document.getElementById('legacy-styles');
    if (legacyStyles) legacyStyles.media = 'all';
  }

  if (!global.URLSearchParams) {
    var decodeQueryPart = function (part) {
      try { return decodeURIComponent(part.replace(/\+/g, ' ')); }
      catch (error) { return part.replace(/\+/g, ' '); }
    };
    global.URLSearchParams = function (query) {
      this.values = [];
      var value = String(query || '').replace(/^\?/, '');
      if (!value) return;
      var parts = value.split('&');
      for (var i = 0; i < parts.length; i += 1) {
        if (!parts[i]) continue;
        var pair = parts[i].split('=');
        this.values.push([
          decodeQueryPart(pair[0]),
          decodeQueryPart(pair.slice(1).join('=') || '')
        ]);
      }
    };
    global.URLSearchParams.prototype.get = function (name) {
      name = String(name);
      for (var i = 0; i < this.values.length; i += 1) {
        if (this.values[i][0] === name) return this.values[i][1];
      }
      return null;
    };
    global.URLSearchParams.prototype.set = function (name, value) {
      name = String(name);
      value = String(value);
      var next = [];
      var replaced = false;
      for (var i = 0; i < this.values.length; i += 1) {
        if (this.values[i][0] === name) {
          if (!replaced) next.push([name, value]);
          replaced = true;
        } else next.push(this.values[i]);
      }
      if (!replaced) next.push([name, value]);
      this.values = next;
    };
    global.URLSearchParams.prototype.toString = function () {
      var parts = [];
      for (var i = 0; i < this.values.length; i += 1) {
        parts.push(encodeURIComponent(this.values[i][0]) + '=' + encodeURIComponent(this.values[i][1]));
      }
      return parts.join('&');
    };
  }

  if (!global.URL) {
    global.URL = function (input, base) {
      var value = String(input || '');
      if (base && !/^[a-z][a-z0-9+.-]*:/i.test(value) && value.indexOf('//') !== 0) {
        var baseLink = document.createElement('a');
        baseLink.href = String(base);
        if (value.charAt(0) === '/') {
          value = baseLink.protocol + '//' + baseLink.host + value;
        } else if (value.charAt(0) === '?') {
          value = baseLink.protocol + '//' + baseLink.host + baseLink.pathname + value;
        } else if (value.charAt(0) === '#') {
          value = baseLink.protocol + '//' + baseLink.host + baseLink.pathname + baseLink.search + value;
        } else {
          var parent = baseLink.pathname.replace(/[^/]*$/, '');
          value = baseLink.protocol + '//' + baseLink.host + parent + value;
        }
      }
      var link = document.createElement('a');
      link.href = value;
      this.href = link.href;
      this.protocol = link.protocol;
      this.host = link.host;
      this.hostname = link.hostname;
      this.port = link.port;
      this.pathname = link.pathname || '/';
      this.search = link.search;
      this.hash = link.hash;
      this.origin = link.protocol + '//' + link.host;
      this.searchParams = new global.URLSearchParams(this.search);
    };
    global.URL.prototype.toString = function () {
      var query = this.searchParams.toString();
      return this.origin + this.pathname + (query ? '?' + query : '') + this.hash;
    };
  }

  var nativeAbortController = Boolean(global.AbortController);
  if (!nativeAbortController) {
    global.AbortController = function () {
      var listeners = [];
      var signal = {
        aborted: false,
        addEventListener: function (type, listener) {
          if (type === 'abort' && listeners.indexOf(listener) === -1) listeners.push(listener);
        },
        removeEventListener: function (type, listener) {
          if (type !== 'abort') return;
          var index = listeners.indexOf(listener);
          if (index !== -1) listeners.splice(index, 1);
        }
      };
      this.signal = signal;
      this.abort = function () {
        if (signal.aborted) return;
        signal.aborted = true;
        var event = { type: 'abort', target: signal };
        listeners.slice().forEach(function (listener) { listener.call(signal, event); });
      };
    };
  }

  if (global.Promise && !global.Promise.prototype.finally) {
    global.Promise.prototype.finally = function (callback) {
      var Constructor = this.constructor;
      return this.then(function (value) {
        return Constructor.resolve(callback()).then(function () { return value; });
      }, function (error) {
        return Constructor.resolve(callback()).then(function () { throw error; });
      });
    };
  }

  if (!global.Number.isFinite) {
    global.Number.isFinite = function (value) {
      return typeof value === 'number' && isFinite(value);
    };
  }
  if (!global.Object.assign) {
    global.Object.assign = function (target) {
      if (target == null) throw new TypeError('Cannot convert undefined or null to object');
      var output = global.Object(target);
      for (var i = 1; i < arguments.length; i += 1) {
        var source = arguments[i];
        if (source == null) continue;
        for (var key in source) {
          if (global.Object.prototype.hasOwnProperty.call(source, key)) output[key] = source[key];
        }
      }
      return output;
    };
  }
  if (!global.requestAnimationFrame) {
    global.requestAnimationFrame = function (callback) {
      return global.setTimeout(function () { callback(new Date().getTime()); }, 16);
    };
  }

  if ((!global.fetch || !nativeAbortController) && global.XMLHttpRequest && global.Promise) {
    global.fetch = function (url, options) {
      options = options || {};
      return new global.Promise(function (resolve, reject) {
        var request = new global.XMLHttpRequest();
        var signal = options.signal;
        var settled = false;
        var finish = function (callback, value) {
          if (settled) return;
          settled = true;
          if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
          callback(value);
        };
        var abortError = function () {
          var error = new Error('The operation was aborted.');
          error.name = 'AbortError';
          return error;
        };
        var abortHandler = function () {
          request.abort();
          finish(reject, abortError());
        };
        if (signal && signal.aborted) {
          finish(reject, abortError());
          return;
        }
        request.open(options.method || 'GET', url, true);
        var headers = options.headers || {};
        Object.keys(headers).forEach(function (name) {
          request.setRequestHeader(name, headers[name]);
        });
        if (signal) signal.addEventListener('abort', abortHandler);
        request.onreadystatechange = function () {
          if (request.readyState !== 4) return;
          var status = request.status === 1223 ? 204 : request.status;
          var header = function (name) {
            try { return request.getResponseHeader(name); } catch (error) { return null; }
          };
          finish(resolve, {
            status: status,
            ok: status >= 200 && status < 300,
            headers: { get: header },
            text: function () { return global.Promise.resolve(request.responseText || ''); }
          });
        };
        request.onerror = function () { finish(reject, new Error('Network request failed.')); };
        request.onabort = function () { finish(reject, abortError()); };
        try { request.send(null); }
        catch (error) { finish(reject, error); }
      });
    };
  }

  var elementPrototype = global.Element && global.Element.prototype;
  if (elementPrototype && !elementPrototype.matches) {
    elementPrototype.matches = elementPrototype.msMatchesSelector || elementPrototype.webkitMatchesSelector ||
      function (selector) {
        var matches = (this.document || this.ownerDocument).querySelectorAll(selector);
        for (var i = 0; i < matches.length; i += 1) {
          if (matches[i] === this) return true;
        }
        return false;
      };
  }
  if (elementPrototype && !elementPrototype.closest) {
    elementPrototype.closest = function (selector) {
      var element = this;
      while (element && element.nodeType === 1) {
        if (element.matches(selector)) return element;
        element = element.parentElement;
      }
      return null;
    };
  }

  if (global.DOMTokenList && global.DOMTokenList.prototype.toggle) {
    var nativeToggle = global.DOMTokenList.prototype.toggle;
    global.DOMTokenList.prototype.toggle = function (token, force) {
      if (arguments.length < 2) return nativeToggle.call(this, token);
      if (force) {
        if (!this.contains(token)) this.add(token);
        return true;
      }
      if (this.contains(token)) this.remove(token);
      return false;
    };
  }

  if (!String.prototype.padStart) {
    String.prototype.padStart = function (length, padding) {
      var value = String(this);
      padding = String(padding == null ? ' ' : padding);
      while (value.length < length) value = padding + value;
      return value.slice(value.length - length);
    };
  }
}(window));
