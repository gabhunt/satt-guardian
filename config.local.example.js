// Copy this file to "config.local.js" and keep only what you change.
// Everything here overrides src/config.js. Updates never touch config.local.js.
module.exports = {
  siteUrl: 'https://example.com',
  links: [
    { label: 'Website', emoji: '🌐', url: 'https://example.com' },
    { label: 'X', emoji: '✖️', url: 'https://x.com/example' },
  ],
  automod: {
    ownInvites: ['yourInviteCode'], // discord.gg/yourInviteCode
    allowedDomains: ['example.com', 'x.com', 'youtube.com', 'youtu.be', 'tenor.com', 'giphy.com', 'discord.com/channels'],
  },
  faq: {
    pages: ['/', '/faq'],
    supportEmails: ['support@example.com'],
  },
  pools: { enabled: false }, // SaTT platform only
  socials: {
    brand: 'Example',
    youtubeChannelId: '', // starts with UC…
    twitchLogin: '',
    announceSite: true,
    feeds: [],
  },
  antiRaid: {
    suspiciousNames: ['support', 'admin', 'moderator', 'example team', 'helpdesk', 'official'],
  },
};
