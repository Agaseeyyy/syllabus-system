const assert = require("assert");
const fs = require("fs");
const vm = require("vm");

const source = fs.readFileSync(
  "/home/agaseeyyy/Downloads/netacad-autoanswer-main/background.js",
  "utf8",
);

const syncStore = {};
const localStore = {};
const sentTabMessages = [];
const createdNotifications = [];
const clearedNotifications = [];
const updatedTabs = [];
const updatedWindows = [];

const runtimeListeners = [];
const commandListeners = [];
const tabRemovedListeners = [];
const startupListeners = [];
const notificationClickedListeners = [];
const notificationClosedListeners = [];

function pick(store, keys) {
  if (keys == null) return { ...store };
  if (typeof keys === "string") return { [keys]: store[keys] };
  if (Array.isArray(keys)) {
    const out = {};
    for (const key of keys) out[key] = store[key];
    return out;
  }
  const out = {};
  for (const key of Object.keys(keys || {})) {
    out[key] = store[key] !== undefined ? store[key] : keys[key];
  }
  return out;
}

function storageArea(store) {
  return {
    get(keys, callback) {
      const result = pick(store, keys);
      if (typeof callback === "function") {
        queueMicrotask(() => callback(result));
        return undefined;
      }
      return Promise.resolve(result);
    },
    set(values, callback) {
      Object.assign(store, values);
      if (typeof callback === "function") {
        queueMicrotask(callback);
        return undefined;
      }
      return Promise.resolve();
    },
    remove(keys, callback) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) delete store[key];
      if (typeof callback === "function") {
        queueMicrotask(callback);
        return undefined;
      }
      return Promise.resolve();
    },
  };
}

const chrome = {
  storage: {
    sync: storageArea(syncStore),
    local: storageArea(localStore),
  },
  tabs: {
    query(query, callback) {
      const tabs = [{ id: 8, windowId: 1, url: "https://www.netacad.com/course" }];
      if (typeof callback === "function") {
        queueMicrotask(() => callback(tabs));
        return undefined;
      }
      return Promise.resolve(tabs);
    },
    sendMessage(tabId, message, callback) {
      sentTabMessages.push({ tabId, message });
      if (typeof callback === "function") callback();
      return undefined;
    },
    update(tabId, properties, callback) {
      updatedTabs.push({ tabId, properties });
      if (typeof callback === "function") callback();
      return undefined;
    },
    onRemoved: { addListener: (listener) => tabRemovedListeners.push(listener) },
  },
  windows: {
    update(windowId, properties, callback) {
      updatedWindows.push({ windowId, properties });
      if (typeof callback === "function") callback();
      return undefined;
    },
  },
  runtime: {
    getURL: (value) => `chrome-extension://test/${value}`,
    onMessage: { addListener: (listener) => runtimeListeners.push(listener) },
    onStartup: { addListener: (listener) => startupListeners.push(listener) },
  },
  commands: {
    onCommand: { addListener: (listener) => commandListeners.push(listener) },
  },
  notifications: {
    create(id, options, callback) {
      createdNotifications.push({ id, options });
      if (typeof callback === "function") callback();
    },
    clear(id, callback) {
      clearedNotifications.push(id);
      if (typeof callback === "function") callback();
    },
    onClicked: { addListener: (listener) => notificationClickedListeners.push(listener) },
    onClosed: { addListener: (listener) => notificationClosedListeners.push(listener) },
  },
};

const context = vm.createContext({
  chrome,
  console,
  URL,
  Date,
  Math,
  JSON,
  Promise,
  setTimeout,
  clearTimeout,
  queueMicrotask,
});

vm.runInContext(source, context, { filename: "background.js" });

function dispatch(request, sender = {}) {
  return new Promise((resolve) => {
    let done = false;
    const sendResponse = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    for (const listener of runtimeListeners) {
      const result = listener(request, sender, sendResponse);
      if (result === true) return;
      if (done) return;
    }
    setTimeout(() => resolve(undefined), 20);
  });
}

const contentSender = {
  tab: { id: 7, windowId: 1 },
  frameId: 3,
  url: "https://www.netacad.com/lesson/1",
};

