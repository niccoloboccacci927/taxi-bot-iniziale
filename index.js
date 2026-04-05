const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  PermissionsBitField
} = require("discord.js");

const mongoose = require("mongoose");
require("dotenv").config();

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.DirectMessages],
  partials: [Partials.Channel]
});

// CONFIG
const CHANNEL = "1449450437945069713";
const TAXI_ROLE = "1446570848596131943";

// DB
mongoose.connect(process.env.MONGO_URI);

const userSchema = new mongoose.Schema({
  userId: String,
  richieste: { type: Number, default: 0 },
  warn: { type: Number, default: 0 },
  strike: { type: Number, default: 0 }
});
const User = mongoose.model("User", userSchema);

// READY
client.once("ready", () => {
  console.log(`🚀 Online: ${client.user.tag}`);
});

// ================= SETUP =================
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "setup") {

    // TAXI PANEL
    const taxiEmbed = new EmbedBuilder()
      .setTitle("🚖 Taxi Bot")
      .setColor(0xFFD700)
      .setDescription(
        "Seleziona la tratta dal menu qui sotto\n\n" +
        "📜 **Regole:**\n" +
        "• Prezzi basati sui colori\n" +
        "• Niente troll o richieste false"
      );

    const menu = new StringSelectMenuBuilder()
      .setCustomId("tratta")
      .setPlaceholder("💰 Scegli il costo")
      .addOptions([
        { label: "1k", value: "1000" },
        { label: "1.5k", value: "1500" },
        { label: "2k", value: "2000" },
        { label: "2.5k", value: "2500" },
        { label: "3k", value: "3000" },
        { label: "5k", value: "5000" },
        { label: "8k", value: "8000" }
      ]);

    await interaction.channel.send({
      embeds: [taxiEmbed],
      components: [new ActionRowBuilder().addComponents(menu)]
    });

    // STAFF PANEL
    const staffEmbed = new EmbedBuilder()
      .setTitle("⚙️ Staff Panel")
      .setColor(0x2b2d31)
      .setDescription("Gestisci utenti e taxisti");

    const staffMenu = new StringSelectMenuBuilder()
      .setCustomId("staff")
      .setPlaceholder("Seleziona azione")
      .addOptions([
        { label: "Warn", value: "warn" },
        { label: "Strike", value: "strike" },
        { label: "Licenzia", value: "fire" },
        { label: "PEX", value: "pex" },
        { label: "DEPEX", value: "depex" }
      ]);

    await interaction.channel.send({
      embeds: [staffEmbed],
      components: [new ActionRowBuilder().addComponents(staffMenu)]
    });

    return interaction.reply({ content: "✅ Pannelli creati", ephemeral: true });
  }
});

// ================= TAXI =================
client.on("interactionCreate", async interaction => {

  if (interaction.isStringSelectMenu() && interaction.customId === "tratta") {

    client.tratte = client.tratte || {};
    client.tratte[interaction.user.id] = interaction.values[0];

    const dm = await interaction.user.createDM();

    const btn = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("start")
        .setLabel("Avvia modulo")
        .setStyle(ButtonStyle.Success)
    );

    await dm.send({
      content: "📩 Vuoi avviare il modulo taxi?",
      components: [btn]
    });

    return interaction.reply({ content: "📬 Controlla i DM", ephemeral: true });
  }

  if (interaction.isButton() && interaction.customId === "start") {

    const user = interaction.user;
    const dm = await user.createDM();
    const filter = m => m.author.id === user.id;

    await interaction.reply("✏️ Scrivi la partenza:");
    const p = await dm.awaitMessages({ filter, max: 1 });

    await dm.send("📍 Scrivi la destinazione:");
    const d = await dm.awaitMessages({ filter, max: 1 });

    let data = await User.findOne({ userId: user.id });
    if (!data) data = new User({ userId: user.id });

    data.richieste++;
    await data.save();

    const embed = new EmbedBuilder()
      .setTitle("🚖 Nuova Richiesta")
      .setColor(0x00ff99)
      .addFields(
        { name: "👤 Utente", value: `<@${user.id}>` },
        { name: "📍 Partenza", value: p.first().content },
        { name: "🏁 Destinazione", value: d.first().content },
        { name: "💰 Costo", value: client.tratte[user.id] + "$" }
      );

    const buttons = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("accetta").setLabel("Accetta").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("rifiuta").setLabel("Rifiuta").setStyle(ButtonStyle.Danger)
    );

    const channel = client.channels.cache.get(CHANNEL);
    await channel.send({ embeds: [embed], components: [buttons] });

    return dm.send("✅ Richiesta inviata!");
  }

  if (interaction.isButton() && interaction.customId === "accetta") {

    if (!interaction.member.roles.cache.has(TAXI_ROLE)) {
      return interaction.reply({ content: "❌ Non sei un taxista", ephemeral: true });
    }

    const embed = interaction.message.embeds[0];
    const userId = embed.fields[0].value.replace(/[<@>]/g, "");

    const user = await client.users.fetch(userId);

    await user.send(`🚖 Il taxista **${interaction.user.tag}** ha accettato!`);
    return interaction.reply("✅ Hai preso la corsa");
  }
});

// ================= STAFF =================
client.on("interactionCreate", async interaction => {

  if (interaction.isStringSelectMenu() && interaction.customId === "staff") {

    if (!interaction.member.permissions.has(PermissionsBitField.Flags.Administrator)) {
      return interaction.reply({ content: "❌ Solo admin", ephemeral: true });
    }

    await interaction.reply({ content: "👤 Tagga utente", ephemeral: true });

    const filter = m => m.author.id === interaction.user.id;
    const msg = await interaction.channel.awaitMessages({ filter, max: 1 });

    const user = msg.first().mentions.users.first();
    if (!user) return;

    let data = await User.findOne({ userId: user.id });
    if (!data) data = new User({ userId: user.id });

    const action = interaction.values[0];

    if (action === "warn") data.warn++;
    if (action === "strike") data.strike++;

    if (action === "fire") {
      await interaction.guild.members.kick(user);
    }

    if (action === "pex") {
      await interaction.guild.members.fetch(user.id).then(m => m.roles.add(TAXI_ROLE));
    }

    if (action === "depex") {
      await interaction.guild.members.fetch(user.id).then(m => m.roles.remove(TAXI_ROLE));
    }

    await data.save();

    return interaction.followUp(`✅ Azione **${action}** eseguita su ${user.tag}`);
  }
});

// ================= ROULETTE AUTO =================
setInterval(async () => {

  const users = await User.find().sort({ richieste: -1 }).limit(10);
  if (!users.length) return;

  const winner = users[Math.floor(Math.random() * users.length)];

  const channel = client.channels.cache.get(CHANNEL);

  if (channel) {
    channel.send({
      content: "🎰 **TAXI ROULETTE SETTIMANALE**",
      embeds: [
        new EmbedBuilder()
          .setColor(0xFFD700)
          .setDescription(`🏆 Vincitore: <@${winner.userId}>\n🎁 Tratta gratuita!`)
      ]
    });
  }

}, 1000 * 60 * 60 * 24 * 7);

// LOGIN
client.login(process.env.TOKEN);