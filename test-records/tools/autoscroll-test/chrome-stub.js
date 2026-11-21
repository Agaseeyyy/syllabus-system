window.__messages = [];

const messageListeners = [];
const storageListeners = [];

window.chrome = {
  runtime: {
    lastError: null,
    getURL: (resource) => resource,
    sendMessage: (message, callback) => {
      window.__messages.push(message);
      if (typeof callback === "function") callback({ ok: true, shouldRun: false });
    },
    onMessage: {
      addListener: (listener) => messageListeners.push(listener),
    },
  },
  storage: {
    sync: {
      get: (keys, callback) => {
        callback({ autoScrollEnabled: true, autoScrollSpeed: 200 });
      },
      set: (values, callback) => {
        if (typeof callback === "function") callback();
      },
    },
    onChanged: {
      addListener: (listener) => storageListeners.push(listener),
    },
  },
};
