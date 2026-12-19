// Connexion du bot Twitch, sans mot de passe : le serveur affiche un code à saisir sur twitch.tv/activate
// (« Device Code Flow » de Twitch). Le jeton obtenu est gardé dans data/twitch-tokens.json (lisible par le bot seul)
// et se renouvelle tout seul ensuite. À relancer seulement pour changer de compte : sudo satt-twitch-login
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const fs = require('fs');
const path = require('path');

const SCOPES = [
  'user:read:chat',
  'user:write:chat',
  'user:bot',
  'moderator:manage:chat_messages',
  'moderator:manage:banned_users',
  'moderator:read:followers',
  'moderator:read:chatters',
  'moderator:manage:announcements',
  'moderator:manage:automod_settings',
  'moderator:manage:blocked_terms',
  'moderator:manage:shoutouts',
  'moderator:manage:chat_settings',
].join(' ');

const file = path.join(__dirname, '..', '..', 'data', 'twitch-tokens.json');
const form = (o) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });

async function main() {
  const clientId = process.env.TWITCH_CLIENT_ID;
  if (!clientId || !process.env.TWITCH_CLIENT_SECRET) {
    console.error('TWITCH_CLIENT_ID et TWITCH_CLIENT_SECRET manquent dans .env (voir docs : application Twitch).');
    process.exit(1);
  }
  const start = await (await fetch('https://id.twitch.tv/oauth2/device', form({ client_id: clientId, scopes: SCOPES }))).json();
  if (!start.device_code) throw new Error(`Twitch refuse : ${JSON.stringify(start)}`);

  console.log('\n=====================================================');
  console.log(' 1. Ouvre : https://www.twitch.tv/activate');
  console.log('    (connecté avec le compte qui parlera dans le chat)');
  console.log(` 2. Saisis le code :  ${start.user_code}`);
  console.log(' 3. Clique « Autoriser »');
  console.log(`    Lien direct : ${start.verification_uri}`);
  console.log(`    Le code est valable ${Math.round(start.expires_in / 60)} minutes.`);
  console.log('=====================================================\n');

  const deadline = Date.now() + start.expires_in * 1000;
  let wait = (start.interval || 5) * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    const res = await (
      await fetch(
        'https://id.twitch.tv/oauth2/token',
        form({ client_id: clientId, scopes: SCOPES, device_code: start.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }),
      )
    ).json();
    if (res.access_token) {
      const who = await (await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: `OAuth ${res.access_token}` } })).json();
      const data = {
        userId: who.user_id,
        login: who.login,
        token: { accessToken: res.access_token, refreshToken: res.refresh_token, scope: res.scope, expiresIn: res.expires_in, obtainmentTimestamp: Date.now() },
      };
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
      fs.chmodSync(file, 0o600);
      console.log(`OK : le bot parlera en tant que « ${who.login} ».`);
      return;
    }
    if (res.message === 'slow_down') wait += 5000;
    else if (res.message !== 'authorization_pending') throw new Error(`Twitch refuse : ${res.message || JSON.stringify(res)}`);
  }
  throw new Error('Code expiré : relance la commande.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