(async () => {
  // 1. Start from the popup.
  let response = await dispatch({ action: "autoScrollStart", tabId: 7 }, {});
  assert.strictEqual(response.ok, true);
  assert.strictEqual(syncStore.autoScrollEnabled, true);
  assert.strictEqual(localStore.autoScrollSession.active, true);
  assert.strictEqual(localStore.autoScrollSession.tabId, 7);
  assert.ok(
    sentTabMessages.some(
      (entry) => entry.tabId === 7 && entry.message.action === "autoScrollStart",
    ),
  );

  // 2. Content hello should resume.
  response = await dispatch(
    {
      action: "autoScrollHello",
      url: contentSender.url,
      hasLessonMarkers: true,
    },
    contentSender,
  );
  assert.strictEqual(response.shouldRun, true);

  // 3. Status updates the session.
  await dispatch(
    {
      action: "autoScrollStatus",
      status: {
        running: true,
        paused: false,
        pageCount: 2,
        speed: 60,
        url: contentSender.url,
      },
    },
    contentSender,
  );
  assert.strictEqual(localStore.autoScrollSession.pageCount, 2);
  assert.strictEqual(localStore.autoScrollSession.speed, 60);

  // 4. Pause creates a notification.
  await dispatch(
    {
      action: "autoScrollPause",
      reason: "Sidebar items are still unchecked.",
      detail: "Unchecked: 1.3 Current Lesson",
      url: contentSender.url,
      pageCount: 2,
      speed: 60,
    },
    contentSender,
  );
  assert.strictEqual(localStore.autoScrollSession.paused, true);
  assert.strictEqual(createdNotifications.length, 1);

  // 5. Hello while paused on the same URL keeps it paused.
  response = await dispatch(
    { action: "autoScrollHello", url: contentSender.url, hasLessonMarkers: true },
    contentSender,
  );
  assert.strictEqual(response.shouldRun, false);
  assert.strictEqual(response.paused, true);

  // 6. Resume clears the pause and notification.
  response = await dispatch(
    { action: "autoScrollResume", url: contentSender.url },
    contentSender,
  );
  assert.strictEqual(response.ok, true);
  assert.strictEqual(localStore.autoScrollSession.paused, false);
  assert.ok(clearedNotifications.length >= 1);

  // 7. Paused + manual navigation to a new URL resumes automatically.
  await dispatch(
    {
      action: "autoScrollPause",
      reason: "Manual action.",
      detail: "",
      url: contentSender.url,
      pageCount: 2,
      speed: 60,
    },
    contentSender,
  );
  response = await dispatch(
    {
      action: "autoScrollHello",
      url: "https://www.netacad.com/lesson/2",
      hasLessonMarkers: true,
    },
    contentSender,
  );
  assert.strictEqual(response.shouldRun, true);
  assert.strictEqual(response.resumedAfterNavigation, true);
  assert.strictEqual(localStore.autoScrollSession.paused, false);

  // 8. Notification click focuses the tab and window.
  await dispatch(
    {
      action: "autoScrollPause",
      reason: "Notification click test.",
      detail: "",
      url: contentSender.url,
      pageCount: 2,
      speed: 60,
    },
    contentSender,
  );
  const notificationId = createdNotifications[createdNotifications.length - 1].id;
  notificationClickedListeners[0](notificationId);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(updatedTabs.some((entry) => entry.tabId === 7));
  assert.ok(updatedWindows.some((entry) => entry.windowId === 1));

  // 9. Stop disables the setting and broadcasts stop.
  response = await dispatch({ action: "autoScrollStop", tabId: 7 }, {});
  assert.strictEqual(response.ok, true);
  assert.strictEqual(syncStore.autoScrollEnabled, false);
  assert.strictEqual(localStore.autoScrollSession.active, false);
  assert.ok(
    sentTabMessages.some(
      (entry) => entry.tabId === 7 && entry.message.action === "autoScrollStop",
    ),
  );

  // 10. Session query for the popup.
  response = await dispatch({ action: "autoScrollGetSession" }, {});
  assert.strictEqual(response.enabled, false);
  assert.strictEqual(response.session.active, false);

  // 11. Keyboard toggle starts and stops.
  assert.strictEqual(commandListeners.length, 1);
  commandListeners[0]("toggle-autoscroll-command");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(syncStore.autoScrollEnabled, true);
  assert.strictEqual(localStore.autoScrollSession.tabId, 8);

  commandListeners[0]("toggle-autoscroll-command");
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(syncStore.autoScrollEnabled, false);

  console.log("Background auto-scroll tests passed.");
  console.log(
    JSON.stringify(
      {
        createdNotifications: createdNotifications.length,
        clearedNotifications: clearedNotifications.length,
        sentTabMessages: sentTabMessages.map((entry) => ({
          tabId: entry.tabId,
          action: entry.message.action,
        })),
      },
      null,
      2,
    ),
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
