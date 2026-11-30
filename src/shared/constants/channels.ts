// IPC 通道名称常量（单一事实来源）

export const IPC_CHANNELS = {
  // App
  APP_PING: 'app:ping',
  APP_GET_VERSION: 'app:get-version',
  APP_GET_SPRITE_MASK: 'app:get-sprite-mask',

  // Window
  WINDOW_DRAG_START: 'window:drag-start',
  WINDOW_DRAG_MOVE: 'window:drag-move',
  WINDOW_DRAG_END: 'window:drag-end',
  WINDOW_SET_LOCKED: 'window:set-locked',
  WINDOW_SET_SCALE: 'window:set-scale',
  WINDOW_SET_CLICK_THROUGH: 'window:set-click-through',
  WINDOW_HIDE: 'window:hide',
  WINDOW_SHOW: 'window:show',
  WINDOW_MOVE_STEP: 'window:move-step',
  WINDOW_COMMIT_POSITION: 'window:commit-position',
  WINDOW_GET_WORK_AREA: 'window:get-work-area',
  WINDOW_SET_SIDE_HIDE: 'window:set-side-hide',
  WINDOW_GET_SIDE_HIDE: 'window:get-side-hide',
  WINDOW_SIDE_HIDE_CHANGED: 'window:side-hide-changed',
  WINDOW_RESET_POSITION: 'window:reset-position',

  // Config
  CONFIG_GET: 'config:get',
  CONFIG_SET: 'config:set',
  CONFIG_RESET: 'config:reset',

  // Pet actions (cross-window trigger, e.g. Settings → Pet)
  PET_TRIGGER_STATE: 'pet:trigger-state',

  // System (Main → Renderer events)
  SYSTEM_FULLSCREEN_CHANGED: 'system:fullscreen-changed',
  SYSTEM_POWER_EVENT: 'system:power-event',
  SYSTEM_KEYBOARD_INPUT: 'system:keyboard-input',

  // Tray
  TRAY_ACTION: 'tray:action',

  CONFIG_CHANGED: 'config:changed',
  WINDOW_POSITION: 'window:position',
  CURSOR_TRACK: 'cursor:track',

  APP_TOGGLE_PAUSE: 'app:toggle-pause',
  APP_TOGGLE_MUTE: 'app:toggle-mute',
  APP_TOGGLE_HIDDEN: 'app:toggle-hidden',
  APP_QUIT: 'app:quit',
  SETTINGS_OPEN: 'settings:open',
} as const;

export type IPCChannel = typeof IPC_CHANNELS[keyof typeof IPC_CHANNELS];
