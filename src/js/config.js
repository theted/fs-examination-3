/**
 * Configuration
 */

// The course's chat server (ws://vhost3.lnu.se:20080/socket/) is gone, so the
// chat app is hidden. Build with VITE_CHAT_HOST set to a WebSocket server to
// bring it back; use wss:// for a site served over https. VITE_CHAT_KEY is sent
// along with every message and ends up in the public bundle, so it only ever
// identifies the site: never put a real secret in it.
const chatHost = import.meta.env.VITE_CHAT_HOST || null

export default {
  chatHost,
  chatKey: import.meta.env.VITE_CHAT_KEY ?? '',
  defaultChatChannel: 'my, not so secret, channel',
  maxChatMessages: 100,
  maxChatMessageLength: 2000,
  numBackgroundImages: 12,
  animationDuration: 200,
  // only offer the chat when there is a server to talk to
  availableApps: [
    'memory',
    chatHost && 'chat',
    'notes',
    'snowflake',
    'tangram',
    'measure',
    'settings',
    'about'
  ].filter(Boolean),
  // things you take out and put away, instead of opening windows of them
  tools: ['measure'],
  availableMats: ['mat-green', 'mat-blue', 'mat-rose', 'mat-slate'],
  availableThemes: ['light', 'dark', 'minimal', 'weird'],
  availableOptions: {
    autoHide: 'Hide the ruler until you point at the bottom edge'
  },
  defaults: {
    theme: 'light',
    background: 'mat-green'
  }
}
