// Enregistre les commandes slash sur le serveur. À relancer après chaque modification des commandes.
const { REST, Routes } = require('discord.js');
const config = require('./config');
const commands = require('./commands');

if (!config.token || !config.clientId || !config.guildId) {
  console.error('❌ DISCORD_TOKEN, CLIENT_ID et GUILD_ID doivent être définis dans .env');
  process.exit(1);
}

const rest = new REST().setToken(config.token);

rest
  .put(Routes.applicationGuildCommands(config.clientId, config.guildId), { body: commands.map((c) => c.data.toJSON()) })
  .then((data) => console.log(`✅ ${data.length} commandes enregistrées sur le serveur.`))
  .catch((err) => {
    console.error('❌ Échec :', err);
    process.exit(1);
  });
